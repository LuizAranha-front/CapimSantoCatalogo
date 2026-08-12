export function calculateBulkPriceCents(pricePolicy, weightGrams) {
  if (!pricePolicy || typeof pricePolicy !== 'object') {
    throw new TypeError('pricePolicy must be an object')
  }

  if (pricePolicy.mode !== 'per_kg') {
    throw new RangeError('pricePolicy.mode must be per_kg')
  }

  if (!Number.isSafeInteger(pricePolicy.priceCents) || pricePolicy.priceCents < 0) {
    throw new RangeError('pricePolicy.priceCents must be a non-negative safe integer')
  }

  if (!Number.isSafeInteger(weightGrams) || weightGrams <= 0) {
    throw new RangeError('weightGrams must be a positive safe integer')
  }

  const proportionalPriceCents = (pricePolicy.priceCents * weightGrams) / 1000
  const roundedPriceCents = Math.round(proportionalPriceCents)

  if (!Number.isSafeInteger(roundedPriceCents)) {
    throw new RangeError('calculated price must be a safe integer')
  }

  return roundedPriceCents
}
