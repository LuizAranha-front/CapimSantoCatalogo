import test from 'node:test'
import assert from 'node:assert/strict'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'
import { createDatabase } from '../../src/database.js'

test('real PostgreSQL creates, replays before quota, limits N and N+1, and cleans buckets', async (t) => {
  if (!process.env.TEST_DATABASE_URL) return t.skip('TEST_DATABASE_URL is required')
  const owner = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 })
  const slug = 'local-5-api-order'
  let app
  const cleanup = async () => {
    await owner.query("delete from private.audit_log where entity_id in (select id::text from private.orders where idempotency_key::text like '96000000-%') or entity_id in (select id::text from private.products where slug=$1)", [slug])
    await owner.query("delete from private.orders where idempotency_key::text like '96000000-%'")
    await owner.query('delete from private.inventory where product_id in (select id from private.products where slug=$1)', [slug])
    await owner.query('delete from private.products where slug=$1', [slug])
    await owner.query("delete from private.categories where id='local-5-api'")
    await owner.query('delete from private.local_order_rate_limits')
  }
  try {
    await cleanup()
    await owner.query(`set role catalog_owner; select private.local1_create_category('LOCAL-5 API'); select private.local1_create_product('{"slug":"${slug}","name":"LOCAL-5 API Product","categoryId":"local-5-api","isAvailable":true,"isFeatured":false,"saleType":"unit","priceCents":900,"properties":[]}'::jsonb); select private.local1_change_product_lifecycle((select id from private.products where slug='${slug}'),1,'publish'); reset role;`)
    const product = await owner.query('select id from private.products where slug=$1', [slug])
    const config = Object.freeze({ ...loadApiConfig(process.env), orderLimitGlobal: 10, orderLimitPerPhone: 1 })
    const database = createDatabase(config)
    app = await buildApp({ config, database, turnstileVerifier: { verify: async (token) => { if (token !== 'test-token') throw new Error('unexpected token') } }, logger: false })
    const order = (key) => ({ idempotencyKey: key, customer: { name: 'LOCAL-5 API', phone: '(85) 98765-4321' }, fulfillment: { type: 'pickup' }, items: [{ productId: product.rows[0].id, saleType: 'unit', quantity: 2 }] })
    const first = await app.inject({ method: 'POST', url: '/api/orders', headers: { origin: config.appOrigin }, payload: { order: order('96000000-0000-0000-0000-000000000001'), challengeToken: 'test-token' } })
    const replay = await app.inject({ method: 'POST', url: '/api/orders', headers: { origin: config.appOrigin }, payload: { order: order('96000000-0000-0000-0000-000000000001'), challengeToken: 'test-token' } })
    const limited = await app.inject({ method: 'POST', url: '/api/orders', headers: { origin: config.appOrigin }, payload: { order: order('96000000-0000-0000-0000-000000000002'), challengeToken: 'test-token' } })
    const limitedAgain = await app.inject({ method: 'POST', url: '/api/orders', headers: { origin: config.appOrigin }, payload: { order: order('96000000-0000-0000-0000-000000000003'), challengeToken: 'test-token' } })
    assert.equal(first.statusCode, 200); assert.equal(first.json().totalCents, 1800)
    assert.equal(replay.statusCode, 200); assert.equal(replay.json().orderCode, first.json().orderCode)
    assert.equal(limited.statusCode, 429); assert.equal(limitedAgain.statusCode, 429)
    const persisted = await owner.query("select max(request_count)::integer as request_count from private.local_order_rate_limits where bucket_type='phone'")
    assert.equal(persisted.rows[0].request_count, 3)
    await owner.query("set role catalog_owner; update private.local_order_rate_limits set window_started_at=window_started_at-interval '3 days'; select api.local5_order_rate_limit_cleanup(86400); reset role")
    assert.equal((await owner.query('select count(*)::integer as count from private.local_order_rate_limits')).rows[0].count, 0)
  } finally {
    if (app) await app.close()
    await owner.query('reset role').catch(() => {})
    await cleanup().catch(() => {})
    await owner.end()
  }
})
