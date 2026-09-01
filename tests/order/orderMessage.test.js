import assert from 'node:assert/strict'
import test from 'node:test'
import { buildOrderMessage } from '../../src/utils/orderMessage.js'

const base = {
  orderCode: 'CODE-123', status: 'pending', totalCents: 3400,
  customer: { name: 'Cliente', phone: '85999999999' }, fulfillment: { type: 'pickup' }, notes: null,
  items: [
    { productId: 1, productName: 'Bulk', saleType: 'bulk', weightGrams: 250, quantity: 2, selectionPriceCents: 1200, lineTotalCents: 2400 },
    { productId: 2, productName: 'Unit', saleType: 'unit', quantity: 1, selectionPriceCents: 1000, lineTotalCents: 1000 },
  ],
}

test('mensagem pickup usa snapshot e comunica pending sem confirmar', () => {
  const message = buildOrderMessage(base)
  assert.match(message, /CODE-123/)
  assert.match(message, /aguardando confirmação/i)
  assert.match(message, /Retirada/)
  assert.match(message, /250 g/)
  assert.match(message, /R\$\s*34,00/)
  assert.doesNotMatch(message, /pedido confirmado/i)
})

test('mensagem delivery inclui endereço, complement e notes sem inventar cidade', () => {
  const message = buildOrderMessage({ ...base, fulfillment: { type: 'delivery', street: 'Rua A', number: '10', neighborhood: 'Centro', complement: 'Casa' }, notes: 'Observação teste' })
  assert.match(message, /Rua A, 10/)
  assert.match(message, /Centro/)
  assert.match(message, /Casa/)
  assert.match(message, /Observação teste/)
  assert.doesNotMatch(message, /cidade|CEP|pagamento|prazo/i)
})

test('mensagem não usa internals, SKU ou inventory', () => {
  const message = buildOrderMessage(base)
  assert.doesNotMatch(message, /SKU|inventory|requestHash|internal/i)
})
