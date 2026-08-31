import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canAddCartSelection,
  getCartInventoryIssues,
} from '../../src/domain/cartInventory.js'

const product = {
  id: 500,
  slug: 'hibisco',
  status: 'active',
  isAvailable: true,
  saleType: 'bulk',
}
const cartItems = [{
  itemKey: 'bulk:500:100', productId: 500, productSlug: 'hibisco',
  saleType: 'bulk', weightGrams: 100, quantity: 2,
}]

const inventory = (trackingMode, availableQuantity) => ({
  productId: 500,
  trackingMode,
  stockUnit: 'gram',
  ...(trackingMode === 'tracked' ? { availableQuantity } : {}),
})

test('tracked zero e quantidade abaixo da demanda geram issue', () => {
  for (const availableQuantity of [0, 199]) {
    const issues = getCartInventoryIssues(
      cartItems,
      [product],
      [inventory('tracked', availableQuantity)],
    )
    assert.equal(issues.length, 1)
    assert.equal(issues[0].code, 'INSUFFICIENT_INVENTORY')
  }
})

test('untracked não limita nem gera issue', () => {
  const record = inventory('untracked')
  assert.deepEqual(getCartInventoryIssues(cartItems, [product], [record]), [])
  assert.equal(canAddCartSelection({
    cartItems,
    product,
    selection: { weightGrams: 100 },
    inventoryRecord: record,
  }).allowed, true)
})

test('isAvailable false bloqueia nova seleção', () => {
  assert.equal(canAddCartSelection({
    cartItems,
    product: { ...product, isAvailable: false },
    selection: { weightGrams: 100 },
    inventoryRecord: inventory('untracked'),
  }).allowed, false)
})
