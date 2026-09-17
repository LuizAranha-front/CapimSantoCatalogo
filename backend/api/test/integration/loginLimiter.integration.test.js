import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import pg from 'pg'
import { createLoginLimiter } from '../../src/authService.js'

const execFileAsync = promisify(execFile)
const EMAIL = 'preprod1-limiter@example.test'
const SECRET = 'preprod1-auth-only-secret-with-32-characters'

async function childAttempt(runtimeUrl) {
  const source = `
    import pg from 'pg';
    import { createLoginLimiter } from './src/authService.js';
    const database = new pg.Pool({ connectionString: process.env.CHILD_DATABASE_URL, max: 1 });
    try {
      const limiter = createLoginLimiter({ database, config: {
        authAbuseHmacSecret: process.env.CHILD_AUTH_SECRET,
        loginLimitGlobal: 100, loginLimitPerEmail: 1, loginWindowSeconds: 900
      } });
      const allowed = await limiter.allow(process.env.CHILD_EMAIL);
      console.log(JSON.stringify({ pid: process.pid, allowed }));
    } finally { await database.end(); }
  `
  const result = await execFileAsync(process.execPath, ['--input-type=module', '--eval', source], {
    cwd: new URL('../..', import.meta.url),
    env: { ...process.env, CHILD_DATABASE_URL: runtimeUrl, CHILD_AUTH_SECRET: SECRET, CHILD_EMAIL: EMAIL },
  })
  return JSON.parse(result.stdout.trim())
}

test('login limiter survives real process replacement, expires, and counts concurrency atomically', async (t) => {
  const adminUrl = process.env.TEST_DATABASE_URL
  const runtimeUrl = process.env.DATABASE_URL
  if (!adminUrl || !runtimeUrl) return t.skip('TEST_DATABASE_URL and DATABASE_URL are required')
  const admin = new pg.Pool({ connectionString: adminUrl, max: 4 })
  const runtime = new pg.Pool({ connectionString: runtimeUrl, max: 20 })
  try {
    await admin.query('set role catalog_owner')
    await admin.query('truncate private.local_admin_login_rate_limits')
    await admin.query('reset role')

    const beforeRestart = await childAttempt(runtimeUrl)
    const afterRestart = await childAttempt(runtimeUrl)
    assert.notEqual(beforeRestart.pid, afterRestart.pid)
    assert.equal(beforeRestart.allowed, true)
    assert.equal(afterRestart.allowed, false)
    t.diagnostic(`persistent limiter process evidence: first PID ${beforeRestart.pid}, replacement PID ${afterRestart.pid}`)

    await admin.query("set role catalog_owner")
    await admin.query("update private.local_admin_login_rate_limits set window_started_at=clock_timestamp()-interval '901 seconds'")
    await admin.query('reset role')
    assert.equal((await childAttempt(runtimeUrl)).allowed, true)

    await admin.query('set role catalog_owner')
    await admin.query('truncate private.local_admin_login_rate_limits')
    await admin.query('reset role')
    const limiter = createLoginLimiter({ database: runtime, config: {
      authAbuseHmacSecret: SECRET, loginLimitGlobal: 100, loginLimitPerEmail: 10, loginWindowSeconds: 900,
    } })
    const results = await Promise.all(Array.from({ length: 20 }, () => limiter.allow(EMAIL)))
    assert.equal(results.filter(Boolean).length, 10)
    const stored = await admin.query("select request_count from private.local_admin_login_rate_limits where bucket_type='identifier'")
    assert.equal(stored.rows[0].request_count, 20)
    const keys = await admin.query("select pg_catalog.encode(bucket_key, 'escape') as bucket_key from private.local_admin_login_rate_limits")
    assert.equal(keys.rows.some((row) => row.bucket_key.includes(EMAIL)), false)
  } finally {
    await admin.query('reset role').catch(() => {})
    await admin.query('set role catalog_owner').catch(() => {})
    await admin.query('truncate private.local_admin_login_rate_limits').catch(() => {})
    await admin.query('reset role').catch(() => {})
    await Promise.all([admin.end(), runtime.end()])
  }
})
