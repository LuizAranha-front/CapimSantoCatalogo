export function parseStockDigits(rawValue) {
  const normalizedValue = String(rawValue ?? '')

  if (normalizedValue === '') {
    return 0
  }

  if (!/^\d+$/.test(normalizedValue)) {
    return null
  }

  const quantity = BigInt(normalizedValue)

  if (quantity > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new RangeError('stock value exceeds Number.MAX_SAFE_INTEGER')
  }

  return Number(quantity)
}
