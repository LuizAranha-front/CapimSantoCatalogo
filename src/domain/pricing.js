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

export function getSelectionPriceCents(product, selection) {
  if (!product || typeof product !== 'object') {
    throw new TypeError('product must be an object')
  }

  if (product.saleType === 'bulk') {
    return calculateBulkPriceCents(product.pricePolicy, selection?.weightGrams)
  }

  if (product.saleType === 'unit') {
    if (product.pricePolicy?.mode !== 'per_unit') {
      throw new RangeError('pricePolicy.mode must be per_unit')
    }

    if (
      !Number.isSafeInteger(product.pricePolicy.priceCents) ||
      product.pricePolicy.priceCents < 0
    ) {
      throw new RangeError('pricePolicy.priceCents must be a non-negative safe integer')
    }

    return product.pricePolicy.priceCents
  }

  throw new RangeError('product.saleType must be bulk or unit')
}
