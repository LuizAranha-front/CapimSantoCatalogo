import assert from 'node:assert/strict'
import test from 'node:test'
import { isValidBrazilianPhone, normalizeBrazilianPhone } from '../../src/domain/brazilianPhone.js'
import { buildOrderMaterial } from '../../src/domain/orderPayload.js'

const cartItems = [{ productId: 1, saleType: 'unit', quantity: 1 }]

test('normaliza celulares nacionais formatados e +55 para uma identidade', () => {
  for (const phone of ['88998419885', '(88) 99841-9885', '88 99841-9885', '+55 (88) 99841-9885']) {
    assert.equal(normalizeBrazilianPhone(phone), '88998419885')
  }
})

test('normaliza telefones fixos brasileiros válidos', () => {
  for (const phone of ['8832321234', '(88) 3232-1234', '88 3232-1234']) {
    assert.equal(normalizeBrazilianPhone(phone), '8832321234')
  }
})

test('rejeita número encontrado no smoke e estruturas inválidas', () => {
  const invalidPhones = [
    '9898419885', '8898419885', '8812345678', '88098419885', '123',
    'texto', 'abc88998419885', '88998419885xyz', '08998419885',
    '+54 88 99841-9885', '++55 88998419885', '98999999999',
    '88888888888', '8833333333', '20998419885',
  ]
  for (const phone of invalidPhones) {
    assert.equal(isValidBrazilianPhone(phone), false, phone)
    assert.throws(() => normalizeBrazilianPhone(phone), (error) => error.code === 'INVALID_CUSTOMER')
  }
})

test('aceita DDD real e rejeita DDD numericamente plausível inexistente', () => {
  assert.equal(normalizeBrazilianPhone('88984198855'), '88984198855')
  assert.throws(
    () => normalizeBrazilianPhone('20984198855'),
    (error) => error.code === 'INVALID_CUSTOMER',
  )
})

test('payload envia telefone canônico e equaliza material entre formatos', () => {
  const input = (phone) => ({
    customer: { name: 'Cliente', phone }, fulfillment: { type: 'pickup' }, cartItems,
  })
  assert.deepEqual(buildOrderMaterial(input('(88) 99841-9885')), buildOrderMaterial(input('88998419885')))
  assert.equal(buildOrderMaterial(input('+55 (88) 99841-9885')).customer.phone, '88998419885')
})
