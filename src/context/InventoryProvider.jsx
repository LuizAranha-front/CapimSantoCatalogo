import { useCallback, useEffect, useMemo, useState } from 'react'
import { reconcileInventoryRecords } from '../domain/inventory'
import {
  getInventory,
  saveInventory,
} from '../repositories/localInventoryRepository'
import { useCatalog } from './CatalogContext'
import { InventoryContext } from './InventoryContext'

function initializeInventory(products) {
  try {
    return { inventoryRecords: getInventory(products), error: null }
  } catch (error) {
    return { inventoryRecords: [], error }
  }
}

export function InventoryProvider({ children }) {
  const { products } = useCatalog()
  const [{ inventoryRecords, error }, setInventoryState] = useState(() =>
    initializeInventory(products),
  )
  const reconciliation = useMemo(() => {
    return error
      ? null
      : reconcileInventoryRecords(inventoryRecords, products)
  }, [error, inventoryRecords, products])
  const currentInventoryRecords = reconciliation?.records ?? inventoryRecords

  useEffect(() => {
    if (error || !reconciliation || reconciliation.errors.length > 0) {
      return
    }

    if (!reconciliation.changed) {
      return
    }

    try {
      const persistedRecords = saveInventory(reconciliation.records, products)
      setInventoryState({ inventoryRecords: persistedRecords, error: null })
    } catch (persistenceError) {
      setInventoryState({ inventoryRecords: [], error: persistenceError })
    }
  }, [error, products, reconciliation])

  const getInventoryRecord = useCallback(
    (productId) =>
      currentInventoryRecords.find((record) => record.productId === productId),
    [currentInventoryRecords],
  )

  const value = useMemo(
    () => ({ inventoryRecords: currentInventoryRecords, getInventoryRecord }),
    [currentInventoryRecords, getInventoryRecord],
  )

  if (error || (reconciliation && reconciliation.errors.length > 0)) {
    return (
      <main className="catalog-page">
        <section className="empty-state" role="alert">
          <h1>Não foi possível carregar o estoque</h1>
          <p>Os dados locais foram preservados. Revise o estoque antes de continuar.</p>
        </section>
      </main>
    )
  }

  return (
    <InventoryContext.Provider value={value}>
      {children}
    </InventoryContext.Provider>
  )
}
