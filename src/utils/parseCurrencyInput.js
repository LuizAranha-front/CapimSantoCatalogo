const BRAZILIAN_CURRENCY_PATTERN = /^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/

export function parseCurrencyInput(value) {
  const normalizedValue = String(value ?? '').trim()

  if (!BRAZILIAN_CURRENCY_PATTERN.test(normalizedValue)) {
    return null
  }

  const [wholePart, decimalPart = ''] = normalizedValue.split(',')
  const wholeDigits = wholePart.replaceAll('.', '')
  const decimalDigits = decimalPart.padEnd(2, '0')
  const priceCents = BigInt(wholeDigits) * 100n + BigInt(decimalDigits || '0')

  if (priceCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    return null
  }

  return Number(priceCents)
}
