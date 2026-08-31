import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdminCatalogMappingError,
  mapAdminCategories,
  mapAdminProducts,
  mapUpdatedAdminInventory,
} from '../../src/domain/adminCatalogMapper.js'

const timestamp = '2026-08-30T14:00:00+00:00'

function productEntry(overrides = {}) {
  const saleType = overrides.product?.saleType ?? 'bulk'
  const product = {
    id: 'product-1',
    sku: 'SKU-001',
    slug: 'produto-1',
    name: 'Produto 1',
    categoryId: 'category-1',
    status: 'active',
    isAvailable: true,
    isFeatured: false,
    saleType,
    pricePolicy: {
      mode: saleType === 'bulk' ? 'per_kg' : 'per_unit',
      priceCents: 12345,
      currency: 'BRL',
    },
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: null,
    shortDescription: null,
    description: null,
    usageSuggestion: null,
    properties: [],
    cautions: [],
    ingredients: [],
    glutenStatement: null,
    sortOrder: null,
    version: 7,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...overrides.product,
  }
  const inventory = {
    productId: product.id,
    trackingMode: 'untracked',
    availableQuantity: null,
    stockUnit: saleType === 'bulk' ? 'gram' : 'unit',
    version: 3,
    updatedAt: timestamp,
    ...overrides.inventory,
  }
  return { product, inventory }
}

test('categorias vazias são resultado válido', () => {
  assert.deepEqual(mapAdminCategories([]), [])
})

test('produtos vazios são resultado válido', () => {
  assert.deepEqual(mapAdminProducts([]), [])
})

test('categoria válida é normalizada por allowlist e preserva metadados', () => {
  const result = mapAdminCategories([{
    id: 'category-1', name: 'Categoria', sortOrder: 0, version: 2,
    createdAt: timestamp, updatedAt: timestamp, ignored: 'value',
  }])
  assert.deepEqual(result, [{
    id: 'category-1', name: 'Categoria', sortOrder: 0, version: 2,
    createdAt: timestamp, updatedAt: timestamp,
  }])
})

test('produto bulk preserva cents, version e timestamps', () => {
  const [result] = mapAdminProducts([productEntry()])
  assert.equal(result.product.saleType, 'bulk')
  assert.deepEqual(result.product.pricePolicy, {
    mode: 'per_kg', priceCents: 12345, currency: 'BRL',
  })
  assert.equal(result.product.version, 7)
  assert.equal(result.product.createdAt, timestamp)
  assert.equal(result.product.updatedAt, timestamp)
  assert.equal(result.inventory.version, 3)
})

test('produto unit válido preserva contrato', () => {
  const [result] = mapAdminProducts([productEntry({ product: { saleType: 'unit' } })])
  assert.equal(result.product.pricePolicy.mode, 'per_unit')
  assert.equal(result.inventory.stockUnit, 'unit')
})

test('IDs bigint e arrays nullable do backend são preservados sem defaults', () => {
  const [result] = mapAdminProducts([productEntry({
    product: { id: 42, cautions: null, ingredients: null },
    inventory: { productId: 42 },
  })])
  assert.equal(result.product.id, 42)
  assert.equal(result.inventory.productId, 42)
  assert.equal(result.product.cautions, null)
  assert.equal(result.product.ingredients, null)
})

test('todos os status administrativos são preservados', () => {
  for (const status of ['draft', 'active', 'inactive', 'archived']) {
    const [result] = mapAdminProducts([productEntry({ product: { status } })])
    assert.equal(result.product.status, status)
  }
})

test('inventory untracked exige null backend e omite availableQuantity no frontend', () => {
  const [result] = mapAdminProducts([productEntry()])
  assert.equal(Object.hasOwn(result.inventory, 'availableQuantity'), false)
})

test('inventory tracked preserva quantidade zero e positiva', () => {
  for (const availableQuantity of [0, 25]) {
    const [result] = mapAdminProducts([productEntry({
      inventory: { trackingMode: 'tracked', availableQuantity },
    })])
    assert.equal(result.inventory.availableQuantity, availableQuantity)
  }
})

test('productId divergente é rejeitado', () => {
  assert.throws(
    () => mapAdminProducts([productEntry({ inventory: { productId: 'other' } })]),
    AdminCatalogMappingError,
  )
})

test('price mode incompatível é rejeitado', () => {
  assert.throws(
    () => mapAdminProducts([productEntry({
      product: { pricePolicy: { mode: 'per_unit', priceCents: 100, currency: 'BRL' } },
    })]),
    AdminCatalogMappingError,
  )
})

test('enums desconhecidos são rejeitados', () => {
  for (const entry of [
    productEntry({ product: { status: 'deleted' } }),
    productEntry({ product: { saleType: 'subscription' } }),
    productEntry({ inventory: { trackingMode: 'sometimes' } }),
  ]) {
    assert.throws(() => mapAdminProducts([entry]), AdminCatalogMappingError)
  }
})

test('respostas não-array são rejeitadas', () => {
  assert.throws(() => mapAdminCategories({}), AdminCatalogMappingError)
  assert.throws(() => mapAdminProducts(null), AdminCatalogMappingError)
})

test('itens malformados e timestamps inválidos são rejeitados', () => {
  assert.throws(() => mapAdminCategories([null]), AdminCatalogMappingError)
  assert.throws(
    () => mapAdminProducts([productEntry({ product: { updatedAt: 'not-a-date' } })]),
    AdminCatalogMappingError,
  )
})

test('produto rejeita float em cents e inventory rejeita quantidade negativa', () => {
  assert.throws(
    () => mapAdminProducts([productEntry({
      product: { pricePolicy: { mode: 'per_kg', priceCents: 1.5, currency: 'BRL' } },
    })]),
    AdminCatalogMappingError,
  )
  assert.throws(
    () => mapAdminProducts([productEntry({
      inventory: { trackingMode: 'tracked', availableQuantity: -1 },
    })]),
    AdminCatalogMappingError,
  )
})

test('retorno de update inventory normaliza tracked zero e untracked sem quantidade', () => {
  const tracked = mapUpdatedAdminInventory({
    productId: 1, trackingMode: 'tracked', availableQuantity: 0,
    stockUnit: 'gram', version: 2, ignored: 'value',
  })
  assert.deepEqual(tracked, {
    productId: 1, trackingMode: 'tracked', availableQuantity: 0,
    stockUnit: 'gram', version: 2,
  })
  const untracked = mapUpdatedAdminInventory({
    productId: 1, trackingMode: 'untracked', availableQuantity: null,
    stockUnit: 'unit', version: 3,
  })
  assert.equal(Object.hasOwn(untracked, 'availableQuantity'), false)
})

test('retorno de update inventory falha fechado para combinação ou unidade inválida', () => {
  for (const value of [
    { productId: 1, trackingMode: 'tracked', availableQuantity: -1, stockUnit: 'gram', version: 2 },
    { productId: 1, trackingMode: 'tracked', availableQuantity: 2147483648, stockUnit: 'gram', version: 2 },
    { productId: 1, trackingMode: 'untracked', availableQuantity: 0, stockUnit: 'gram', version: 2 },
    { productId: 1, trackingMode: 'tracked', availableQuantity: 0, stockUnit: 'box', version: 2 },
  ]) {
    assert.throws(() => mapUpdatedAdminInventory(value), AdminCatalogMappingError)
  }
})
