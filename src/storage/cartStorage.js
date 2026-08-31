import {
  createCartItemFromSelection,
  isValidBulkWeight,
} from '../domain/cartSelection.js'

export const CART_STORAGE_KEY = 'capimSantoCart'

export function canReconcileCartCatalog({ isReady, isLoading, error }) {
  return isReady && !isLoading && !error
}

function findUniqueProductBySlug(products, productSlug) {
  if (typeof productSlug !== 'string' || productSlug.length === 0) {
    return null
  }

  const matches = products.filter((product) => product.slug === productSlug)

  return matches.length === 1 ? matches[0] : null
}

function resolveStoredProduct(entry, products) {
  const productById = products.find((candidate) => candidate.id === entry.productId)
  const hasProductSlug = Object.hasOwn(entry, 'productSlug')

  if (!hasProductSlug) {
    return productById ?? null
  }

  if (typeof entry.productSlug !== 'string' || entry.productSlug.length === 0) {
    return null
  }

  if (productById?.slug === entry.productSlug) {
    return productById
  }

  return findUniqueProductBySlug(products, entry.productSlug)
}

function normalizeStoredItem(entry, products) {
  if (!entry || typeof entry !== 'object') {
    return null
  }

  const { productId, quantity } = entry

  if (!Number.isInteger(quantity) || quantity < 1) {
    return null
  }

  if (!Number.isSafeInteger(productId)) {
    return null
  }

  const product = resolveStoredProduct(entry, products)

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

function consolidateCartItems(cartItems) {
  const itemsByKey = new Map()
  const invalidKeys = new Set()

  cartItems.forEach((item) => {
    if (invalidKeys.has(item.itemKey)) return

    const existingItem = itemsByKey.get(item.itemKey)

    if (!existingItem) {
      itemsByKey.set(item.itemKey, item)
      return
    }

    const quantity = existingItem.quantity + item.quantity

    if (!Number.isSafeInteger(quantity)) {
      itemsByKey.delete(item.itemKey)
      invalidKeys.add(item.itemKey)
      return
    }

    itemsByKey.set(item.itemKey, { ...existingItem, quantity })
  })

  return [...itemsByKey.values()]
}

export function reconcileCartItems(cartItems, products) {
  if (!Array.isArray(cartItems) || !Array.isArray(products)) {
    return []
  }

  return consolidateCartItems(
    cartItems.map((item) => normalizeStoredItem(item, products)).filter(Boolean),
  )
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

    return reconcileCartItems(parsedValue, products)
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
        productSlug: item.productSlug,
        saleType: 'bulk',
        weightGrams: item.weightGrams,
        quantity: item.quantity,
      }
    }

    return {
      productId: item.productId,
      productSlug: item.productSlug,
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
