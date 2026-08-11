import { createContext, useContext, useEffect, useReducer } from 'react'
import { BULK_SALE_CONFIG, PRODUCTS } from '../data/products'
import { readStoredCartItems, saveCartItems } from '../storage/cartStorage'

const CartContext = createContext(null)

function cartReducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEM': {
      const { productId, weightGrams, unitPrice } = action.payload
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
          unitPrice,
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

    default:
      return state
  }
}

export function CartProvider({ children }) {
  const [cartItems, dispatch] = useReducer(cartReducer, undefined, readStoredCartItems)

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

    const product = PRODUCTS.find((candidate) => candidate.id === productId)

    if (!product) {
      return false
    }

    const unitPrice = product.pricePerKg * (weightGrams / 1000)

    dispatch({
      type: 'ADD_ITEM',
      payload: {
        productId,
        weightGrams,
        unitPrice,
      },
    })

    return true
  }

  const increaseQuantity = (itemKey) => {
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

  const cartTotal = cartItems.reduce((sum, item) => {
    return sum + item.quantity * item.unitPrice
  }, 0)

  const value = {
    cartItems,
    addItem,
    increaseQuantity,
    decreaseQuantity,
    removeItem,
    cartTotalQuantity,
    cartTotal,
  }

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)

  if (!context) {
    throw new Error('useCart must be used inside a CartProvider')
  }

  return context
}

export default CartContext
