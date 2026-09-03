import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../src/app.js'
import { createCatalogRepository, CATALOG_QUERY } from '../../src/catalogRepository.js'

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

test('GET /health reports process liveness without querying DB', async () => {
  let calls = 0
  const { app } = await appWith({ db: database(async () => { calls += 1 }) })
  const response = await app.inject({ method: 'GET', url: '/health' })
  assert.equal(response.statusCode, 200)
  assert.deepEqual(response.json(), { status: 'ok' })
  assert.equal(calls, 0)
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

test('unknown routes use a stable safe envelope and close ends pool', async () => {
  const db = database()
  const { app } = await appWith({ db })
  const response = await app.inject('/missing')
  assert.equal(response.statusCode, 404)
  assert.equal(response.json().error.code, 'ROUTE_NOT_FOUND')
  await app.close()
  assert.equal(db.ended, 1)
})

