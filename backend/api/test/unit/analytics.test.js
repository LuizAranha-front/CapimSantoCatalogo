import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomUUID } from 'node:crypto'
import { buildApp } from '../../src/app.js'
import { createAnalyticsService } from '../../src/analyticsService.js'

const config = { appOrigin: 'http://localhost:5173', analyticsEnabled: true,
  analyticsHmacSecret: 'artificial-analytics-test-secret-only-12345' }
const valid = () => ({ visitorId: randomUUID(), visitId: randomUUID() })
async function setup(t, query = async () => ({ rows: [] })) {
  const logs = []
  const app = await buildApp({ config, database: { query, async end() {} },
    logger: { level: 'info', stream: { write: (line) => logs.push(line) } } })
  t.after(() => app.close())
  return { app, logs, post: (payload) => app.inject({ method: 'POST', url: '/api/analytics/visit', payload }) }
}

test('valid and duplicate POST return empty 204 and deterministic domain-separated hashes', async (t) => {
  const queries = []
  const { post, logs } = await setup(t, async (...args) => queries.push(args))
  const body = valid()
  body.visitId = body.visitorId
  assert.equal((await post(body)).statusCode, 204)
  const duplicate = await post({ visitorId: body.visitorId.toUpperCase(), visitId: body.visitId })
  assert.equal(duplicate.statusCode, 204)
  assert.equal(duplicate.body, '')
  assert.deepEqual(queries[0], queries[1])
  assert.equal(queries[0][0], 'select api.record_analytics_visit($1::bytea,$2::bytea)')
  assert.notDeepEqual(queries[0][1][0], queries[0][1][1])
  assert.deepEqual(queries[0][1][0], createHmac('sha256', config.analyticsHmacSecret).update(`visitor:${body.visitorId}`).digest())
  for (const secret of [body.visitorId, ...queries[0][1].map((v) => v.toString('hex')), config.analyticsHmacSecret]) {
    assert.ok(!logs.join('').includes(secret))
  }
})

test('strict payload rejects invalid IDs, extra fields, arrays and null without database calls', async (t) => {
  let calls = 0
  const { post } = await setup(t, async () => { calls++ })
  for (const payload of [{}, [], { ...valid(), visitorId: 'bad' }, { ...valid(), visitId: 123 },
    { ...valid(), visitorId: '11111111-1111-1111-8111-111111111111' }, { ...valid(), timestamp: 1 },
    { ...valid(), visitorId: `${randomUUID()}\n` }, { ...valid(), visitId: `${randomUUID()}\n` },
    { ...valid(), ip: '127.0.0.1' }, { ...valid(), visitId: null }]) {
    assert.equal((await post(payload)).statusCode, 400)
  }
  assert.equal(calls, 0)
  const service = createAnalyticsService({ config, database: { query() { assert.fail() } } })
  await assert.rejects(service.record(null), { code: 'ANALYTICS_INVALID_PAYLOAD' })
})

test('oversized and malformed JSON are safely rejected; no PII, headers or URL queries in logs', async (t) => {
  const { app, post, logs } = await setup(t, async () => assert.fail('database called'))
  assert.equal((await post({ ...valid(), extra: 'x'.repeat(300) })).statusCode, 413)
  const response = await app.inject({ method: 'POST', url: '/api/analytics/visit?private=secret-query',
    headers: { 'content-type': 'application/json', 'user-agent': 'secret-agent', 'x-forwarded-for': '192.0.2.15' }, payload: '{secret-payload' })
  assert.equal(response.statusCode, 400)
  assert.doesNotMatch(logs.join(''), /secret-query|secret-agent|192\.0\.2\.15|secret-payload/)
})

test('database failure returns sanitized 503 and commerce/health remain available', async (t) => {
  const { post, app, logs } = await setup(t, async () => { throw Error('secret-db-details') })
  const response = await post(valid())
  assert.equal(response.statusCode, 503)
  assert.deepEqual(response.json(), { error: { code: 'ANALYTICS_DEPENDENCY_FAILURE' } })
  assert.doesNotMatch(logs.join('') + response.body, /secret-db-details/)
  assert.equal((await app.inject('/health')).statusCode, 200)
})

test('explicitly disabled analytics does not register a write route', async (t) => {
  const app = await buildApp({ config: { ...config, analyticsEnabled: false }, database: { async end() {}, query() { assert.fail() } }, logger: false })
  t.after(() => app.close())
  assert.equal((await app.inject({ method: 'POST', url: '/api/analytics/visit', payload: valid() })).statusCode, 404)
})
