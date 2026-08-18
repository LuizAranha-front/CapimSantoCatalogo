export function getPriceModeForSaleType(saleType) {
  if (saleType === 'bulk') {
    return 'per_kg'
  }

  if (saleType === 'unit') {
    return 'per_unit'
  }

  throw new RangeError('saleType must be bulk or unit')
}
