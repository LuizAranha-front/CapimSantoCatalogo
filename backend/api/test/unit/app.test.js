import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../src/app.js'
import { createCatalogRepository, CATALOG_QUERY } from '../../src/catalogRepository.js'
import { ApiError } from '../../src/errors.js'

const config = {
  databaseUrl: 'postgresql://unused:unused@127.0.0.1:1/unused',
  host: '127.0.0.1',
  port: 3100,
  appOrigin: 'http://127.0.0.1:5173',
  nodeEnv: 'development',
  dbConnectionTimeoutMs: 20,
  dbStatementTimeoutMs: 20,
}

function database(query = async () => ({ rowCount: 1, rows: [{ categories: [], products: [] }] })) {
  let ended = 0
  return {
    query,
    end: async () => { ended += 1 },
    get ended() { return ended },
  }
}

async function appWith({ db = database(), repository } = {}) {
  const app = await buildApp({
    config,
    database: db,
    catalogRepository: repository ?? createCatalogRepository(db),
    logger: false,
  })
  return { app, db }
}

async function authApp(authService) {
  return buildApp({
    config,
    database: database(),
    catalogRepository: { loadCatalog: async () => ({ categories: [], products: [] }) },
    authService,
    logger: false,
  })
}

test('GET /health reports process liveness without querying DB', async () => {
  let calls = 0
  const { app } = await appWith({ db: database(async () => { calls += 1 }) })
  const response = await app.inject({ method: 'GET', url: '/health' })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ok' })
  assert.equal(calls, 0)
  assert.equal(response.headers['x-content-type-options'], 'nosniff')
  assert.equal(response.headers['x-frame-options'], 'DENY')
  assert.equal(response.headers['referrer-policy'], 'no-referrer')
  assert.equal(response.headers['permissions-policy'], 'camera=(), microphone=(), geolocation=()')
  assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin')
  assert.equal(response.headers['strict-transport-security'], undefined)
  await app.close()
})

test('GET /ready checks DB with a cheap query', async () => {
  const calls = []
  const { app } = await appWith({ db: database(async (sql) => { calls.push(sql); return { rows: [{ ready: 1 }] } }) })
  const response = await app.inject('/ready')
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ready' })
  assert.deepEqual(calls, ['select 1 as ready'])
  await app.close()
})

test('GET /ready returns safe 503 when DB is unavailable', async () => {
  const { app } = await appWith({ db: database(async () => { throw new Error('secret host') }) })
  const response = await app.inject('/ready')
  assert.equal(response.statusCode, 503)
  assert.equal(response.json().error.code, 'DATABASE_UNAVAILABLE')
  assert.doesNotMatch(response.body, /secret host|private\./)
  await app.close()
})

test('GET /api/catalog returns aggregated canonical DTO', async () => {
  const expected = { categories: [{ id: 'tea', name: 'Tea' }], products: [{ id: 1 }] }
  const { app } = await appWith({ repository: { loadCatalog: async () => expected } })
  const response = await app.inject('/api/catalog')
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), expected)
  await app.close()
})

test('empty catalog remains a successful real empty catalog', async () => {
  const { app } = await appWith()
  const response = await app.inject('/api/catalog')
  assert.deepEqual(response.json(), { categories: [], products: [] })
  await app.close()
})

test('POST /api/orders delegates only validated separated order/challenge payload', async () => {
  const calls = []
  const app = await buildApp({
    config, database: database(), catalogRepository: { loadCatalog: async () => ({ categories: [], products: [] }) },
    publicOrderService: { create: async (input) => { calls.push(input); return { orderCode: 'safe' } } }, logger: false,
  })
  const valid = await app.inject({ method: 'POST', url: '/api/orders', headers: { origin: config.appOrigin }, payload: { order: { idempotencyKey: 'x' }, challengeToken: 'token' } })
  const invalid = await app.inject({ method: 'POST', url: '/api/orders', payload: {} })
  assert.equal(valid.statusCode, 200)
  assert.deepEqual(calls, [{ order: { idempotencyKey: 'x' }, challengeToken: 'token' }])
  assert.equal(invalid.statusCode, 400)
  assert.equal(invalid.json().error.code, 'INVALID_REQUEST')
  await app.close()
})

