import assert from 'node:assert/strict'
import test from 'node:test'
import { mapPublicOrderDto } from '../../src/domain/publicOrderMapper.js'

function dto(overrides = {}) {
  return {
    orderCode: '123e4567-e89b-42d3-a456-426614174000', status: 'pending', totalCents: 3400,
    fulfillmentType: 'pickup', customer: { name: 'Cliente', phone: '85999999999' },
    fulfillment: { type: 'pickup' }, notes: null,
    items: [
      { productId: 1, productName: 'Bulk', saleType: 'bulk', weightGrams: 250, quantity: 2, selectionPriceCents: 1200, lineTotalCents: 2400 },
      { productId: 2, productName: 'Unit', saleType: 'unit', quantity: 1, selectionPriceCents: 1000, lineTotalCents: 1000 },
    ], ...overrides,
  }
}

test('mapeia estritamente pickup, bulk, unit e múltiplos itens', () => {
  const order = mapPublicOrderDto(dto())
  assert.equal(order.items.length, 2)
  assert.equal(order.items[0].weightGrams, 250)
  assert.equal(Object.hasOwn(order.items[1], 'weightGrams'), false)
})

test('mapeia delivery com complement e todos os status permitidos', () => {
  for (const status of ['pending', 'confirmed', 'cancelled', 'completed']) {
    const order = mapPublicOrderDto(dto({ status, fulfillmentType: 'delivery', fulfillment: { type: 'delivery', street: 'Rua', number: '1', neighborhood: 'Centro', complement: 'Casa' } }))
    assert.equal(order.status, status)
    assert.equal(order.fulfillment.complement, 'Casa')
  }
})

for (const [name, mutate, path] of [
  ['root null', () => null, 'order'],
  ['orderCode inválido', (v) => ({ ...v, orderCode: 'x' }), 'order.orderCode'],
  ['status inválido', (v) => ({ ...v, status: 'draft' }), 'order.status'],
  ['total unsafe', (v) => ({ ...v, totalCents: Number.MAX_SAFE_INTEGER + 1 }), 'order.totalCents'],
  ['item price unsafe', (v) => ({ ...v, items: [{ ...v.items[0], selectionPriceCents: Number.MAX_SAFE_INTEGER + 1 }] }), 'items[0].selectionPriceCents'],
  ['quantity inválida', (v) => ({ ...v, items: [{ ...v.items[0], quantity: 0 }] }), 'items[0].quantity'],
  ['saleType inválido', (v) => ({ ...v, items: [{ ...v.items[0], saleType: 'other' }] }), 'items[0].saleType'],
  ['fulfillment inconsistente', (v) => ({ ...v, fulfillmentType: 'delivery' }), 'order.fulfillmentType'],
  ['customer ausente', (v) => { const copy = { ...v }; delete copy.customer; return copy }, 'order.customer'],
  ['campo inesperado', (v) => ({ ...v, requestHash: 'secret' }), 'order'],
]) {
  test(`rejeita ${name}`, () => {
    const value = mutate(dto())
    assert.throws(() => mapPublicOrderDto(value), (error) => error.path === path)
  })
}
