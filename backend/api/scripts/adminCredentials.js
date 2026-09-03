import { stdin, stdout } from 'node:process'
import argon2 from 'argon2'
import pg from 'pg'

function argument(name) {
  const index = process.argv.indexOf(name)
  return index >= 0 ? process.argv[index + 1] : null
}

async function hiddenPassword(prompt) {
  if (!stdin.isTTY) throw new Error('An interactive terminal is required for the password prompt.')
  stdout.write(prompt)
  stdin.setRawMode(true)
  stdin.resume()
  stdin.setEncoding('utf8')
  return new Promise((resolve, reject) => {
    let value = ''
    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === '\u0003') { cleanup(); reject(new Error('Cancelled.')); return }
        if (character === '\r' || character === '\n') { cleanup(); stdout.write('\n'); resolve(value); return }
        if (character === '\u007f' || character === '\b') value = value.slice(0, -1)
        else value += character
      }
    }
    const cleanup = () => { stdin.off('data', onData); stdin.setRawMode(false); stdin.pause() }
    stdin.on('data', onData)
  })
}

const email = (argument('--email') ?? '').trim().toLowerCase()
const rotate = process.argv.includes('--rotate')
if (!email || !email.includes('@')) throw new Error('Use --email with a valid administrative email.')
let password = await hiddenPassword(rotate ? 'New password: ' : 'Password: ')
if (password.length < 12) throw new Error('Password must contain at least 12 characters.')
const connectionString = process.env.BOOTSTRAP_DATABASE_URL
if (!connectionString) throw new Error('BOOTSTRAP_DATABASE_URL is required for this offline command.')

const started = performance.now()
const passwordHash = await argon2.hash(password, {
  type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1,
})
password = undefined
const pool = new pg.Pool({ connectionString, max: 1 })
try {
  await pool.query('begin')
  await pool.query('set local role catalog_owner')
  const existing = await pool.query('select id from private.local_admin_identities where email=$1', [email])
  if (existing.rowCount && !rotate) throw new Error('Admin already exists; use --rotate explicitly.')
  if (!existing.rowCount && rotate) throw new Error('Admin does not exist; bootstrap it without --rotate first.')
  if (rotate) {
    await pool.query(`update private.local_admin_identities set password_hash=$2,password_changed_at=now(),updated_at=now(),version=version+1 where email=$1`, [email, passwordHash])
    await pool.query(`update private.local_admin_sessions set revoked_at=coalesce(revoked_at,now()) where admin_id=$1`, [existing.rows[0].id])
  } else {
    await pool.query('insert into private.local_admin_identities(email,password_hash) values($1,$2)', [email, passwordHash])
  }
  await pool.query('commit')
  stdout.write(`${rotate ? 'Password rotated and sessions revoked' : 'Admin bootstrapped'}; Argon2id ${Math.round(performance.now() - started)}ms.\n`)
} catch (error) {
  await pool.query('rollback').catch(() => {})
  throw error
} finally {
  await pool.end()
}
