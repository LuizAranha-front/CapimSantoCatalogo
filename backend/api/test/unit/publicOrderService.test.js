import test from 'node:test'
import assert from 'node:assert/strict'
import { createPublicOrderService } from '../../src/publicOrderService.js'

const config = { orderAbuseHmacSecret: 'a'.repeat(32), orderLimitGlobal: 50, orderLimitPerPhone: 5, orderLimitWindowSeconds: 900 }
const input = { order: { customer: { phone: '(85) 98765-4321' } }, challengeToken: 'token' }

test('order service verifies challenge, canonicalizes in PG, sends only HMAC bucket and returns order', async () => {
  const calls = []
  const database = { query: async (sql, values) => { calls.push({ sql, values }); return calls.length === 1 ? { rows: [{ phone: '85987654321' }] } : { rows: [{ result: { rateLimited: false, replay: false, order: { orderCode: 'x' } } }] } } }
  const service = createPublicOrderService({ database, config, turnstileVerifier: { verify: async (token) => assert.equal(token, 'token') } })
  assert.deepEqual(await service.create(input), { orderCode: 'x' })
  assert.equal(Buffer.isBuffer(calls[1].values[1]), true)
  assert.doesNotMatch(calls[1].values[1].toString('hex'), /85987654321/)
})

test('order service maps structured limit and safe DB failure', async () => {
  const verifier = { verify: async () => {} }
  const limitedDb = { query: async (sql) => sql.includes('canonical') ? { rows: [{ phone: '85987654321' }] } : { rows: [{ result: { rateLimited: true } }] } }
  await assert.rejects(createPublicOrderService({ database: limitedDb, config, turnstileVerifier: verifier }).create(input), (error) => error.code === 'ORDER_RATE_LIMITED' && error.statusCode === 429)
  const failedDb = { query: async () => { throw new Error('password=secret') } }
  await assert.rejects(createPublicOrderService({ database: failedDb, config, turnstileVerifier: verifier }).create(input), (error) => error.code === 'ORDER_DATABASE_UNAVAILABLE' && !error.message.includes('secret'))
})
