import assert from 'node:assert/strict'
import test from 'node:test'
import { SupabaseOrderRepository } from '../../src/repositories/supabaseOrderRepository.js'
import { CheckoutController } from '../../src/services/checkoutController.js'
import { CheckoutSubmission } from '../../src/services/publicCheckout.js'

const input = (quantity = 1) => ({
  customer: { name: 'A', phone: '88998419885' }, fulfillment: { type: 'pickup' },
  cartItems: [{ productId: 1, saleType: 'unit', quantity }],
})
const order = { orderCode: 'order-1' }

test('transport retry do mesmo material reutiliza a idempotencyKey', async () => {
  const payloads = []; let calls = 0
  const controller = new CheckoutController({
    generateIdempotencyKey: () => 'K1',
    orderRepository: { async createOrder(payload) { payloads.push(payload); if (++calls === 1) throw Object.assign(new Error('transport'), { kind: 'transport' }); return order } },
  })
  await assert.rejects(controller.submit(input()))
  assert.equal(await controller.submit(input()), order)
  assert.deepEqual(payloads.map((payload) => payload.idempotencyKey), ['K1', 'K1'])
})

test('novo challenge token no retry preserva a mesma idempotencyKey', async () => {
  const attempts = []; let calls = 0
  const controller = new CheckoutController({
    generateIdempotencyKey: () => 'K-CHALLENGE',
    orderRepository: { async createOrder(payload, transport) { attempts.push({ key: payload.idempotencyKey, token: transport.challengeToken }); if (++calls === 1) throw Object.assign(new Error('provider'), { kind: 'transport' }); return order } },
  })
  await assert.rejects(controller.submit(input(), { challengeToken: 'token-1' }))
  await controller.submit(input(), { challengeToken: 'token-2' })
  assert.deepEqual(attempts, [{ key: 'K-CHALLENGE', token: 'token-1' }, { key: 'K-CHALLENGE', token: 'token-2' }])
})

test('504 realista preserva efeitos e retry explícito usa a mesma key até replay success', async () => {
  const payloads = []
  let calls = 0
  const dto = {
    orderCode: '10000000-0000-4000-8000-000000000001',
    status: 'pending',
    totalCents: 500,
    fulfillmentType: 'pickup',
    customer: { name: 'A', phone: '88998419885' },
    fulfillment: { type: 'pickup' },
    notes: null,
    items: [{
      productId: 1, productName: 'Produto', saleType: 'unit', quantity: 1,
      selectionPriceCents: 500, lineTotalCents: 500,
    }],
  }
  const client = {
    schema() {
      return {
        async rpc(name, { payload }) {
          assert.equal(name, 'create_order')
          payloads.push(payload)
          calls += 1
          return calls === 1
            ? {
                data: null,
                error: { message: 'upstream request timeout' },
                status: 504,
                statusText: 'Gateway Timeout',
              }
            : { data: dto, error: null, status: 200, statusText: 'OK' }
        },
      }
    },
  }
  const controller = new CheckoutController({
    generateIdempotencyKey: () => 'K1',
    orderRepository: new SupabaseOrderRepository(client),
  })
  const submission = new CheckoutSubmission(controller)
  const effects = []
  const callbacks = {
    storeOrder: (value) => effects.push(['store', value]),
    clearCart: () => effects.push(['clear']),
  }

  await assert.rejects(submission.submit(input(), callbacks), (error) =>
    error.kind === 'transport' && error.code === 'ORDER_TRANSPORT_ERROR')
  assert.deepEqual(effects, [])
  assert.equal(controller.attempt.idempotencyKey, 'K1')

  assert.equal(await submission.submit(input(), callbacks), controller.attempt.result)
  assert.deepEqual(payloads.map(({ idempotencyKey }) => idempotencyKey), ['K1', 'K1'])
  assert.deepEqual(effects, [['store', controller.attempt.result], ['clear']])
})

test('business retry igual reutiliza key e material corrigido gera nova key', async () => {
  const keys = ['K1', 'K2']; const payloads = []; let fail = true
  const controller = new CheckoutController({ generateIdempotencyKey: () => keys.shift(), orderRepository: { async createOrder(payload) { payloads.push(payload); if (fail) { fail = false; throw Object.assign(new Error('stock'), { kind: 'business' }) } return order } } })
  await assert.rejects(controller.submit(input()))
  assert.equal(await controller.submit(input()), order)
  assert.equal(await controller.submit(input(2)), order)
  assert.deepEqual(payloads.map((payload) => payload.idempotencyKey), ['K1', 'K1', 'K2'])
})

test('double submit in-flight reutiliza Promise e faz um RPC', async () => {
  let resolve; let calls = 0
  const pending = new Promise((done) => { resolve = done })
  const controller = new CheckoutController({ generateIdempotencyKey: () => 'K1', orderRepository: { createOrder() { calls += 1; return pending } } })
  const first = controller.submit(input()); const second = controller.submit(input())
  assert.equal(first, second)
  await new Promise((done) => setImmediate(done))
  assert.equal(calls, 1)
  resolve(order); await first
})

test('material diferente durante in-flight é bloqueado localmente', async () => {
  let resolve; const pending = new Promise((done) => { resolve = done })
  const controller = new CheckoutController({ generateIdempotencyKey: () => 'K1', orderRepository: { createOrder: () => pending } })
  const first = controller.submit(input())
  await assert.rejects(controller.submit(input(2)), (error) => error.code === 'CHECKOUT_IN_PROGRESS')
  resolve(order); await first
})

test('evento duplicado após sucesso devolve resultado sem novo RPC', async () => {
  let calls = 0
  const controller = new CheckoutController({ generateIdempotencyKey: () => 'K1', orderRepository: { async createOrder() { calls += 1; return order } } })
  assert.equal(await controller.submit(input()), order)
  assert.equal(await controller.submit(input()), order)
  assert.equal(calls, 1)
})

test('reset explícito inicia nova tentativa e não existe CartProvider', async () => {
  const keys = ['K1', 'K2']; const payloads = []
  const controller = new CheckoutController({ generateIdempotencyKey: () => keys.shift(), orderRepository: { async createOrder(payload) { payloads.push(payload); return order } } })
  await controller.submit(input()); controller.resetAttempt(); await controller.submit(input())
  assert.deepEqual(payloads.map((payload) => payload.idempotencyKey), ['K1', 'K2'])
  assert.equal(Object.hasOwn(controller, 'cart'), false)
})

test('telefone brasileiro inválido bloqueia antes do repository', () => {
  let calls = 0
  const controller = new CheckoutController({
    generateIdempotencyKey: () => 'K1',
    orderRepository: { async createOrder() { calls += 1; return order } },
  })
  assert.throws(
    () => controller.submit({ ...input(), customer: { name: 'A', phone: '9898419885' } }),
    (error) => error.code === 'INVALID_CUSTOMER',
  )
  assert.equal(calls, 0)
})
