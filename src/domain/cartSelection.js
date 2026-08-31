import { BULK_SALE_CONFIG } from './bulkSaleConfig.js'
import { getSelectionPriceCents } from './pricing.js'

export function isValidBulkWeight(weightGrams) {
  return (
    Number.isSafeInteger(weightGrams) &&
    weightGrams >= BULK_SALE_CONFIG.minWeightGrams &&
    weightGrams % BULK_SALE_CONFIG.stepGrams === 0
  )
}

export function createCartItemKey(productId, saleType, weightGrams) {
  if (!Number.isSafeInteger(productId)) {
    throw new RangeError('productId must be a safe integer')
  }

  if (saleType === 'bulk') {
    if (!isValidBulkWeight(weightGrams)) {
      throw new RangeError('weightGrams must follow the bulk sale configuration')
    }

    return `bulk:${productId}:${weightGrams}`
  }

  if (saleType === 'unit') {
    return `unit:${productId}`
  }

  throw new RangeError('saleType must be bulk or unit')
}

export function createCartItemFromSelection(product, selection) {
  if (!product || typeof product !== 'object') {
    throw new TypeError('product must be an object')
  }

  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
    throw new TypeError('selection must be an object')
  }

  const hasWeight = Object.hasOwn(selection, 'weightGrams')
  const hasQuantity = Object.hasOwn(selection, 'quantity')

  if (product.saleType === 'bulk') {
    if (!hasWeight || hasQuantity || !isValidBulkWeight(selection.weightGrams)) {
      throw new RangeError('bulk selection must contain only a valid weightGrams')
    }

    return {
      itemKey: createCartItemKey(product.id, 'bulk', selection.weightGrams),
      productId: product.id,
      productSlug: product.slug,
      saleType: 'bulk',
      weightGrams: selection.weightGrams,
      // quantity is the number of equal-weight packages in this cart line.
      quantity: 1,
      unitPriceCents: getSelectionPriceCents(product, selection),
    }
  }

  if (product.saleType === 'unit') {
    if (
      hasWeight ||
      !hasQuantity ||
      !Number.isSafeInteger(selection.quantity) ||
      selection.quantity < 1
    ) {
      throw new RangeError('unit selection must contain only a positive integer quantity')
    }

    return {
      itemKey: createCartItemKey(product.id, 'unit'),
      productId: product.id,
      productSlug: product.slug,
      saleType: 'unit',
      // quantity is the number of commercial units in this cart line.
      quantity: selection.quantity,
      unitPriceCents: getSelectionPriceCents(product, selection),
    }
  }

  throw new RangeError('product.saleType must be bulk or unit')
}

export function addCartItem(cartItems, cartItem) {
  const existingItem = cartItems.find((item) => item.itemKey === cartItem.itemKey)

  if (!existingItem) {
    return [...cartItems, cartItem]
  }

  return cartItems.map((item) => {
    if (item.itemKey !== cartItem.itemKey) {
      return item
    }

    return {
      ...item,
      quantity: item.quantity + cartItem.quantity,
    }
  })
}
