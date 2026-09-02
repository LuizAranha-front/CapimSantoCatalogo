import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdminOrderMappingError,
  mapAdminOrderDetail,
  mapAdminOrderListResponse,
} from '../../src/domain/adminOrderMapper.js'

const timestamp = '2026-09-01T12:00:00.000Z'

function listOrder(overrides = {}) {
  return {
    id: 1,
    orderCode: 'order-code',
    status: 'pending',
    version: 1,
    customerName: 'Cliente',
    fulfillmentType: 'pickup',
    totalCents: 2500,
    itemCount: 2,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  }
}

function item(overrides = {}) {
  return {
    id: 10,
    productId: 2,
    productName: 'Produto',
    productSku: 'CS-00002',
    saleType: 'bulk',
    weightGrams: 250,
    quantity: 2,
    selectionPriceCents: 3250,
    lineTotalCents: 6500,
    inventoryQuantity: 500,
    ...overrides,
  }
}

function detail(overrides = {}) {
  return {
    id: 1,
    orderCode: 'order-code',
    status: 'pending',
    version: 1,
    totalCents: 6500,
    customer: { name: 'Cliente', phone: '85984198855' },
    fulfillment: { type: 'pickup' },
    notes: null,
    items: [item()],
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides,
  }
}

test('mapeia lista sem expandir PII e preserva snapshots', () => {
  const result = mapAdminOrderListResponse({
    orders: [listOrder({ phone: 'secret', notes: 'secret', street: 'secret' })],
    totalCount: 7,
    counts: { pending: 5, confirmed: 2 },
  })
  assert.deepEqual(result, { orders: [listOrder()], totalCount: 7, counts: { pending: 5, confirmed: 2 } })
  assert.equal(Object.hasOwn(result.orders[0], 'phone'), false)
})

test('lista aceita counts null e rejeita counts ausente ou malformado', () => {
  assert.equal(mapAdminOrderListResponse({ orders: [], totalCount: 0, counts: null }).counts, null)
  for (const counts of [undefined, {}, { pending: -1, confirmed: 0 }, { pending: 1.5, confirmed: 0 }, { pending: 0, confirmed: '1' }]) {
    assert.throws(() => mapAdminOrderListResponse({ orders: [], totalCount: 0, counts }), AdminOrderMappingError)
  }
})

test('lista rejeita root, item, enum, timestamp e centavos inválidos', () => {
  for (const value of [null, [], { orders: [], totalCount: -1 }]) {
    assert.throws(() => mapAdminOrderListResponse(value), AdminOrderMappingError)
  }
  for (const overrides of [
    { id: 0 }, { status: 'other' }, { fulfillmentType: 'ship' },
    { createdAt: 'invalid' }, { totalCents: Number.MAX_SAFE_INTEGER + 1 },
  ]) {
    assert.throws(
      () => mapAdminOrderListResponse({ orders: [listOrder(overrides)], totalCount: 1, counts: null }),
      AdminOrderMappingError,
    )
  }
})

test('mapeia detalhe pickup bulk com quantity e weightGrams obrigatórios', () => {
  const result = mapAdminOrderDetail(detail())
  assert.equal(result.items[0].quantity, 2)
  assert.equal(result.items[0].weightGrams, 250)
  assert.equal(Object.hasOwn(result.items[0], 'inventoryTrackingMode'), false)
})

test('mapeia delivery, complement opcional, tracking e productId nullable', () => {
  const fulfillment = { type: 'delivery', street: 'Rua A', number: '10', neighborhood: 'Centro' }
  const result = mapAdminOrderDetail(detail({
    fulfillment,
    notes: 'Observação',
    items: [item({ productId: null, inventoryTrackingMode: 'tracked' })],
  }))
  assert.deepEqual(result.fulfillment, fulfillment)
  assert.equal(result.items[0].productId, null)
  assert.equal(result.items[0].inventoryTrackingMode, 'tracked')

  const withComplement = mapAdminOrderDetail(detail({
    fulfillment: { ...fulfillment, complement: 'Fundos' },
    items: [item({ inventoryTrackingMode: 'untracked' })],
  }))
  assert.equal(withComplement.fulfillment.complement, 'Fundos')
})

test('unit exige quantity e proíbe weightGrams', () => {
  const unit = item({ saleType: 'unit', quantity: 3, inventoryQuantity: 3 })
  delete unit.weightGrams
  assert.equal(mapAdminOrderDetail(detail({ items: [unit] })).items[0].quantity, 3)
  assert.throws(
    () => mapAdminOrderDetail(detail({ items: [{ ...unit, weightGrams: null }] })),
    AdminOrderMappingError,
  )
})

test('bulk valida mínimo e step reais e mantém quantity obrigatório', () => {
  for (const overrides of [{ weightGrams: 49 }, { weightGrams: 75 }, { quantity: 0 }]) {
    assert.throws(
      () => mapAdminOrderDetail(detail({ items: [item(overrides)] })),
      AdminOrderMappingError,
    )
  }
})

test('detalhe rejeita status, money, tracking e item malformados sem PII no erro', () => {
  for (const overrides of [
    { status: 'other' },
    { totalCents: -1 },
    { items: [item({ inventoryTrackingMode: null })] },
    { items: [item({ productName: '' })] },
  ]) {
    assert.throws(() => mapAdminOrderDetail(detail(overrides)), (error) => {
      assert.equal(error.code, 'MALFORMED_RESPONSE')
      assert.doesNotMatch(error.message, /85984198855|Cliente/)
      return true
    })
  }
})
