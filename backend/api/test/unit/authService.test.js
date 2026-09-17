import test from 'node:test'
import assert from 'node:assert/strict'
import argon2 from 'argon2'
import { createAuthService, createLoginLimiter } from '../../src/authService.js'

const config = {
  appOrigin: 'http://127.0.0.1:5173', nodeEnv: 'development',
  sessionAbsoluteSeconds: 28_800, sessionIdleSeconds: 1_800,
  loginWindowSeconds: 900, loginLimitGlobal: 50, loginLimitPerEmail: 5,
  authAbuseHmacSecret: 'auth-only-test-secret-with-32-characters',
}

function reply() {
  const headers = {}
  return { headers, header(name, value) { headers[name] = value; return this } }
}

test('login emits opaque HttpOnly cookie, CSRF token and public identity', async () => {
  const hash = await argon2.hash('correct-password', { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 })
  const calls = []
  const database = { query: async (sql, values) => {
    calls.push({ sql, values })
    if (sql.includes('rate_limit_take')) return { rows: [{ allowed: true }] }
    if (sql.includes('login_lookup')) return { rows: [{ identity: { id: 'admin-id', email: 'admin@example.test', passwordHash: hash, isActive: true } }] }
    return { rows: [{ created: true }] }
  } }
  const response = reply()
  const body = await createAuthService({ database, config }).login({
    headers: { origin: config.appOrigin }, body: { email: ' ADMIN@EXAMPLE.TEST ', password: 'correct-password' },
  }, response)
  assert.equal(body.authenticated, true)
  assert.equal(body.user.email, 'admin@example.test')
  assert.equal(typeof body.csrfToken, 'string')
  assert.doesNotMatch(JSON.stringify(body), /passwordHash|capim_admin_session/)
  assert.match(response.headers['Set-Cookie'][0], /^capim_admin_session=.*HttpOnly; SameSite=Strict/)
  assert.match(response.headers['Set-Cookie'][1], /^capim_admin_csrf=/)
  assert.equal(calls.length, 3)
  assert.ok(Buffer.isBuffer(calls[0].values[0]))
  assert.equal(calls[0].values[0].length, 32)
  assert.doesNotMatch(calls[0].values[0].toString('hex'), /admin@example/)
  assert.ok(Buffer.isBuffer(calls[2].values[1]))
})

test('invalid credentials are generic and unknown user still verifies Argon2', async () => {
  const database = { query: async (sql) => sql.includes('rate_limit_take')
    ? { rows: [{ allowed: true }] }
    : { rows: [{ identity: null }] } }
  await assert.rejects(
    createAuthService({ database, config }).login({ headers: { origin: config.appOrigin }, body: { email: 'missing@example.test', password: 'wrong' } }, reply()),
    (error) => error.code === 'INVALID_CREDENTIALS' && error.statusCode === 401,
  )
})

test('Origin and persistent login limiter fail closed', async () => {
  const service = createAuthService({ database: { query: async () => { throw new Error('must not query') } }, config })
  await assert.rejects(service.login({ headers: {}, body: {} }, reply()), (error) => error.code === 'CSRF_INVALID')
  const calls = []
  const limiter = createLoginLimiter({ database: { query: async (sql, values) => {
    calls.push({ sql, values }); return { rows: [{ allowed: false }] }
  } }, config })
  assert.equal(await limiter.allow('a@example.test'), false)
  assert.equal(calls.length, 1)
  assert.ok(Buffer.isBuffer(calls[0].values[0]))
  await assert.rejects(
    createLoginLimiter({ database: { query: async () => ({ rows: [{}] }) }, config }).allow('a@example.test'),
    /Malformed login limiter result/,
  )
})

test('limiter database failure is auth unavailable and never invalid credentials', async () => {
  const database = { query: async () => { throw new Error('database details') } }
  await assert.rejects(
    createAuthService({ database, config }).login({ headers: { origin: config.appOrigin }, body: { email: 'a@example.test', password: 'wrong' } }, reply()),
    (error) => error.code === 'AUTH_UNAVAILABLE' && error.statusCode === 503 && error.kind === 'transport',
  )
})

test('production session cookie is __Host, Secure and HttpOnly', async () => {
  const hash = await argon2.hash('correct-password')
  const database = { query: async (sql) => sql.includes('login_lookup')
    ? { rows: [{ identity: { id: 'id', email: 'a@b.test', passwordHash: hash, isActive: true } }] }
    : sql.includes('rate_limit_take') ? { rows: [{ allowed: true }] } : { rows: [{ created: true }] } }
  const response = reply()
  await createAuthService({ database, config: { ...config, nodeEnv: 'production' } }).login({ headers: { origin: config.appOrigin }, body: { email: 'a@b.test', password: 'correct-password' } }, response)
  assert.match(response.headers['Set-Cookie'][0], /^__Host-capim_admin_session=.*HttpOnly.*SameSite=Strict.*Secure/)
  assert.doesNotMatch(response.headers['Set-Cookie'][0], /Domain=/)
})
