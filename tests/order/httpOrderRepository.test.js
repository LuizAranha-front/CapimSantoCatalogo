import test from 'node:test'
import assert from 'node:assert/strict'
import { HttpOrderRepository } from '../../src/repositories/httpOrderRepository.js'

const dto = {
  orderCode: '123e4567-e89b-42d3-a456-426614174000', status: 'pending', totalCents: 500,
  fulfillmentType: 'pickup', customer: { name: 'A', phone: '85987654321' }, fulfillment: { type: 'pickup' }, notes: null,
  items: [{ productId: 1, productName: 'P', saleType: 'unit', quantity: 1, selectionPriceCents: 500, lineTotalCents: 500 }],
}
const response = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body })

test('HTTP order separates canonical order from challenge token and maps success', async () => {
  const calls = []
  const repository = new HttpOrderRepository({ apiBaseUrl: 'http://127.0.0.1:3100/', fetchImpl: async (...args) => { calls.push(args); return response(200, dto) } })
  const order = { idempotencyKey: 'same-key' }
  assert.equal((await repository.createOrder(order, { challengeToken: 'ephemeral' })).orderCode, dto.orderCode)
  assert.deepEqual(JSON.parse(calls[0][1].body), { order, challengeToken: 'ephemeral' })
  assert.equal(calls[0][0], 'http://127.0.0.1:3100/api/orders')
})

for (const [status, code, kind] of [[403, 'ORDER_CHALLENGE_FAILED', 'business'], [429, 'ORDER_RATE_LIMITED', 'business'], [503, 'ORDER_CHALLENGE_UNAVAILABLE', 'transport']]) {
  test(`HTTP order preserves ${code}`, async () => {
    const repository = new HttpOrderRepository({ apiBaseUrl: 'http://local', fetchImpl: async () => response(status, { error: { code, kind, message: 'safe' } }) })
    await assert.rejects(repository.createOrder({}, { challengeToken: 'x' }), (error) => error.code === code && error.kind === kind)
  })
}

test('HTTP order classifies network and malformed success without fallback', async () => {
  await assert.rejects(new HttpOrderRepository({ apiBaseUrl: 'http://local', fetchImpl: async () => { throw new TypeError('offline') } }).createOrder({}, { challengeToken: 'x' }), (error) => error.kind === 'transport')
  await assert.rejects(new HttpOrderRepository({ apiBaseUrl: 'http://local', fetchImpl: async () => response(200, {}) }).createOrder({}, { challengeToken: 'x' }), (error) => error.code === 'MALFORMED_ORDER_RESPONSE')
})
