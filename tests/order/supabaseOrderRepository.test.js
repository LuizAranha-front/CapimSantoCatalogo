import assert from 'node:assert/strict'
import test from 'node:test'
import {
  OrderRepositoryError,
  SupabaseOrderRepository,
  createSupabaseOrderRepository,
} from '../../src/repositories/supabaseOrderRepository.js'

const validDto = {
  orderCode: '123e4567-e89b-42d3-a456-426614174000', status: 'pending', totalCents: 500,
  fulfillmentType: 'pickup', customer: { name: 'A', phone: '12345678' }, fulfillment: { type: 'pickup' }, notes: null,
  items: [{ productId: 1, productName: 'P', saleType: 'unit', quantity: 1, selectionPriceCents: 500, lineTotalCents: 500 }],
}
function clientWith(result) {
  const calls = []
  return { calls, client: { schema(name) { calls.push(['schema', name]); return { rpc: async (...args) => { calls.push(['rpc', ...args]); if (result instanceof Error) throw result; return result } } } } }
}

test('chama somente api.create_order uma vez com payload exato', async () => {
  const { client, calls } = clientWith({ data: validDto, error: null })
  const payload = { idempotencyKey: 'key', customer: {}, fulfillment: {}, items: [] }
  const result = await new SupabaseOrderRepository(client).createOrder(payload)
  assert.equal(result.orderCode, validDto.orderCode)
  assert.deepEqual(calls, [['schema', 'api'], ['rpc', 'create_order', { payload }]])
})

for (const code of ['INSUFFICIENT_STOCK', 'PRODUCT_UNAVAILABLE', 'IDEMPOTENCY_KEY_REUSED', 'INVALID_FULFILLMENT']) {
  test(`normaliza ${code} como business sem detalhes backend`, async () => {
    const { client } = clientWith({ data: null, error: { code: 'P0001', status: 400, message: code, details: 'private.orders secret' } })
    await assert.rejects(new SupabaseOrderRepository(client).createOrder({}), (error) =>
      error instanceof OrderRepositoryError && error.kind === 'business' && error.code === code && !JSON.stringify(error).includes('private.orders'))
  })
}

test('distingue falha de transporte', async () => {
  const { client } = clientWith(new TypeError('network secret'))
  await assert.rejects(new SupabaseOrderRepository(client).createOrder({}), (error) =>
    error.kind === 'transport' && error.code === 'ORDER_TRANSPORT_ERROR' && !JSON.stringify(error).includes('secret'))
})

for (const status of [408, 502, 503, 504]) {
  test(`classifica HTTP ${status} de create_order como transporte`, async () => {
    const { client } = clientWith({
      data: null,
      error: { message: status === 504 ? 'upstream request timeout' : 'gateway unavailable' },
      status,
      statusText: status === 504 ? 'Gateway Timeout' : 'Gateway Error',
    })
    await assert.rejects(new SupabaseOrderRepository(client).createOrder({}), (error) => {
      assert.equal(error.kind, 'transport')
      assert.equal(error.code, 'ORDER_TRANSPORT_ERROR')
      assert.deepEqual(error.technical, { code: null, status })
      assert.doesNotMatch(error.message, /upstream|gateway|private\.|SQL/i)
      return true
    })
  })
}

test('resposta malformada é unexpected com path sanitizado', async () => {
  const { client } = clientWith({ data: { ...validDto, totalCents: '500' }, error: null })
  await assert.rejects(new SupabaseOrderRepository(client).createOrder({}), (error) =>
    error.kind === 'unexpected' && error.code === 'MALFORMED_ORDER_RESPONSE' && error.technical.path === 'order.totalCents')
})

test('factory aceita singleton client injetado', async () => {
  const { client } = clientWith({})
  assert.ok(await createSupabaseOrderRepository({ getClient: () => client }) instanceof SupabaseOrderRepository)
})
