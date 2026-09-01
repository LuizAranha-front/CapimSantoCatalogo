import assert from 'node:assert/strict'
import test from 'node:test'
import { CheckoutController } from '../../src/services/checkoutController.js'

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
