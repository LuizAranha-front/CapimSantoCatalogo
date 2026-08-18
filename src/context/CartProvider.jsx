import { useEffect, useReducer, useState } from 'react'
import { canAddCartSelection } from '../domain/cartInventory'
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
  const [cartActionError, setCartActionError] = useState('')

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
    const inventoryRecord = getInventoryRecord(productId)

    if (!isProductPurchasable(product, inventoryRecord)) {
      setCartActionError('Este produto não está disponível para compra.')
      return false
    }

    let item

    try {
      item = createCartItemFromSelection(product, selection)
    } catch {
      setCartActionError('Não foi possível adicionar a seleção informada.')
      return false
    }

    const inventoryValidation = canAddCartSelection({
      cartItems,
      product,
      selection,
      inventoryRecord,
    })

    if (!inventoryValidation.allowed) {
      setCartActionError(
        'Quantidade solicitada maior que o estoque disponível.',
      )
      return false
    }

    dispatch({
      type: 'ADD_ITEM',
      payload: { item },
    })
    setCartActionError('')

    return true
  }

  const increaseQuantity = (itemKey) => {
    const item = cartItems.find((candidate) => candidate.itemKey === itemKey)

    if (!item) {
      return false
    }

    const product = getProductById(item.productId)

    const inventoryRecord = getInventoryRecord(item.productId)

    if (!isProductPurchasable(product, inventoryRecord)) {
      setCartActionError('Este produto não está disponível para compra.')
      return false
    }

    const selection =
      item.saleType === 'bulk'
        ? { weightGrams: item.weightGrams }
        : { quantity: 1 }
    const inventoryValidation = canAddCartSelection({
      cartItems,
      product,
      selection,
      inventoryRecord,
    })

    if (!inventoryValidation.allowed) {
      setCartActionError(
        'Quantidade solicitada maior que o estoque disponível.',
      )
      return false
    }

    dispatch({
      type: 'INCREASE_QUANTITY',
      payload: { itemKey },
    })
    setCartActionError('')
    return true
  }

  const decreaseQuantity = (itemKey) => {
    dispatch({
      type: 'DECREASE_QUANTITY',
      payload: { itemKey },
    })
    setCartActionError('')
  }

  const removeItem = (itemKey) => {
    dispatch({
      type: 'REMOVE_ITEM',
      payload: { itemKey },
    })
    setCartActionError('')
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
    cartActionError,
    clearCartActionError: () => setCartActionError(''),
  }

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}