test('catalog uses one SQL statement through existing entry points', async () => {
  const calls = []
  const db = database(async (sql, values) => {
    calls.push({ sql, values })
    return { rowCount: 1, rows: [{ categories: [], products: [] }] }
  })
  assert.deepEqual(await createCatalogRepository(db).loadCatalog(), { categories: [], products: [] })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].sql, CATALOG_QUERY)
  assert.deepEqual(calls[0].values, [])
})

test('catalog DB failure is sanitized as stable transport error', async () => {
  const { app } = await appWith({ db: database(async () => { throw new Error('password=hidden') }) })
  const response = await app.inject('/api/catalog')
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json().error, {
    code: 'DATABASE_UNAVAILABLE',
    kind: 'transport',
    message: 'O catálogo público está temporariamente indisponível.',
  })
  assert.doesNotMatch(response.body, /password|hidden/)
  await app.close()
})

test('malformed DB result is a safe unexpected error', async () => {
  const db = database(async () => ({ rowCount: 1, rows: [{ categories: null, products: [] }] }))
  const { app } = await appWith({ db })
  const response = await app.inject('/api/catalog')
  assert.equal(response.statusCode, 500)
  assert.equal(response.json().error.code, 'MALFORMED_CATALOG_RESULT')
  await app.close()
})

test('CORS allows only configured origin', async () => {
  const { app } = await appWith()
  const allowed = await app.inject({ url: '/health', headers: { origin: config.appOrigin } })
  const rejected = await app.inject({ url: '/health', headers: { origin: 'https://attacker.invalid' } })
  assert.equal(allowed.headers['access-control-allow-origin'], config.appOrigin)
  assert.equal(rejected.headers['access-control-allow-origin'], undefined)
  await app.close()
})

test('admin session routes delegate login, recovery and logout without exposing tokens', async () => {
  const calls = []
  const authService = {
    login: async (_request, reply) => { calls.push('login'); reply.header('Set-Cookie', 'session=opaque; HttpOnly'); return { authenticated: true } },
    recover: async () => { calls.push('recover'); return { authenticated: true } },
    logout: async () => { calls.push('logout'); return { authenticated: false } },
  }
  const app = await authApp(authService)
  const login = await app.inject({ method: 'POST', url: '/api/admin/session', headers: { origin: config.appOrigin }, payload: { email: 'a@b.c', password: 'secret' } })
  const recovery = await app.inject({ method: 'GET', url: '/api/admin/session' })
  const logout = await app.inject({ method: 'DELETE', url: '/api/admin/session', headers: { origin: config.appOrigin } })
  assert.deepEqual(calls, ['login', 'recover', 'logout'])
  assert.equal(login.headers['set-cookie'].includes('HttpOnly'), true)
  assert.doesNotMatch(login.body, /opaque|sessionToken/)
  assert.equal(recovery.statusCode, 200)
  assert.equal(logout.statusCode, 200)
  assert.equal(login.headers['cache-control'], 'no-store')
  assert.equal(recovery.headers['cache-control'], 'no-store')
  await app.close()
})

test('credentialed CORS preflight explicitly permits auth writes', async () => {
  const app = await authApp({ login() {}, recover() {}, logout() {} })
  const response = await app.inject({
    method: 'OPTIONS', url: '/api/admin/session',
    headers: { origin: config.appOrigin, 'access-control-request-method': 'DELETE', 'access-control-request-headers': 'x-csrf-token' },
  })
  assert.equal(response.statusCode, 204)
  assert.equal(response.headers['access-control-allow-origin'], config.appOrigin)
  assert.equal(response.headers['access-control-allow-credentials'], 'true')
  assert.match(response.headers['access-control-allow-methods'], /POST/)
  assert.match(response.headers['access-control-allow-methods'], /DELETE/)
  await app.close()
})

