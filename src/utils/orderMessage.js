import { formatCurrencyFromCents } from './currency.js'

const STATUS_LABELS = {
  pending: 'Solicitação recebida — aguardando confirmação',
  confirmed: 'Pedido confirmado',
  cancelled: 'Pedido cancelado',
  completed: 'Pedido concluído',
}

export function buildOrderMessage(order) {
  const lines = [
    'Olá! Seguem os dados da solicitação registrada na Capim Santo:',
    '',
    `Código do pedido: ${order.orderCode}`,
    `Status: ${STATUS_LABELS[order.status]}`,
    `Cliente: ${order.customer.name}`,
    `Telefone: ${order.customer.phone}`,
    '',
  ]

  if (order.fulfillment.type === 'pickup') {
    lines.push('Forma de recebimento: Retirada', '')
  } else {
    lines.push(
      'Forma de recebimento: Entrega',
      `Endereço: ${order.fulfillment.street}, ${order.fulfillment.number}`,
      `Bairro: ${order.fulfillment.neighborhood}`,
    )
    if (order.fulfillment.complement) {
      lines.push(`Complemento: ${order.fulfillment.complement}`)
    }
    lines.push('')
  }

  order.items.forEach((item) => {
    lines.push(`• ${item.productName}`)
    if (item.saleType === 'bulk') lines.push(`Peso: ${item.weightGrams} g`)
    lines.push(
      `Quantidade: ${item.quantity}${item.saleType === 'unit' ? ' un.' : ''}`,
      `Preço da seleção: ${formatCurrencyFromCents(item.selectionPriceCents)}`,
      `Subtotal: ${formatCurrencyFromCents(item.lineTotalCents)}`,
      '',
    )
  })
  lines.push(`Total: ${formatCurrencyFromCents(order.totalCents)}`)
  if (order.notes) lines.push('', 'Observação:', order.notes)
  return lines.join('\n')
}
