import assert from 'node:assert/strict'
import test from 'node:test'
import { buildWhatsAppOrderUrl, CheckoutSubmission, getCheckoutErrorMessage } from '../../src/services/publicCheckout.js'

const order = {
  orderCode: '10000000-0000-4000-8000-000000000001', status: 'pending', totalCents: 2750,
  fulfillmentType: 'pickup', customer: { name: 'Ana', phone: '85999999999' },
  fulfillment: { type: 'pickup' }, notes: null,
  items: [{ productId: 1, productName: 'Produto servidor', saleType: 'unit', quantity: 1, selectionPriceCents: 2750, lineTotalCents: 2750 }],
}

test('sucesso guarda DTO antes de limpar e evento duplicado não repete efeitos', async () => {
  const events = []; let calls = 0
  const submission = new CheckoutSubmission({ async submit() { calls += 1; return order } })
  const callbacks = { storeOrder: (value) => events.push(['store', value]), clearCart: () => events.push(['clear']) }
  assert.equal(await submission.submit({}, callbacks), order)
  assert.equal(await submission.submit({}, callbacks), order)
  assert.equal(calls, 1)
  assert.deepEqual(events, [['store', order], ['clear']])
})

test('falhas de transporte e negócio nunca limpam nem guardam order', async () => {
  for (const error of [Object.assign(new Error('offline'), { kind: 'transport' }), Object.assign(new Error('stock'), { kind: 'business', code: 'INSUFFICIENT_STOCK' })]) {
    let effects = 0
    const submission = new CheckoutSubmission({ submit: async () => { throw error } })
    await assert.rejects(submission.submit({}, { storeOrder: () => { effects += 1 }, clearCart: () => { effects += 1 } }))
    assert.equal(effects, 0)
  }
})

test('mensagens amigáveis cobrem códigos de negócio e transporte', () => {
  const codes = ['INSUFFICIENT_STOCK', 'PRODUCT_UNAVAILABLE', 'PRODUCT_NOT_PUBLIC', 'PRODUCT_NOT_FOUND', 'SALE_TYPE_MISMATCH', 'INVALID_INVENTORY', 'INVALID_CUSTOMER', 'INVALID_FULFILLMENT', 'INVALID_ITEM', 'ORDER_LIMIT_EXCEEDED', 'IDEMPOTENCY_KEY_REUSED']
  for (const code of codes) assert.doesNotMatch(getCheckoutErrorMessage({ kind: 'business', code }), /undefined|SQL/i)
  assert.match(getCheckoutErrorMessage({ kind: 'transport' }), /preservados/)
  assert.match(getCheckoutErrorMessage({ kind: 'transport' }), /confirmar o envio/)
  assert.match(getCheckoutErrorMessage({ code: 'INSUFFICIENT_STOCK' }), /Revise.*carrinho/)
})

test('WhatsApp usa telefone normalizado e exclusivamente snapshot servidor', () => {
  const url = buildWhatsAppOrderUrl(order, '+55 (98) 4198-876')
  assert.match(url, /^https:\/\/wa\.me\/55984198876\?text=/)
  const message = decodeURIComponent(url.split('?text=')[1])
  assert.match(message, /Produto servidor/)
  assert.match(message, /R\$\s27,50/)
  assert.doesNotMatch(message, /preview|carrinho/i)
  assert.equal(buildWhatsAppOrderUrl(order, ''), null)
})
