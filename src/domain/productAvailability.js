import { getStockUnitForProduct } from './inventory.js'

export function isProductPubliclyVisible(product) {
  return Boolean(product) && product.status === 'active'
}

export function isProductInStock(product, inventoryRecord) {
  if (!product || !inventoryRecord || inventoryRecord.productId !== product.id) {
    return false
  }

  try {
    if (inventoryRecord.stockUnit !== getStockUnitForProduct(product)) {
      return false
    }
  } catch {
    return false
  }

  if (inventoryRecord.trackingMode === 'untracked') {
    return true
  }

  return (
    inventoryRecord.trackingMode === 'tracked' &&
    Number.isSafeInteger(inventoryRecord.availableQuantity) &&
    inventoryRecord.availableQuantity > 0
  )
}

export function isProductPurchasable(product, inventoryRecord) {
  return (
    isProductPubliclyVisible(product) &&
    product.isAvailable === true &&
    isProductInStock(product, inventoryRecord)
  )
}
