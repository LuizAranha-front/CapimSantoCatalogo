export function formatCurrencyFromCents(valueCents, currency = 'BRL') {
  if (!Number.isSafeInteger(valueCents)) {
    throw new TypeError('valueCents must be a safe integer')
  }

  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency,
  }).format(valueCents / 100)
}
