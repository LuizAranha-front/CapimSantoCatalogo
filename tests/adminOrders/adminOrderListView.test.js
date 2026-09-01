import assert from 'node:assert/strict'
import test from 'node:test'
import { getAdminNavigationSection } from '../../src/domain/adminNavigation.js'
import {
  ADMIN_ORDER_FILTERS,
  formatAdminOrderItemCount,
  getAdminOrderFulfillmentLabel,
} from '../../src/domain/adminOrderListView.js'

test('navegação ativa apenas prefixos administrativos completos', () => {
  assert.equal(getAdminNavigationSection('/admin/products'), 'products')
  assert.equal(getAdminNavigationSection('/admin/products/1'), 'products')
  assert.equal(getAdminNavigationSection('/admin/orders'), 'orders')
  assert.equal(getAdminNavigationSection('/admin/orders/1'), 'orders')
  for (const path of ['/admin/ordersXYZ', '/admin/productsXYZ', '/admin', '/', null]) {
    assert.equal(getAdminNavigationSection(path), null)
  }
})

test('filtros preservam valores técnicos e labels de apresentação', () => {
  assert.deepEqual(ADMIN_ORDER_FILTERS.map(({ value }) => value), [
    null, 'pending', 'confirmed', 'cancelled', 'completed',
  ])
  assert.deepEqual(ADMIN_ORDER_FILTERS.map(({ label }) => label), [
    'Todos', 'Pendentes', 'Confirmados', 'Cancelados', 'Concluídos',
  ])
})

test('recebimento e contagem usam labels sem reinterpretar itemCount', () => {
  assert.equal(getAdminOrderFulfillmentLabel('pickup'), 'Retirada')
  assert.equal(getAdminOrderFulfillmentLabel('delivery'), 'Entrega')
  assert.equal(getAdminOrderFulfillmentLabel('other'), null)
  assert.equal(formatAdminOrderItemCount(1), '1 item')
  assert.equal(formatAdminOrderItemCount(2), '2 itens')
})
