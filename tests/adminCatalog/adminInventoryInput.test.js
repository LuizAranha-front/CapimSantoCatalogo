import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseInventoryQuantity,
  validateInventoryUpdateInput,
} from '../../src/domain/adminInventoryInput.js'

test('tracked aceita zero e inteiro positivo', () => {
  assert.equal(parseInventoryQuantity('0'), 0)
  assert.equal(parseInventoryQuantity('2500'), 2500)
  assert.deepEqual(validateInventoryUpdateInput('tracked', 10), {
    trackingMode: 'tracked', availableQuantity: 10,
  })
})

test('quantidade vazia, negativa, fracionária, NaN e acima de int32 são rejeitadas', () => {
  for (const value of ['', ' ', '-1', '1.5', 'NaN', '2147483648']) {
    assert.throws(
      () => parseInventoryQuantity(value),
      (error) => error.code === 'INVALID_INVENTORY_QUANTITY',
    )
  }
})

test('untracked exige null explícito', () => {
  assert.deepEqual(validateInventoryUpdateInput('untracked', null), {
    trackingMode: 'untracked', availableQuantity: null,
  })
  assert.throws(
    () => validateInventoryUpdateInput('untracked', 0),
    (error) => error.code === 'INVALID_INVENTORY_QUANTITY',
  )
})

test('tracking mode desconhecido é rejeitado', () => {
  assert.throws(
    () => validateInventoryUpdateInput('sometimes', null),
    (error) => error.code === 'INVALID_TRACKING_MODE',
  )
})
