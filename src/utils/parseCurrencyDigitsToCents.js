export function parseCurrencyDigitsToCents(rawValue) {
  const normalizedValue = String(rawValue ?? '')

  if (normalizedValue === '') {
    return 0
  }

  const digits = normalizedValue.replace(/\D/g, '')

  if (!digits) {
    return null
  }

  const priceCents = BigInt(digits)

  if (priceCents > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('currency value exceeds Number.MAX_SAFE_INTEGER')
  }

  return Number(priceCents)
}
