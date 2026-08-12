export function isProductPubliclyVisible(product) {
  return Boolean(product) && product.status === 'active'
}

export function isProductPurchasable(product) {
  return isProductPubliclyVisible(product) && product.isAvailable === true
}
