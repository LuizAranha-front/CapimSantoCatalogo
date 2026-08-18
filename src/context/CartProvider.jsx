import { useEffect, useReducer } from 'react'
import {
  addCartItem,
  createCartItemFromSelection,
} from '../domain/cartSelection'
import { isProductPurchasable } from '../domain/productAvailability'
import {
  readStoredCartItems,
  reconcileCartItems,
  saveCartItems,
} from '../storage/cartStorage'
import { useCatalog } from './CatalogContext'
import { useInventory } from './InventoryContext'
import { CartContext } from './CartContext'

function cartReducer(state, action) {
  switch (action.type) {
    case 'ADD_ITEM': {
      return addCartItem(state, action.payload.item)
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
  const { getInventoryRecord } = useInventory()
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

  const addItem = (productId, selection) => {
    const product = getProductById(productId)

    if (!isProductPurchasable(product, getInventoryRecord(productId))) {
      return false
    }

    let item

    try {
      item = createCartItemFromSelection(product, selection)
    } catch {
      return false
    }

    dispatch({
      type: 'ADD_ITEM',
      payload: { item },
    })

    return true
  }

  const increaseQuantity = (itemKey) => {
    const item = cartItems.find((candidate) => candidate.itemKey === itemKey)

    if (!item) {
      return
    }

    const product = getProductById(item.productId)

    if (!isProductPurchasable(product, getInventoryRecord(item.productId))) {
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
