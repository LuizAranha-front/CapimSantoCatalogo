import { formatCurrencyFromCents } from './currency.js'

export function buildCartMessage(cartItems, products, orderNote, cartTotalCents) {
  const lines = []

  lines.push('Olá! Gostaria de fazer este pedido na Capim Santo:\n')

  cartItems.forEach((item) => {
    const product = products.find((candidate) => candidate.id === item.productId)

    if (!product) {
      return
    }

    const itemSubtotalCents = item.quantity * item.unitPriceCents

    if (item.saleType === 'unit') {
      lines.push(
        `• ${product.name}`,
        `Quantidade: ${item.quantity} un.`,
        `Preço unitário: ${formatCurrencyFromCents(item.unitPriceCents)}`,
        `Subtotal: ${formatCurrencyFromCents(itemSubtotalCents)}`,
        '',
      )
    } else {
      lines.push(
        `• ${product.name} — ${item.weightGrams} g`,
        `Quantidade: ${item.quantity}`,
        `Subtotal: ${formatCurrencyFromCents(itemSubtotalCents)}`,
        '',
      )
    }
  })

  lines.push(`Total: ${formatCurrencyFromCents(cartTotalCents)}`)

  if (orderNote.trim()) {
    lines.push('', 'Observação:', orderNote.trim())
  }

  return lines.join('\n')
}
