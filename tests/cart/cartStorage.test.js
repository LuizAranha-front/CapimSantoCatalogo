import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CART_STORAGE_KEY,
  canReconcileCartCatalog,
  readStoredCartItems,
  reconcileCartItems,
  saveCartItems,
} from '../../src/storage/cartStorage.js'

const bulkProduct = (overrides = {}) => ({
  id: 500,
  slug: 'hibisco',
  saleType: 'bulk',
  pricePolicy: { mode: 'per_kg', priceCents: 14000, currency: 'BRL' },
  ...overrides,
})

const unitProduct = (overrides = {}) => ({
  id: 501,
  slug: 'produto-unit',
  saleType: 'unit',
  pricePolicy: { mode: 'per_unit', priceCents: 750, currency: 'BRL' },
  ...overrides,
})

const bulkEntry = (overrides = {}) => ({
  productId: 500,
  productSlug: 'hibisco',
  saleType: 'bulk',
  weightGrams: 100,
  quantity: 1,
  ...overrides,
})

function withStorage(value, callback) {
  const writes = []
  const previousWindow = globalThis.window
  globalThis.window = {
    localStorage: {
      getItem: () => value,
      setItem: (key, nextValue) => writes.push([key, nextValue]),
    },
  }

  try {
    return callback(writes)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
}

test('ID atual e slug correspondente resolvem o item', () => {
  const [item] = reconcileCartItems([bulkEntry()], [bulkProduct()])
  assert.equal(item.productId, 500)
  assert.equal(item.productSlug, 'hibisco')
})

test('ID inválido e slug exato único reparam o ID', () => {
  const [item] = reconcileCartItems(
    [bulkEntry({ productId: 100 })],
    [bulkProduct()],
  )
  assert.equal(item.productId, 500)
})

test('ID inválido e slug inexistente removem o item', () => {
  assert.deepEqual(
    reconcileCartItems([bulkEntry({ productId: 100, productSlug: 'ausente' })], [bulkProduct()]),
    [],
  )
})

test('legacy sem slug permanece quando o ID resolve e ganha slug runtime', () => {
  const entry = bulkEntry()
  delete entry.productSlug
  const [item] = reconcileCartItems([entry], [bulkProduct()])
  assert.equal(item.productSlug, 'hibisco')
})

test('legacy sem slug e ID inválido é removido sem fallback', () => {
  const entry = bulkEntry({ productId: 100, name: 'Hibisco', unitPriceCents: 1400 })
  delete entry.productSlug
  assert.deepEqual(reconcileCartItems([entry], [bulkProduct()]), [])
})

test('nome e preço desconhecidos nunca são usados como identidade', () => {
  assert.deepEqual(
    reconcileCartItems([
      bulkEntry({ productId: 100, productSlug: 'ausente', name: 'Hibisco', unitPriceCents: 1400 }),
    ], [bulkProduct()]),
    [],
  )
})

test('conflito ID e slug resolve pelo slug único e não pelo ID', () => {
  const productA = bulkProduct({ id: 600, slug: 'produto-a' })
  const productB = bulkProduct({ id: 700, slug: 'produto-b' })
  const [item] = reconcileCartItems([
    bulkEntry({ productId: 600, productSlug: 'produto-b' }),
  ], [productA, productB])
  assert.equal(item.productId, 700)
  assert.equal(item.productSlug, 'produto-b')
})

test('conflito ID e slug inexistente remove o item', () => {
  assert.deepEqual(
    reconcileCartItems([bulkEntry({ productSlug: 'ausente' })], [bulkProduct()]),
    [],
  )
})

test('slug duplicado é ambíguo e remove o item', () => {
  assert.deepEqual(
    reconcileCartItems([bulkEntry({ productId: 100 })], [
      bulkProduct(),
      bulkProduct({ id: 600 }),
    ]),
    [],
  )
})

test('save inclui slug e somente a whitelist bulk', () => {
  withStorage(null, (writes) => {
    saveCartItems([{
      ...bulkEntry(),
      itemKey: 'bulk:500:100',
      unitPriceCents: 1400,
      inventory: { trackingMode: 'tracked', availableQuantity: 2 },
      name: 'Hibisco',
    }])
    assert.deepEqual(JSON.parse(writes[0][1]), [bulkEntry()])
    assert.equal(writes[0][0], CART_STORAGE_KEY)
  })
})

test('save unit omite peso e campos derivados', () => {
  withStorage(null, (writes) => {
    saveCartItems([{
      itemKey: 'unit:501', productId: 501, productSlug: 'produto-unit',
      saleType: 'unit', quantity: 3, unitPriceCents: 750,
    }])
    assert.deepEqual(JSON.parse(writes[0][1]), [{
      productId: 501, productSlug: 'produto-unit', saleType: 'unit', quantity: 3,
    }])
  })
})

test('persistir carrinho limpo repetidamente grava somente [] na chave do carrinho', () => {
  withStorage(null, (writes) => {
    saveCartItems([])
    saveCartItems([])
    assert.deepEqual(writes, [
      [CART_STORAGE_KEY, '[]'],
      [CART_STORAGE_KEY, '[]'],
    ])
    assert.equal(writes.some(([key]) => key === 'capimSantoCatalog' || key === 'capimSantoInventory'), false)
  })
})

test('preço é recalculado do Product Cloud atual', () => {
  const [item] = reconcileCartItems([bulkEntry()], [bulkProduct()])
  assert.equal(item.unitPriceCents, 1400)
  const [repriced] = reconcileCartItems([item], [bulkProduct({
    pricePolicy: { mode: 'per_kg', priceCents: 20000, currency: 'BRL' },
  })])
  assert.equal(repriced.unitPriceCents, 2000)
})

test('saleType incompatível com o Product atual remove o item', () => {
  assert.deepEqual(reconcileCartItems([bulkEntry()], [unitProduct({ id: 500, slug: 'hibisco' })]), [])
})

test('bulk inválido é removido e legacy bulk válido sem saleType permanece', () => {
  assert.deepEqual(reconcileCartItems([bulkEntry({ weightGrams: 75 })], [bulkProduct()]), [])
  const legacy = bulkEntry()
  delete legacy.saleType
  assert.equal(reconcileCartItems([legacy], [bulkProduct()]).length, 1)
})

test('unit inválido com weightGrams é removido', () => {
  assert.deepEqual(reconcileCartItems([{
    productId: 501, productSlug: 'produto-unit', saleType: 'unit', quantity: 1, weightGrams: 50,
  }], [unitProduct()]), [])
})

test('JSON inválido e raiz não-array retornam vazio', () => {
  withStorage('{', () => assert.deepEqual(readStoredCartItems([bulkProduct()]), []))
  withStorage('{}', () => assert.deepEqual(readStoredCartItems([bulkProduct()]), []))
})

test('item inválido não remove item válido e campos desconhecidos são ignorados', () => {
  const result = reconcileCartItems([
    null,
    bulkEntry({ unknown: true }),
    bulkEntry({ quantity: 0 }),
  ], [bulkProduct()])
  assert.equal(result.length, 1)
  assert.equal(Object.hasOwn(result[0], 'unknown'), false)
})

test('duplicatas bulk são consolidadas com soma correta', () => {
  const result = reconcileCartItems([
    bulkEntry({ quantity: 2 }),
    bulkEntry({ quantity: 3 }),
  ], [bulkProduct()])
  assert.equal(result.length, 1)
  assert.equal(result[0].quantity, 5)
})

test('duplicatas unit são consolidadas com soma correta', () => {
  const entry = { productId: 501, productSlug: 'produto-unit', saleType: 'unit', quantity: 2 }
  const result = reconcileCartItems([entry, { ...entry, quantity: 4 }], [unitProduct()])
  assert.equal(result.length, 1)
  assert.equal(result[0].quantity, 6)
})

test('overflow ao consolidar descarta a linha inteira em fail-closed', () => {
  const result = reconcileCartItems([
    bulkEntry({ quantity: Number.MAX_SAFE_INTEGER }),
    bulkEntry({ quantity: 1 }),
  ], [bulkProduct()])
  assert.deepEqual(result, [])
})

test('snapshot Cloud válido vazio remove todos os órfãos', () => {
  assert.deepEqual(reconcileCartItems([bulkEntry()], []), [])
})

test('gate só libera reconciliação para snapshot Cloud pronto e sem erro', () => {
  assert.equal(canReconcileCartCatalog({ isReady: false, isLoading: true, error: null }), false)
  assert.equal(canReconcileCartCatalog({ isReady: true, isLoading: true, error: null }), false)
  assert.equal(canReconcileCartCatalog({ isReady: true, isLoading: false, error: new Error('offline') }), false)
  assert.equal(canReconcileCartCatalog({ isReady: true, isLoading: false, error: null }), true)
})
