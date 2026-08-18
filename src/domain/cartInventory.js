import { isProductPurchasable } from './productAvailability.js'

const MAX_SAFE_INTEGER_BIGINT = BigInt(Number.MAX_SAFE_INTEGER)

function toSafeNumber(value, message) {
  if (value > MAX_SAFE_INTEGER_BIGINT) {
    throw new RangeError(message)
  }

  return Number(value)
}

function getCartItemDemand(item) {
  if (!item || typeof item !== 'object') {
    throw new TypeError('cart item must be an object')
  }

  if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) {
    throw new RangeError('cart item quantity must be a positive safe integer')
  }

  if (item.saleType === 'unit') {
    if (Object.hasOwn(item, 'weightGrams')) {
      throw new RangeError('unit cart item must omit weightGrams')
    }

    return item.quantity
  }

  if (item.saleType === 'bulk') {
    if (!Number.isSafeInteger(item.weightGrams) || item.weightGrams < 1) {
      throw new RangeError('bulk cart item requires a positive safe integer weight')
    }

    return toSafeNumber(
      BigInt(item.weightGrams) * BigInt(item.quantity),
      'bulk cart demand exceeds Number.MAX_SAFE_INTEGER',
    )
  }

  throw new RangeError('cart item saleType must be bulk or unit')
}

export function getSelectionDemand(product, selection) {
  if (!product || !selection || typeof selection !== 'object') {
    throw new TypeError('product and selection are required')
  }

  if (product.saleType === 'unit') {
    if (
      Object.hasOwn(selection, 'weightGrams') ||
      !Number.isSafeInteger(selection.quantity) ||
      selection.quantity < 1
    ) {
      throw new RangeError('unit selection requires a positive safe integer quantity')
    }

    return selection.quantity
  }

  if (product.saleType === 'bulk') {
    if (
      Object.hasOwn(selection, 'quantity') ||
      !Number.isSafeInteger(selection.weightGrams) ||
      selection.weightGrams < 1
    ) {
      throw new RangeError('bulk selection requires a positive safe integer weight')
    }

    return selection.weightGrams
  }

  throw new RangeError('product saleType must be bulk or unit')
}

export function getCartDemandForProduct(cartItems, productId) {
  if (!Array.isArray(cartItems)) {
    throw new TypeError('cartItems must be an array')
  }

  let saleType
  let totalDemand = 0n

  cartItems.forEach((item) => {
    if (item.productId !== productId) {
      return
    }

    if (saleType && item.saleType !== saleType) {
      throw new RangeError('cart items for one product must share saleType')
    }

    saleType = item.saleType
    totalDemand += BigInt(getCartItemDemand(item))

    if (totalDemand > MAX_SAFE_INTEGER_BIGINT) {
      throw new RangeError('cart demand exceeds Number.MAX_SAFE_INTEGER')
    }
  })

  return Number(totalDemand)
}

export function canAddCartSelection({
  cartItems,
  product,
  selection,
  inventoryRecord,
}) {
  if (!isProductPurchasable(product, inventoryRecord)) {
    return { allowed: false, code: 'PRODUCT_NOT_PURCHASABLE' }
  }

  if (inventoryRecord.trackingMode === 'untracked') {
    try {
      const currentDemand = getCartDemandForProduct(cartItems, product.id)
      const additionalDemand = getSelectionDemand(product, selection)
      const finalDemand = toSafeNumber(
        BigInt(currentDemand) + BigInt(additionalDemand),
        'final cart demand exceeds Number.MAX_SAFE_INTEGER',
      )

      return {
        allowed: true,
        limited: false,
        currentDemand,
        additionalDemand,
        finalDemand,
      }
    } catch {
      return { allowed: false, code: 'INVALID_CART_DEMAND' }
    }
  }

  try {
    const currentDemand = getCartDemandForProduct(cartItems, product.id)
    const additionalDemand = getSelectionDemand(product, selection)
    const finalDemand = toSafeNumber(
      BigInt(currentDemand) + BigInt(additionalDemand),
      'final cart demand exceeds Number.MAX_SAFE_INTEGER',
    )

    return {
      allowed: finalDemand <= inventoryRecord.availableQuantity,
      code:
        finalDemand <= inventoryRecord.availableQuantity
          ? undefined
          : 'INSUFFICIENT_INVENTORY',
      limited: true,
      currentDemand,
      additionalDemand,
      finalDemand,
      availableQuantity: inventoryRecord.availableQuantity,
      stockUnit: inventoryRecord.stockUnit,
    }
  } catch {
    return { allowed: false, code: 'INVALID_CART_DEMAND', limited: true }
  }
}

export function getCartInventoryIssues(
  cartItems,
  products,
  inventoryRecords,
) {
  const productsById = new Map(products.map((product) => [product.id, product]))
  const inventoryByProductId = new Map(
    inventoryRecords.map((record) => [record.productId, record]),
  )
  const productIds = new Set(cartItems.map((item) => item.productId))
  const issues = []

  productIds.forEach((productId) => {
    const product = productsById.get(productId)
    const inventoryRecord = inventoryByProductId.get(productId)

    if (!product || !inventoryRecord || inventoryRecord.trackingMode === 'untracked') {
      return
    }

    try {
      const requestedStockQuantity = getCartDemandForProduct(
        cartItems,
        productId,
      )

      if (requestedStockQuantity > inventoryRecord.availableQuantity) {
        issues.push({
          code: 'INSUFFICIENT_INVENTORY',
          productId,
          requestedStockQuantity,
          availableQuantity: inventoryRecord.availableQuantity,
          stockUnit: inventoryRecord.stockUnit,
        })
      }
    } catch {
      issues.push({
        code: 'INVALID_CART_DEMAND',
        productId,
        availableQuantity: inventoryRecord.availableQuantity,
        stockUnit: inventoryRecord.stockUnit,
      })
    }
  })

  return issues
}
