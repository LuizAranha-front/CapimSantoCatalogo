import test from 'node:test'
import assert from 'node:assert/strict'
import argon2 from 'argon2'
import { createAuthService, createLoginLimiter } from '../../src/authService.js'

const config = {
  appOrigin: 'http://127.0.0.1:5173', nodeEnv: 'development',
  sessionAbsoluteSeconds: 28_800, sessionIdleSeconds: 1_800,
  loginWindowSeconds: 900, loginLimitGlobal: 50, loginLimitPerEmail: 5,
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
  assert.equal(calls.length, 2)
  assert.ok(Buffer.isBuffer(calls[1].values[1]))
})

test('invalid credentials are generic and unknown user still verifies Argon2', async () => {
  const database = { query: async () => ({ rows: [{ identity: null }] }) }
  await assert.rejects(
    createAuthService({ database, config }).login({ headers: { origin: config.appOrigin }, body: { email: 'missing@example.test', password: 'wrong' } }, reply()),
    (error) => error.code === 'INVALID_CREDENTIALS' && error.statusCode === 401,
  )
})

test('Origin and login limiter fail closed', async () => {
  const service = createAuthService({ database: { query: async () => { throw new Error('must not query') } }, config })
  await assert.rejects(service.login({ headers: {}, body: {} }, reply()), (error) => error.code === 'CSRF_INVALID')
  const limiter = createLoginLimiter({ ...config, loginLimitGlobal: 2, loginLimitPerEmail: 1 }, () => 1)
  assert.equal(limiter.allow('a@example.test'), true)
  assert.equal(limiter.allow('a@example.test'), false)
})

test('production session cookie is __Host, Secure and HttpOnly', async () => {
  const hash = await argon2.hash('correct-password')
  const database = { query: async (sql) => sql.includes('login_lookup')
    ? { rows: [{ identity: { id: 'id', email: 'a@b.test', passwordHash: hash, isActive: true } }] }
    : { rows: [{ created: true }] } }
  const response = reply()
  await createAuthService({ database, config: { ...config, nodeEnv: 'production' } }).login({ headers: { origin: config.appOrigin }, body: { email: 'a@b.test', password: 'correct-password' } }, response)
  assert.match(response.headers['Set-Cookie'][0], /^__Host-capim_admin_session=.*HttpOnly.*SameSite=Strict.*Secure/)
  assert.doesNotMatch(response.headers['Set-Cookie'][0], /Domain=/)
})
