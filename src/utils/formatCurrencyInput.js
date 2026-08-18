export function formatCurrencyInput(priceCents) {
  if (!Number.isSafeInteger(priceCents) || priceCents < 0) {
    return ''
  }

  const cents = BigInt(priceCents)
  const wholePart = cents / 100n
  const decimalPart = String(cents % 100n).padStart(2, '0')

  return `${wholePart.toLocaleString('pt-BR')},${decimalPart}`
}
