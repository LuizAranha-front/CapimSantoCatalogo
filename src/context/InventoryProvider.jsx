import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  getStockUnitForProduct,
  reconcileInventoryRecords,
  validateInventoryRecord,
} from '../domain/inventory'
import { useCatalog } from './CatalogContext'
import { InventoryContext } from './InventoryContext'

function initializeInventory(products, repository) {
  try {
    return { inventoryRecords: repository.getInventory(products), error: null }
  } catch (error) {
    return { inventoryRecords: [], error }
  }
}

export function InventoryProvider({ children, repository }) {
  const { products } = useCatalog()
  const [{ inventoryRecords, error }, setInventoryState] = useState(() =>
    initializeInventory(products, repository),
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
      const persistedRecords = repository.saveInventory(
        reconciliation.records,
        products,
      )
      setInventoryState({ inventoryRecords: persistedRecords, error: null })
    } catch (persistenceError) {
      setInventoryState({ inventoryRecords: [], error: persistenceError })
    }
  }, [error, products, reconciliation, repository])

  const getInventoryRecord = useCallback(
    (productId) =>
      currentInventoryRecords.find((record) => record.productId === productId),
    [currentInventoryRecords],
  )

  const persistInventorySnapshot = useCallback((records, snapshotProducts) => {
    return repository.saveInventory(records, snapshotProducts)
  }, [repository])

  const applyPersistedInventorySnapshot = useCallback((records) => {
    setInventoryState({ inventoryRecords: records, error: null })
  }, [])

  const setTrackedInventoryForProduct = useCallback(
    (product, availableQuantity) => {
      let stockUnit

      try {
        stockUnit = getStockUnitForProduct(product)
      } catch {
        return {
          ok: false,
          type: 'validation',
          message: 'Não foi possível determinar a unidade de estoque do produto.',
        }
      }

      const trackedRecord = {
        productId: product?.id,
        trackingMode: 'tracked',
        stockUnit,
        availableQuantity,
      }
      const validationErrors = validateInventoryRecord(trackedRecord, product)

      if (validationErrors.length > 0) {
        return {
          ok: false,
          type: 'validation',
          errors: validationErrors,
          message: 'Informe uma quantidade de estoque válida.',
        }
      }

      const hasProduct = products.some((candidate) => candidate.id === product.id)
      const productsForValidation = hasProduct ? products : [...products, product]
      const nextRecords = currentInventoryRecords.some(
        (record) => record.productId === product.id,
      )
        ? currentInventoryRecords.map((record) =>
            record.productId === product.id ? trackedRecord : record,
          )
        : [...currentInventoryRecords, trackedRecord]

      try {
        const persistedRecords = repository.saveInventory(
          nextRecords,
          productsForValidation,
        )
        setInventoryState({ inventoryRecords: persistedRecords, error: null })
        return { ok: true, record: trackedRecord }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o estoque. Tente novamente.',
        }
      }
    },
    [currentInventoryRecords, products, repository],
  )

  const restoreDefaultInventory = useCallback((restoredProducts) => {
    try {
      const restoredRecords = repository.resetInventory(restoredProducts)
      setInventoryState({ inventoryRecords: restoredRecords, error: null })
      return { ok: true, records: restoredRecords }
    } catch {
      return {
        ok: false,
        type: 'persistence',
        message: 'O catálogo foi restaurado, mas não foi possível restaurar o estoque.',
      }
    }
  }, [repository])

  const value = useMemo(
    () => ({
      inventoryRecords: currentInventoryRecords,
      getInventoryRecord,
      persistInventorySnapshot,
      applyPersistedInventorySnapshot,
      setTrackedInventoryForProduct,
      restoreDefaultInventory,
    }),
    [
      currentInventoryRecords,
      getInventoryRecord,
      persistInventorySnapshot,
      applyPersistedInventorySnapshot,
      setTrackedInventoryForProduct,
      restoreDefaultInventory,
    ],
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
