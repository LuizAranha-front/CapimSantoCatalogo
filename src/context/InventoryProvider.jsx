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
  const [{ isMutating, mutationOperation, mutationError }, setMutationState] =
    useState({
      isMutating: false,
      mutationOperation: null,
      mutationError: null,
    })
  const requestIdRef = useRef(0)
  const mountedRef = useRef(false)
  const mutationLockRef = useRef(false)
  const readLockRef = useRef(false)
  const canReadInventory =
    isCatalogReady && !isCatalogLoading && !catalogError

  const reloadInventory = useCallback(async () => {
    if (!canReadInventory || mutationLockRef.current) return false

    const requestId = ++requestIdRef.current
    readLockRef.current = true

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
      readLockRef.current = false
      return true
    } catch (loadError) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return

      setInventoryState((currentState) => ({
        ...currentState,
        error: loadError,
        isLoading: false,
      }))
      readLockRef.current = false
      return false
    }
  }, [canReadInventory, products, repository])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      readLockRef.current = false
      requestIdRef.current += 1
    }
  }, [])

  useEffect(() => {
    if (canReadInventory && !isReady) reloadInventory()
  }, [canReadInventory, isReady, reloadInventory])

  const canMutateInventory =
    canReadInventory && isReady && !isLoading && !error && !isMutating

  const beginInventoryMutation = useCallback(
    (operation) => {
      if (
        mutationLockRef.current ||
        readLockRef.current ||
        !canReadInventory ||
        !isReady ||
        isLoading ||
        error
      ) {
        return false
      }

      mutationLockRef.current = true
      setMutationState({
        isMutating: true,
        mutationOperation: operation,
        mutationError: null,
      })
      return true
    },
    [canReadInventory, error, isLoading, isReady],
  )

  const finishInventoryMutation = useCallback((operationError = null) => {
    mutationLockRef.current = false

    if (mountedRef.current) {
      setMutationState({
        isMutating: false,
        mutationOperation: null,
        mutationError: operationError,
      })
    }
  }, [])

  const reconciliation = useMemo(() => {
    return error || !isReady || isLoading || !canReadInventory
      ? null
      : reconcileInventoryRecords(inventoryRecords, products)
  }, [canReadInventory, error, inventoryRecords, isLoading, isReady, products])
  const currentInventoryRecords = inventoryRecords

  useEffect(() => {
    if (
      error ||
      mutationError ||
      isMutating ||
      !reconciliation ||
      reconciliation.errors.length > 0
    ) {
      return
    }

    if (!reconciliation.changed) {
      return
    }

    if (!beginInventoryMutation('reconcile')) return

    const persistReconciliation = async () => {
      try {
        const persistedRecords = await repository.saveInventory(
          reconciliation.records,
          products,
        )
        if (mountedRef.current) {
          setInventoryState((currentState) => ({
            ...currentState,
            inventoryRecords: persistedRecords,
            error: null,
          }))
        }
        finishInventoryMutation()
      } catch (persistenceError) {
        finishInventoryMutation(persistenceError)
      }
    }

    persistReconciliation()
  }, [
    beginInventoryMutation,
    error,
    finishInventoryMutation,
    isMutating,
    mutationError,
    products,
    reconciliation,
    repository,
  ])

  const getInventoryRecord = useCallback(
    (productId) =>
      currentInventoryRecords.find((record) => record.productId === productId),
    [currentInventoryRecords],
  )

  const persistInventorySnapshot = useCallback(async (records, snapshotProducts) => {
    if (!beginInventoryMutation('persist_snapshot')) {
      throw new Error('Inventory is not ready for persistence.')
    }

    try {
      const persistedRecords = await repository.saveInventory(
        records,
        snapshotProducts,
      )
      finishInventoryMutation()
      return persistedRecords
    } catch (persistenceError) {
      finishInventoryMutation(persistenceError)
      throw persistenceError
    }
  }, [beginInventoryMutation, finishInventoryMutation, repository])

  const applyPersistedInventorySnapshot = useCallback((records) => {
    setInventoryState((currentState) => ({
      ...currentState,
      inventoryRecords: records,
      error: null,
    }))
  }, [])

  const setTrackedInventoryForProduct = useCallback(
    async (product, availableQuantity) => {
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

      if (!beginInventoryMutation('set_tracked_inventory')) {
        return { ok: false, type: 'busy', message: 'Estoque ocupado.' }
      }

      try {
        const persistedRecords = await repository.saveInventory(
          nextRecords,
          productsForValidation,
        )
        if (mountedRef.current) {
          setInventoryState((currentState) => ({
            ...currentState,
            inventoryRecords: persistedRecords,
            error: null,
          }))
        }
        finishInventoryMutation()
        return { ok: true, record: trackedRecord }
      } catch (persistenceError) {
        finishInventoryMutation(persistenceError)
        return {
          ok: false,
          type: 'persistence',
          message: 'Não foi possível salvar o estoque. Tente novamente.',
        }
      }
    },
    [beginInventoryMutation, canReadInventory, currentInventoryRecords, error, finishInventoryMutation, isLoading, isReady, products, repository],
  )

  const restoreDefaultInventory = useCallback(async (restoredProducts) => {
    if (!isReady || isLoading || error || !canReadInventory) {
      return { ok: false, type: 'not_ready', message: 'Estoque indisponível.' }
    }

    if (!beginInventoryMutation('restore_default')) {
      return { ok: false, type: 'busy', message: 'Estoque ocupado.' }
    }

    try {
      const restoredRecords = await repository.resetInventory(restoredProducts)
      if (mountedRef.current) {
        setInventoryState((currentState) => ({
          ...currentState,
          inventoryRecords: restoredRecords,
          error: null,
        }))
      }
      finishInventoryMutation()
      return { ok: true, records: restoredRecords }
    } catch (persistenceError) {
      finishInventoryMutation(persistenceError)
      return {
        ok: false,
        type: 'persistence',
        message: 'O catálogo foi restaurado, mas não foi possível restaurar o estoque.',
      }
    }
  }, [beginInventoryMutation, canReadInventory, error, finishInventoryMutation, isLoading, isReady, repository])

  const value = useMemo(
    () => ({
      inventoryRecords: currentInventoryRecords,
      error,
      isLoading,
      isReady,
      canMutateInventory,
      isMutating,
      mutationOperation,
      mutationError,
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
      canMutateInventory,
      isMutating,
      mutationOperation,
      mutationError,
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
