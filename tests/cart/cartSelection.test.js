import assert from 'node:assert/strict'
import test from 'node:test'
import { createCartItemFromSelection } from '../../src/domain/cartSelection.js'

test('novo item bulk mantém ID canônico e carrega slug auxiliar', () => {
  const item = createCartItemFromSelection({
    id: 500,
    slug: 'hibisco',
    saleType: 'bulk',
    pricePolicy: { mode: 'per_kg', priceCents: 14000, currency: 'BRL' },
  }, { weightGrams: 100 })

  assert.equal(item.itemKey, 'bulk:500:100')
  assert.equal(item.productId, 500)
  assert.equal(item.productSlug, 'hibisco')
})

test('novo item unit mantém ID canônico e carrega slug auxiliar', () => {
  const item = createCartItemFromSelection({
    id: 501,
    slug: 'produto-unit',
    saleType: 'unit',
    pricePolicy: { mode: 'per_unit', priceCents: 750, currency: 'BRL' },
  }, { quantity: 3 })

  assert.equal(item.itemKey, 'unit:501')
  assert.equal(item.productId, 501)
  assert.equal(item.productSlug, 'produto-unit')
})
