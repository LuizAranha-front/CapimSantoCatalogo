import { BULK_SALE_CONFIG } from '../data/products.js'
import { calculateBulkPriceCents } from '../domain/pricing.js'

export const CART_STORAGE_KEY = 'capimSantoCart'

function isValidWeight(weightGrams) {
  return (
    Number.isFinite(weightGrams) &&
    Number.isInteger(weightGrams) &&
    weightGrams >= BULK_SALE_CONFIG.minWeightGrams &&
    weightGrams % BULK_SALE_CONFIG.stepGrams === 0
  )
}

function normalizeStoredItem(entry, products) {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const { productId, weightGrams, quantity } = entry

  if (!isValidWeight(weightGrams)) {
    return null
  }

  if (!Number.isInteger(quantity) || quantity < 1) {
    return null
  }

  const product = products.find((candidate) => candidate.id === productId)

  if (!product) {
    return null
  }

  const unitPriceCents = calculateBulkPriceCents(product.pricePolicy, weightGrams)

  return {
    itemKey: `${productId}:${weightGrams}`,
    productId,
    weightGrams,
    quantity,
    unitPriceCents,
  }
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
        item.weightGrams !== currentItem.weightGrams ||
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

  const persistedCart = cartItems.map(({ productId, weightGrams, quantity }) => ({
    productId,
    weightGrams,
    quantity,
  }))

  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(persistedCart))
  } catch {
    return
  }
}
