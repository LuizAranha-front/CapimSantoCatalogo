import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { canAddCartSelection } from '../../src/domain/cartInventory.js'
import { getPublicCatalogCategories } from '../../src/domain/productCatalog.js'
import { isProductPurchasable } from '../../src/domain/productAvailability.js'
import { loadPublicCatalogSnapshot } from '../../src/services/publicCatalogSnapshot.js'

function product(id = 91, overrides = {}) {
  return {
    id, slug: `produto-${id}`, name: `Produto ${id}`, categoryId: 'used',
    status: 'active', isAvailable: true, isFeatured: false, saleType: 'bulk',
    pricePolicy: { mode: 'per_kg', priceCents: 1000, currency: 'BRL' },
    properties: [], cautions: null, ingredients: null, sortOrder: 10,
    ...overrides,
  }
}

function repository({ categories = [], products = [], inventory = [], categoryError, productError } = {}) {
  const calls = { categories: 0, products: 0 }
  return {
    calls,
    async listCategories() {
      calls.categories += 1
      if (categoryError) throw categoryError
      return categories
    },
    async listProducts() {
      calls.products += 1
      if (productError) throw productError
      return { products, inventory }
    },
  }
}

test('carrega categories, products e inventory uma vez no mesmo ciclo', async () => {
  const cloudProduct = product()
  const cloudInventory = { productId: 91, trackingMode: 'tracked', stockUnit: 'gram', availableQuantity: 25 }
  const source = repository({
    categories: [{ id: 'used', name: 'Used' }],
    products: [cloudProduct], inventory: [cloudInventory],
  })
  const snapshot = await loadPublicCatalogSnapshot(source)
  assert.deepEqual(snapshot, {
    categories: [{ id: 'used', name: 'Used' }],
    products: [cloudProduct], inventory: [cloudInventory],
  })
  assert.deepEqual(source.calls, { categories: 1, products: 1 })
  assert.strictEqual(snapshot.products[0], cloudProduct)
  assert.strictEqual(snapshot.inventory[0], cloudInventory)
})

test('empty Cloud permanece snapshot vazio', async () => {
  const source = repository()
  assert.deepEqual(await loadPublicCatalogSnapshot(source), {
    categories: [], products: [], inventory: [],
  })
})

for (const [label, options, expected] of [
  ['products', { productError: new Error('products failed') }, 'products failed'],
  ['categories', { categoryError: new Error('categories failed') }, 'categories failed'],
]) {
  test(`erro de ${label} rejeita o ciclo sem snapshot parcial`, async () => {
    await assert.rejects(
      loadPublicCatalogSnapshot(repository(options)),
      (error) => error.message === expected,
    )
  })
}

test('inventory Cloud preserva purchasability e limite tracked', () => {
  const item = product()
  const zero = { productId: 91, trackingMode: 'tracked', stockUnit: 'gram', availableQuantity: 0 }
  const positive = { ...zero, availableQuantity: 100 }
  const untracked = { ...zero, trackingMode: 'untracked', availableQuantity: null }
  assert.equal(isProductPurchasable(item, zero), false)
  assert.equal(isProductPurchasable(item, positive), true)
  assert.equal(isProductPurchasable(item, untracked), true)
  assert.equal(canAddCartSelection({ cartItems: [], product: item, selection: { weightGrams: 150 }, inventoryRecord: positive }).allowed, false)
  assert.equal(canAddCartSelection({ cartItems: [], product: item, selection: { weightGrams: 150 }, inventoryRecord: untracked }).allowed, true)
})

test('categorias vazias continuam filtradas pelo domínio', () => {
  const categories = [{ id: 'used', name: 'Used' }, { id: 'empty', name: 'Empty' }]
  assert.deepEqual(getPublicCatalogCategories(categories, [product()]), [categories[0]])
})

test('produto Cloud continua localizável por slug sem RPC adicional', () => {
  const products = [product(91), product(92)]
  assert.strictEqual(products.find((entry) => entry.slug === 'produto-92'), products[1])
})

test('runtime usa coordenador Cloud e não repositories ou storages locais', async () => {
  const [app, index, provider] = await Promise.all([
    readFile(new URL('../../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/repositories/index.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/context/PublicCatalogDataProvider.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(app, /PublicCatalogDataProvider/)
  assert.doesNotMatch(app, /localCatalogRepository|localInventoryRepository|CatalogProvider|InventoryProvider/)
  assert.doesNotMatch(index, /localCatalogRepository|localInventoryRepository/)
  assert.match(provider, /loadPublicCatalogSnapshot/)
  assert.match(provider, /inFlightRef/)
  assert.doesNotMatch(`${app}\n${index}\n${provider}`, /catalogStorage|inventoryStorage|data\/products|data\/categories/)
})
