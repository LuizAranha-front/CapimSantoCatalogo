import {
  createCartItemFromSelection,
  isValidBulkWeight,
} from '../domain/cartSelection.js'

export const CART_STORAGE_KEY = 'capimSantoCart'

function normalizeStoredItem(entry, products) {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const { productId, quantity } = entry

  if (!Number.isInteger(quantity) || quantity < 1) {
    return null
  }

  const product = products.find((candidate) => candidate.id === productId)

  if (!product) {
    return null
  }

  const persistedSaleType = entry.saleType
  const isLegacyBulk = persistedSaleType === undefined && isValidBulkWeight(entry.weightGrams)
  const saleType = isLegacyBulk ? 'bulk' : persistedSaleType

  if (saleType !== product.saleType) {
    return null
  }

  try {
    if (saleType === 'bulk') {
      const item = createCartItemFromSelection(product, {
        weightGrams: entry.weightGrams,
      })

      return {
        ...item,
        quantity,
      }
    }

    if (saleType === 'unit' && !Object.hasOwn(entry, 'weightGrams')) {
      return createCartItemFromSelection(product, { quantity })
    }
  } catch {
    return null
  }

  return null
}

export function reconcileCartItems(cartItems, products) {
  const reconciledItems = cartItems
    .map((item) => normalizeStoredItem(item, products))
    .filter(Boolean)

  const hasChanged =
    reconciledItems.length !== cartItems.length ||
    reconciledItems.some((item, index) => {
      const currentItem = cartItems[index]

      return (
        item.itemKey !== currentItem.itemKey ||
        item.productId !== currentItem.productId ||
        item.saleType !== currentItem.saleType ||
        item.weightGrams !== currentItem.weightGrams ||
        Object.hasOwn(item, 'weightGrams') !==
          Object.hasOwn(currentItem, 'weightGrams') ||
        item.quantity !== currentItem.quantity ||
        item.unitPriceCents !== currentItem.unitPriceCents
      )
    })

  return hasChanged ? reconciledItems : cartItems
}

export function readStoredCartItems(products) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return []
  }

  try {
    const storedValue = window.localStorage.getItem(CART_STORAGE_KEY)

    if (!storedValue) {
      return []
    }

    const parsedValue = JSON.parse(storedValue)

    if (!Array.isArray(parsedValue)) {
      return []
    }

    const hydratedItems = parsedValue
      .map((entry) => normalizeStoredItem(entry, products))
      .filter(Boolean)

    return hydratedItems
  } catch {
    return []
  }
}

export function saveCartItems(cartItems) {
  if (typeof window === 'undefined' || !window.localStorage) {
    return
  }

  const persistedCart = cartItems.map((item) => {
    if (item.saleType === 'bulk') {
      return {
        productId: item.productId,
        saleType: 'bulk',
        weightGrams: item.weightGrams,
        quantity: item.quantity,
      }
    }

    return {
      productId: item.productId,
      saleType: 'unit',
      quantity: item.quantity,
    }
  })

  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(persistedCart))
  } catch {
    return
  }
}
