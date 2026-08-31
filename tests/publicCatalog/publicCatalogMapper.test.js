import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PublicCatalogMappingError,
  mapPublicProductDto,
  mapPublicProductDtos,
} from '../../src/domain/publicCatalogMapper.js'
import { calculateBulkPriceCents, getSelectionPriceCents } from '../../src/domain/pricing.js'

function dto(overrides = {}) {
  return {
    id: 41,
    slug: 'produto-cloud',
    name: 'Produto Cloud',
    category: { id: 'categoria-cloud', name: 'Categoria Cloud' },
    isAvailable: true,
    isFeatured: false,
    saleType: 'bulk',
    pricePolicy: { mode: 'per_kg', priceCents: 10000, currency: 'BRL' },
    imagePrimary: null,
    shortDescription: 'Resumo',
    description: 'Descrição',
    usageSuggestion: null,
    properties: [],
    cautions: null,
    ingredients: ['Ingrediente'],
    glutenStatement: null,
    sortOrder: 10,
    availabilityStatus: 'available',
    inventory: { trackingMode: 'untracked', availableQuantity: null },
    ...overrides,
  }
}

test('mapeia Product bulk/untracked e preserva identidade Cloud', () => {
  const { product, inventory } = mapPublicProductDto(dto())
  assert.deepEqual(product, {
    id: 41, slug: 'produto-cloud', name: 'Produto Cloud',
    categoryId: 'categoria-cloud', status: 'active', isAvailable: true,
    isFeatured: false, saleType: 'bulk',
    pricePolicy: { mode: 'per_kg', priceCents: 10000, currency: 'BRL' },
    imagePrimary: null, shortDescription: 'Resumo', description: 'Descrição',
    usageSuggestion: null, properties: [], cautions: null,
    ingredients: ['Ingrediente'], glutenStatement: null, sortOrder: 10,
  })
  assert.deepEqual(inventory, {
    productId: 41, trackingMode: 'untracked', stockUnit: 'gram', availableQuantity: null,
  })
  assert.equal(Object.hasOwn(product, 'sku'), false)
  assert.equal(Object.hasOwn(product, 'version'), false)
})

test('preserva quantidade tracked positiva e zero sem coerção', () => {
  assert.equal(mapPublicProductDto(dto({ inventory: { trackingMode: 'tracked', availableQuantity: 25 } })).inventory.availableQuantity, 25)
  assert.equal(mapPublicProductDto(dto({ inventory: { trackingMode: 'tracked', availableQuantity: 0 } })).inventory.availableQuantity, 0)
})

test('deriva stockUnit unit sem inventar configuração comercial', () => {
  const { product, inventory } = mapPublicProductDto(dto({
    saleType: 'unit',
    pricePolicy: { mode: 'per_unit', priceCents: 399, currency: 'BRL' },
    inventory: { trackingMode: 'tracked', availableQuantity: 7 },
  }))
  assert.equal(inventory.stockUnit, 'unit')
  assert.equal(inventory.availableQuantity, 7)
  assert.equal(Object.hasOwn(product, 'unitConfig'), false)
  assert.equal(getSelectionPriceCents(product, { quantity: 1 }), 399)
})

test('mantém editoriais null, arrays, strings e sortOrder semanticamente intactos', () => {
  const source = dto({
    imagePrimary: '/image.webp', shortDescription: null, description: '',
    usageSuggestion: 'Usar', properties: ['A'], cautions: [],
    ingredients: null, glutenStatement: 'Pode conter glúten.', sortOrder: 40,
  })
  const { product } = mapPublicProductDto(source)
  assert.deepEqual(
    [product.imagePrimary, product.shortDescription, product.description,
      product.usageSuggestion, product.properties, product.cautions,
      product.ingredients, product.glutenStatement, product.sortOrder],
    ['/image.webp', null, '', 'Usar', ['A'], [], null, 'Pode conter glúten.', 40],
  )
})

test('pricePolicy permanece compatível com os helpers existentes', () => {
  const { product } = mapPublicProductDto(dto())
  assert.equal(calculateBulkPriceCents(product.pricePolicy, 250), 2500)
  assert.equal(getSelectionPriceCents(product, { weightGrams: 250 }), 2500)
})

test('lista vazia produz arrays vazios', () => {
  assert.deepEqual(mapPublicProductDtos([]), { products: [], inventory: [] })
})

for (const [name, value, path] of [
  ['inventory ausente', undefined, 'products[0].inventory'],
  ['trackingMode inválido', { trackingMode: 'automatic', availableQuantity: null }, 'products[0].inventory.trackingMode'],
]) {
  test(`${name} falha explicitamente`, () => {
    assert.throws(
      () => mapPublicProductDto(dto({ inventory: value })),
      (error) => error instanceof PublicCatalogMappingError && error.path === path,
    )
  })
}

test('saleType desconhecido não fabrica stockUnit', () => {
  assert.throws(
    () => mapPublicProductDto(dto({ saleType: 'subscription' })),
    (error) => error instanceof PublicCatalogMappingError && error.path === 'products[0].saleType',
  )
})
