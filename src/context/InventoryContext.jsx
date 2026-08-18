import { createContext, useContext } from 'react'

export const InventoryContext = createContext(null)

export function useInventory() {
  const context = useContext(InventoryContext)

  if (!context) {
    throw new Error('useInventory must be used inside an InventoryProvider')
  }

  return context
}
