import { useEffect, useReducer } from 'react'
import { BULK_SALE_CONFIG } from '../data/products'
import { isProductPurchasable } from '../domain/productAvailability'
import { calculateBulkPriceCents } from '../domain/pricing'
import {
  readStoredCartItems,
  reconcileCartItems,
  saveCartItems,
} from '../storage/cartStorage'
import { useCatalog } from './CatalogContext'
import { CartContext } from './CartContext'

function cartReducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEM': {
      const { productId, weightGrams, unitPriceCents } = action.payload
      const itemKey = `${productId}:${weightGrams}`

      const existingItem = state.find((item) => item.itemKey === itemKey)

      if (existingItem) {
        return state.map((item) => {
          if (item.itemKey !== itemKey) {
            return item
          }

          return {
            ...item,
            quantity: item.quantity + 1,
          }
        })
      }

      return [
        ...state,
        {
          itemKey,
          productId,
          weightGrams,
          quantity: 1,
          unitPriceCents,
        },
      ]
    }

    case 'INCREASE_QUANTITY': {
      const { itemKey } = action.payload

      return state.map((item) => {
        if (item.itemKey !== itemKey) {
          return item
        }

        return {
          ...item,
          quantity: item.quantity + 1,
        }
      })
    }

    case 'DECREASE_QUANTITY': {
      const { itemKey } = action.payload

      return state
        .map((item) => {
          if (item.itemKey !== itemKey) {
            return item
          }

          if (item.quantity <= 1) {
            return null
          }

          return {
            ...item,
            quantity: item.quantity - 1,
          }
        })
        .filter(Boolean)
    }

    case 'REMOVE_ITEM': {
      const { itemKey } = action.payload

      return state.filter((item) => item.itemKey !== itemKey)
    }

    case 'RECONCILE_CATALOG':
      return reconcileCartItems(state, action.payload.products)

    default:
      return state
  }
}

export function CartProvider({ children }) {
  const { products, getProductById } = useCatalog()
  const [cartItems, dispatch] = useReducer(
    cartReducer,
    products,
    readStoredCartItems,
  )

  useEffect(() => {
    dispatch({
      type: 'RECONCILE_CATALOG',
      payload: { products },
    })
  }, [products])

  useEffect(() => {
    saveCartItems(cartItems)
  }, [cartItems])

  const addItem = (productId, weightGrams) => {
    const hasValidWeight =
      Number.isFinite(weightGrams) &&
      Number.isInteger(weightGrams) &&
      weightGrams >= BULK_SALE_CONFIG.minWeightGrams &&
      weightGrams % BULK_SALE_CONFIG.stepGrams === 0

    if (!hasValidWeight) {
      return false
    }

    const product = getProductById(productId)

    if (!isProductPurchasable(product)) {
      return false
    }

    const unitPriceCents = calculateBulkPriceCents(product.pricePolicy, weightGrams)

    dispatch({
      type: 'ADD_ITEM',
      payload: {
        productId,
        weightGrams,
        unitPriceCents,
      },
    })

    return true
  }

  const increaseQuantity = (itemKey) => {
    const item = cartItems.find((candidate) => candidate.itemKey === itemKey)

    if (!item) {
      return
    }

    const product = getProductById(item.productId)

    if (!isProductPurchasable(product)) {
      return
    }

    dispatch({
      type: 'INCREASE_QUANTITY',
      payload: { itemKey },
    })
  }

  const decreaseQuantity = (itemKey) => {
    dispatch({
      type: 'DECREASE_QUANTITY',
      payload: { itemKey },
    })
  }

  const removeItem = (itemKey) => {
    dispatch({
      type: 'REMOVE_ITEM',
      payload: { itemKey },
    })
  }

  const cartTotalQuantity = cartItems.reduce(
    (sum, item) => sum + item.quantity,
    0,
  )

  const cartTotalCents = cartItems.reduce((sum, item) => {
    return sum + item.quantity * item.unitPriceCents
  }, 0)

  const value = {
    cartItems,
    addItem,
    increaseQuantity,
    decreaseQuantity,
    removeItem,
    cartTotalQuantity,
    cartTotalCents,
  }

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
