import test from 'node:test'
import assert from 'node:assert/strict'
import argon2 from 'argon2'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'
import { createDatabase } from '../../src/database.js'

const EMAIL = 'local-3-integration@example.test'
const PASSWORD = 'LOCAL-3 artificial password'

function cookieHeader(setCookies) {
  return setCookies.map((value) => value.split(';', 1)[0]).join('; ')
}

test('real PostgreSQL identity supports login, recovery, CSRF logout and immediate inactive denial', async (t) => {
  const adminUrl = process.env.TEST_DATABASE_URL
  if (!adminUrl) return t.skip('TEST_DATABASE_URL is required')
  const config = loadApiConfig(process.env)
  const admin = new pg.Pool({ connectionString: adminUrl, max: 1 })
  const passwordHash = await argon2.hash(PASSWORD, {
    type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1,
  })
  let app
  try {
    await admin.query('set role catalog_owner')
    await admin.query('delete from private.local_admin_identities where email=$1', [EMAIL])
    await admin.query('insert into private.local_admin_identities(email,password_hash) values($1,$2)', [EMAIL, passwordHash])
    await admin.query('reset role')
    const database = createDatabase(config)
    await assert.rejects(database.query('select * from private.local_admin_identities'), /permission denied/)
    await assert.rejects(database.query('select * from private.local_admin_sessions'), /permission denied/)
    app = await buildApp({ config, database, logger: false })

    const invalid = await app.inject({ method: 'POST', url: '/api/admin/session', headers: { origin: config.appOrigin }, payload: { email: EMAIL, password: 'wrong password' } })
    assert.equal(invalid.statusCode, 401)
    assert.equal(invalid.json().error.code, 'INVALID_CREDENTIALS')

    const login = await app.inject({ method: 'POST', url: '/api/admin/session', headers: { origin: config.appOrigin }, payload: { email: ` ${EMAIL.toUpperCase()} `, password: PASSWORD } })
    assert.equal(login.statusCode, 200)
    assert.equal(login.json().authenticated, true)
    assert.equal(login.json().user.email, EMAIL)
    assert.doesNotMatch(login.body, /passwordHash|sessionToken/)
    const cookies = login.headers['set-cookie']
    assert.equal(Array.isArray(cookies), true)
    assert.match(cookies[0], /HttpOnly/)
    assert.match(cookies[0], /SameSite=Strict/)
    const cookie = cookieHeader(cookies)

    const recovered = await app.inject({ method: 'GET', url: '/api/admin/session', headers: { cookie } })
    assert.equal(recovered.statusCode, 200)
    assert.equal(recovered.json().authenticated, true)

    const badCsrf = await app.inject({ method: 'DELETE', url: '/api/admin/session', headers: { origin: config.appOrigin, cookie, 'x-csrf-token': 'wrong' } })
    assert.equal(badCsrf.statusCode, 403)
    assert.equal(badCsrf.json().error.code, 'CSRF_INVALID')

    await admin.query('set role catalog_owner')
    await admin.query('update private.local_admin_identities set is_active=false where email=$1', [EMAIL])
    await admin.query('reset role')
    const inactive = await app.inject({ method: 'GET', url: '/api/admin/session', headers: { cookie } })
    assert.deepEqual(inactive.json(), { authenticated: false, user: null, adminAccessContext: null })
  } finally {
    if (app) await app.close()
    await admin.query('reset role').catch(() => {})
    await admin.query('delete from private.local_admin_identities where email=$1', [EMAIL]).catch(() => {})
    await admin.end()
  }
})
