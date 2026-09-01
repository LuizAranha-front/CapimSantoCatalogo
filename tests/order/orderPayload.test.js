import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildOrderMaterial,
  buildOrderPayload,
  fingerprintOrderMaterial,
  generateOrderIdempotencyKey,
  mapCartItemsToOrderItems,
} from '../../src/domain/orderPayload.js'

const cartItems = [
  { itemKey: 'bulk:1:250', productId: 1, productSlug: 'hibisco', saleType: 'bulk', weightGrams: 250, quantity: 2, unitPriceCents: 3500, inventory: { trackingMode: 'tracked' } },
  { itemKey: 'unit:2', productId: 2, productSlug: 'oleo', saleType: 'unit', quantity: 3, unitPriceCents: 900 },
]

test('cart runtime vira somente a whitelist de items do RPC', () => {
  assert.deepEqual(mapCartItemsToOrderItems(cartItems), [
    { productId: 1, saleType: 'bulk', weightGrams: 250, quantity: 2 },
    { productId: 2, saleType: 'unit', quantity: 3 },
  ])
})

test('pickup omite endereço, notes vazio e todos os campos derivados', () => {
  const payload = buildOrderPayload({
    customer: { name: ' Cliente ', phone: ' 85984198855 ' },
    fulfillment: { type: 'pickup', street: 'não enviar' }, cartItems, notes: '  ',
  }, 'key-1')
  assert.deepEqual(payload, {
    idempotencyKey: 'key-1',
    customer: { name: 'Cliente', phone: '85984198855' },
    fulfillment: { type: 'pickup' },
    items: [
      { productId: 1, saleType: 'bulk', weightGrams: 250, quantity: 2 },
      { productId: 2, saleType: 'unit', quantity: 3 },
    ],
  })
  assert.doesNotMatch(JSON.stringify(payload), /unitPrice|productSlug|itemKey|inventory|price|total/i)
})

test('delivery normaliza endereço e inclui somente complement e notes com conteúdo', () => {
  const material = buildOrderMaterial({
    customer: { name: 'A', phone: '88998419885' }, cartItems,
    fulfillment: { type: 'delivery', street: ' Rua A ', number: ' 10 ', neighborhood: ' Centro ', complement: ' Casa ' },
    notes: ' Sem cebola ',
  })
  assert.deepEqual(material.fulfillment, { type: 'delivery', street: 'Rua A', number: '10', neighborhood: 'Centro', complement: 'Casa' })
  assert.equal(material.notes, 'Sem cebola')
})

test('delivery omite complement vazio e unit omite fisicamente weightGrams', () => {
  const material = buildOrderMaterial({
    customer: { name: 'A', phone: '88998419885' }, cartItems: [cartItems[1]],
    fulfillment: { type: 'delivery', street: 'A', number: '1', neighborhood: 'B', complement: ' ' },
  })
  assert.equal(Object.hasOwn(material.fulfillment, 'complement'), false)
  assert.equal(Object.hasOwn(material.items[0], 'weightGrams'), false)
})

test('fingerprint é determinístico e não contém idempotency key', () => {
  const material = buildOrderMaterial({ customer: { name: 'A', phone: '88998419885' }, fulfillment: { type: 'pickup' }, cartItems })
  assert.equal(fingerprintOrderMaterial(material), fingerprintOrderMaterial(structuredClone(material)))
  assert.doesNotMatch(fingerprintOrderMaterial(material), /idempotency/i)
})

test('UUID usa somente crypto.randomUUID injetável', () => {
  assert.equal(generateOrderIdempotencyKey({ randomUUID: () => 'uuid-safe' }), 'uuid-safe')
  assert.throws(() => generateOrderIdempotencyKey({}), (error) => error.code === 'IDEMPOTENCY_GENERATOR_UNAVAILABLE')
})

test('validações estruturais rápidas rejeitam customer, fulfillment e items inválidos', () => {
  assert.throws(() => buildOrderMaterial({}), (error) => error.code === 'INVALID_CHECKOUT_INPUT')
  assert.throws(() => buildOrderMaterial({ customer: { name: 'A', phone: '88998419885' }, fulfillment: { type: 'other' }, cartItems }), (error) => error.code === 'INVALID_FULFILLMENT')
  assert.throws(() => mapCartItemsToOrderItems([]), (error) => error.code === 'EMPTY_ORDER_ITEMS')
})