test('authentication errors and logs do not expose credentials or PII', async () => {
  let logs = ''
  const cases = [
    ['valid-private@example.test', 'valid-private-password', null],
    ['invalid-private@example.test', 'invalid-private-password', new ApiError('INVALID_CREDENTIALS', 'business', 401, 'Credenciais invÃ¡lidas.')],
    ['limited-private@example.test', 'limited-private-password', new ApiError('AUTH_RATE_LIMITED', 'business', 429, 'Muitas tentativas.')],
    ['unavailable-private@example.test', 'unavailable-private-password', new ApiError('AUTH_UNAVAILABLE', 'transport', 503, 'AutenticaÃ§Ã£o temporariamente indisponÃ­vel.')],
  ]
  const app = await buildApp({
    config,
    database: database(),
    catalogRepository: { loadCatalog: async () => ({ categories: [], products: [] }) },
    authService: {
      login: async (request, reply) => {
        const scenario = cases.find(([email]) => email === request.body.email)
        if (scenario[2]) throw scenario[2]
        reply.header('Set-Cookie', ['capim_admin_session=private-session-token; HttpOnly', 'capim_admin_csrf=private-csrf-token'])
        return { authenticated: true, user: { id: 'artificial-id', email: scenario[0] }, csrfToken: 'private-csrf-token' }
      },
      recover() {}, logout() {},
    },
    logger: { level: 'info', stream: { write(chunk) { logs += chunk } } },
  })
  for (const [email, password, error] of cases) {
    const response = await app.inject({ method: 'POST', url: '/api/admin/session', headers: { origin: config.appOrigin }, payload: { email, password } })
    assert.equal(response.statusCode, error?.statusCode ?? 200)
  }
  assert.doesNotMatch(logs, /valid-private|invalid-private|limited-private|unavailable-private|private-password|private-session|private-csrf|cookie|authorization|auth-only-secret/i)
  assert.match(logs, /AUTH_UNAVAILABLE/)
  assert.match(logs, /INVALID_CREDENTIALS/)
  assert.match(logs, /AUTH_RATE_LIMITED/)
  await app.close()
})

test('admin order routes require auth and delegate validated list, detail and lifecycle', async () => {
  const calls = []
  const authService = { authorize: async (_request, options) => { calls.push(['auth', options?.write === true]); return { actorId: 'actor' } }, login() {}, recover() {}, logout() {} }
  const adminOrderService = {
    list: async (...args) => { calls.push(['list', ...args]); return { orders: [], totalCount: 0, counts: { pending: 0, confirmed: 0 } } },
    detail: async (...args) => { calls.push(['detail', ...args]); return { id: 3 } },
    transition: async (...args) => { calls.push(['transition', ...args]); return { id: 3, status: 'confirmed' } },
  }
  const app = await buildApp({ config, database: database(), catalogRepository: { loadCatalog: async () => ({ categories: [], products: [] }) }, authService, adminOrderService, logger: false })
  assert.equal((await app.inject('/api/admin/orders?view=active&limit=25&offset=0')).statusCode, 200)
  assert.equal((await app.inject('/api/admin/orders/3')).statusCode, 200)
  assert.equal((await app.inject({ method: 'POST', url: '/api/admin/orders/3/lifecycle', headers: { origin: config.appOrigin }, payload: { expectedVersion: 1, action: 'confirm' } })).statusCode, 200)
  assert.deepEqual(calls.at(-1), ['transition', 'actor', 3, 1, 'confirm'])
  assert.equal((await app.inject('/api/admin/orders?view=invalid')).statusCode, 400)
  await app.close()
})

test('unknown routes use a stable safe envelope and close ends pool', async () => {
  const db = database()
  const { app } = await appWith({ db })
  const response = await app.inject('/missing')
  assert.equal(response.statusCode, 404)
  assert.equal(response.json().error.code, 'ROUTE_NOT_FOUND')
  await app.close()
  assert.equal(db.ended, 1)
})

test('malformed and unknown admin URLs cannot reach protected handlers or expose details', async (t) => {
  let authorizations = 0
  const app = await buildApp({
    config, database: database(), logger: false,
    authService: { authorize: async () => {
      authorizations++
      throw new ApiError('AUTH_REQUIRED', 'business', 401, 'Authentication required.')
    } },
    adminOrderService: { detail() { assert.fail('Protected detail reached') }, list() { assert.fail('Protected list reached') } },
  })
  t.after(() => app.close())
  assert.equal((await app.inject('/api/admin/orders/1')).statusCode, 401)
  assert.equal(authorizations, 1)
  for (const url of ['/api/admin/unknown', '/api/admin/orders/1/unknown']) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 404)
    assert.equal(response.json().error.code, 'ROUTE_NOT_FOUND')
  }
  for (const url of ['/api/admin/orders/%', '/api/admin/orders/%ZZ', '/api/admin/orders/%E0%A4%A']) {
    const response = await app.inject(url)
    assert.equal(response.statusCode, 400)
    assert.doesNotMatch(response.body, /stack|password|private\.|actorId/)
  }
  assert.equal(authorizations, 1)
})
