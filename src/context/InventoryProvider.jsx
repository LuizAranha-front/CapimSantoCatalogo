import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getStockUnitForProduct,
  reconcileInventoryRecords,
  validateInventoryRecord,
} from '../domain/inventory'
import { useCatalog } from './CatalogContext'
import { InventoryContext } from './InventoryContext'

export function InventoryProvider({ children, repository }) {
  const {
    products,
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
  } = useCatalog()
  const [{ inventoryRecords, error, isLoading, isReady }, setInventoryState] =
    useState({
      inventoryRecords: [],
      error: null,
      isLoading: false,
      isReady: false,
    })
  const requestIdRef = useRef(0)
  const mountedRef = useRef(false)
  const canReadInventory =
    isCatalogReady && !isCatalogLoading && !catalogError

  const reloadInventory = useCallback(async () => {
    if (!canReadInventory) return

    const requestId = ++requestIdRef.current

    setInventoryState((currentState) => ({
      ...currentState,
      error: null,
      isLoading: true,
    }))

    try {
      const loadedRecords = await repository.getInventory(products)

      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setInventoryState({
        inventoryRecords: loadedRecords,
        error: null,
        isLoading: false,
        isReady: true,
      })
    } catch (loadError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setInventoryState((currentState) => ({
        ...currentState,
        error: loadError,
        isLoading: false,
      }))
    }
  }, [canReadInventory, products, repository])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      requestIdRef.current += 1
    }
  }, [])

  useEffect(() => {
    if (canReadInventory && !isReady) reloadInventory()
  }, [canReadInventory, isReady, reloadInventory])

  const reconciliation = useMemo(() => {
    return error || !isReady || isLoading || !canReadInventory
      ? null
      : reconcileInventoryRecords(inventoryRecords, products)
  }, [canReadInventory, error, inventoryRecords, isLoading, isReady, products])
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
      setInventoryState((currentState) => ({
        ...currentState,
        inventoryRecords: persistedRecords,
        error: null,
      }))
    } catch (persistenceError) {
      setInventoryState((currentState) => ({
        ...currentState,
        error: persistenceError,
      }))
    }
  }, [error, products, reconciliation, repository])

  const getInventoryRecord = useCallback(
    (productId) =>
      currentInventoryRecords.find((record) => record.productId === productId),
    [currentInventoryRecords],
  )

  const persistInventorySnapshot = useCallback((records, snapshotProducts) => {
    if (!isReady || isLoading || error) {
      throw new Error('Inventory is not ready for persistence.')
    }

    return repository.saveInventory(records, snapshotProducts)
  }, [error, isLoading, isReady, repository])

  const applyPersistedInventorySnapshot = useCallback((records) => {
    setInventoryState((currentState) => ({
      ...currentState,
      inventoryRecords: records,
      error: null,
    }))
  }, [])

  const setTrackedInventoryForProduct = useCallback(
    (product, availableQuantity) => {
      if (!isReady || isLoading || error || !canReadInventory) {
        return { ok: false, type: 'not_ready', message: 'Estoque indisponível.' }
      }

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
        setInventoryState((currentState) => ({
          ...currentState,
          inventoryRecords: persistedRecords,
          error: null,
        }))
        return { ok: true, record: trackedRecord }
      } catch {
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o estoque. Tente novamente.',
        }
      }
    },
    [canReadInventory, currentInventoryRecords, error, isLoading, isReady, products, repository],
  )

  const restoreDefaultInventory = useCallback((restoredProducts) => {
    if (!isReady || isLoading || error || !canReadInventory) {
      return { ok: false, type: 'not_ready', message: 'Estoque indisponível.' }
    }

    try {
      const restoredRecords = repository.resetInventory(restoredProducts)
      setInventoryState((currentState) => ({
        ...currentState,
        inventoryRecords: restoredRecords,
        error: null,
      }))
      return { ok: true, records: restoredRecords }
    } catch {
      return {
        ok: false,
        type: 'persistence',
        message: 'O catálogo foi restaurado, mas não foi possível restaurar o estoque.',
      }
    }
  }, [canReadInventory, error, isLoading, isReady, repository])

  const value = useMemo(
    () => ({
      inventoryRecords: currentInventoryRecords,
      error,
      isLoading,
      isReady,
      reloadInventory,
      getInventoryRecord,
      persistInventorySnapshot,
      applyPersistedInventorySnapshot,
      setTrackedInventoryForProduct,
      restoreDefaultInventory,
    }),
    [
      currentInventoryRecords,
      error,
      isLoading,
      isReady,
      reloadInventory,
      getInventoryRecord,
      persistInventorySnapshot,
      applyPersistedInventorySnapshot,
      setTrackedInventoryForProduct,
      restoreDefaultInventory,
    ],
  )

  return (
    <InventoryContext.Provider value={value}>
      {children}
    </InventoryContext.Provider>
  )
}
