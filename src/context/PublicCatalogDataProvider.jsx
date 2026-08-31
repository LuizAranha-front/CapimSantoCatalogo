import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadPublicCatalogSnapshot } from '../services/publicCatalogSnapshot.js'
import { CatalogContext } from './CatalogContext.jsx'
import { InventoryContext } from './InventoryContext.jsx'

const INITIAL_STATE = Object.freeze({
  categories: [],
  products: [],
  inventory: [],
  error: null,
  isLoading: true,
  isReady: false,
})

export function PublicCatalogDataProvider({ children, repositoryLoader }) {
  const [state, setState] = useState(INITIAL_STATE)
  const mountedRef = useRef(false)
  const requestIdRef = useRef(0)
  const inFlightRef = useRef(null)

  const reload = useCallback(() => {
    if (inFlightRef.current) return inFlightRef.current

    const requestId = ++requestIdRef.current
    setState((current) => ({ ...current, error: null, isLoading: true }))

    const request = Promise.resolve()
      .then(() => repositoryLoader())
      .then((repository) => loadPublicCatalogSnapshot(repository))
      .then((snapshot) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) return false
        setState({
          ...snapshot,
          error: null,
          isLoading: false,
          isReady: true,
        })
        return true
      })
      .catch((error) => {
        if (!mountedRef.current || requestId !== requestIdRef.current) return false
        setState((current) => ({ ...current, error, isLoading: false }))
        return false
      })
      .finally(() => {
        if (inFlightRef.current === request) inFlightRef.current = null
      })

    inFlightRef.current = request
    return request
  }, [repositoryLoader])

  useEffect(() => {
    mountedRef.current = true
    reload()
    return () => {
      mountedRef.current = false
    }
  }, [reload])

  const getProductById = useCallback(
    (productId) => state.products.find((product) => product.id === productId),
    [state.products],
  )
  const getProductBySlug = useCallback(
    (slug) => state.products.find((product) => product.slug === slug),
    [state.products],
  )
  const getCategoryById = useCallback(
    (categoryId) => state.categories.find((category) => category.id === categoryId),
    [state.categories],
  )
  const getCategoryNameById = useCallback(
    (categoryId) => getCategoryById(categoryId)?.name ?? '',
    [getCategoryById],
  )
  const getInventoryRecord = useCallback(
    (productId) => state.inventory.find((record) => record.productId === productId),
    [state.inventory],
  )

  const catalogValue = useMemo(() => ({
    products: state.products,
    categories: state.categories,
    error: state.error,
    isLoading: state.isLoading,
    isReady: state.isReady,
    canMutateCatalog: false,
    isMutating: false,
    mutationOperation: null,
    mutationError: null,
    reloadCatalog: reload,
    getProductById,
    getProductBySlug,
    getCategoryById,
    getCategoryNameById,
  }), [getCategoryById, getCategoryNameById, getProductById, getProductBySlug, reload, state])

  const inventoryValue = useMemo(() => ({
    inventoryRecords: state.inventory,
    error: state.error,
    isLoading: state.isLoading,
    isReady: state.isReady,
    canMutateInventory: false,
    isMutating: false,
    mutationOperation: null,
    mutationError: null,
    reloadInventory: reload,
    getInventoryRecord,
  }), [getInventoryRecord, reload, state])

  return (
    <CatalogContext.Provider value={catalogValue}>
      <InventoryContext.Provider value={inventoryValue}>
        {children}
      </InventoryContext.Provider>
    </CatalogContext.Provider>
  )
}
