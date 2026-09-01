import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createCheckoutReviewInput } from '../../src/domain/checkoutReview.js'

const cartItems = [{
  itemKey: 'bulk:1:100', productId: 1, productSlug: 'hibisco', saleType: 'bulk',
  weightGrams: 100, quantity: 2, unitPriceCents: 1400,
}]

test('EDIT cria snapshot REVIEW completo sem repository e com telefone canônico', () => {
  const review = createCheckoutReviewInput({
    name: ' Cliente ', phone: '(88) 98419-8855', fulfillmentType: 'delivery',
    street: ' Rua A ', number: ' 10 ', neighborhood: ' Centro ',
    complement: ' Casa ', notes: ' Observação ',
  }, cartItems)
  assert.deepEqual(review.customer, { name: 'Cliente', phone: '88984198855' })
  assert.deepEqual(review.fulfillment, {
    type: 'delivery', street: 'Rua A', number: '10', neighborhood: 'Centro', complement: 'Casa',
  })
  assert.equal(review.notes, 'Observação')
  assert.deepEqual(review.cartItems, cartItems)
  assert.notEqual(review.cartItems, cartItems)
})

test('pickup REVIEW exclui endereço oculto e preserva notes vazio', () => {
  const review = createCheckoutReviewInput({
    name: 'Cliente', phone: '88984198855', fulfillmentType: 'pickup',
    street: 'não enviar', number: '1', neighborhood: 'não enviar', complement: 'não enviar', notes: '',
  }, cartItems)
  assert.deepEqual(review.fulfillment, { type: 'pickup' })
  assert.equal(review.notes, '')
})

test('telefone repetitivo bloqueia antes de REVIEW', () => {
  assert.throws(
    () => createCheckoutReviewInput({
      name: 'Cliente', phone: '98999999999', fulfillmentType: 'pickup', notes: '',
    }, cartItems),
    (error) => error.code === 'INVALID_CUSTOMER',
  )
})

test('página separa review de submit e voltar não limpa form ou carrinho', async () => {
  const source = await readFile(new URL('../../src/pages/CheckoutPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /setStatus\('REVIEW'\)/)
  assert.match(source, /Revisar solicitação/)
  assert.match(source, /Voltar e corrigir/)
  assert.match(source, /Confirmar e enviar solicitação/)
  assert.match(source, /await submission\.submit\(reviewInput/)
  const backHandler = source.match(/const handleBackToEdit = \(\) => \{([^]*?)\n  \}/)?.[1] ?? ''
  assert.doesNotMatch(backHandler, /setForm|clearCart|getSubmission|\.submit/)
})
