const INITIAL_STATE = Object.freeze({
  categories: [],
  productEntries: [],
  isLoading: true,
  error: null,
  isCategoryFormOpen: false,
  categoryName: '',
  isCreatingCategory: false,
  categoryMutationError: null,
  categorySuccess: null,
  lifecycleProductId: null,
  lifecycleError: null,
  lifecycleSuccess: null,
  lifecycleStaleProductIds: [],
  lifecycleConfirmationPending: false,
  inventoryProductId: null,
  inventoryQuantity: '',
  isUpdatingInventory: false,
  inventoryError: null,
  inventorySuccess: null,
  inventoryStaleProductId: null,
  inventoryConfirmationPending: false,
})

import {
  canChangeProductLifecycle,
  PRODUCT_LIFECYCLE_TARGET_STATUS,
  PRODUCT_LIFECYCLE_SUCCESS,
} from '../domain/adminProductLifecycle.js'
import { parseInventoryQuantity } from '../domain/adminInventoryInput.js'

async function loadDefaultRepository() {
  const { createSupabaseAdminCatalogRepository } = await import(
    '../repositories/supabaseAdminCatalogRepository.js'
  )
  return createSupabaseAdminCatalogRepository()
}

async function malformedCategoryReferenceError() {
  const { AdminCatalogRepositoryError } = await import(
    '../repositories/supabaseAdminCatalogRepository.js'
  )
  return new AdminCatalogRepositoryError(
    'MALFORMED_RESPONSE',
    'O catálogo administrativo retornou dados inválidos.',
    { path: 'products[].product.categoryId' },
  )
}

async function validateCategoryReferences(categories, productEntries) {
  const categoryIds = new Set(categories.map((category) => category.id))
  if (productEntries.some(({ product }) => !categoryIds.has(product.categoryId))) {
    throw await malformedCategoryReferenceError()
  }
}

function invalidCategoryName(message) {
  return { code: 'INVALID_CATEGORY_NAME', message }
}

export function createAdminCatalogListController(options = {}) {
  const loadRepository = options.loadRepository ?? loadDefaultRepository
  let repositoryPromise
  let state = INITIAL_STATE
  let requestId = 0
  let disposed = false
  let createInProgress = false
  let pendingCategoryConfirmation = false
  let lifecycleInProgress = false
  let pendingLifecycleConfirmation = null
  let inventoryInProgress = false
  let pendingInventoryConfirmation = null
  const listeners = new Set()

  const publish = (nextState) => {
    if (disposed) return
    state = Object.freeze(nextState)
    listeners.forEach((listener) => listener(state))
  }
  const getRepository = () => {
    repositoryPromise ??= Promise.resolve().then(loadRepository)
    return repositoryPromise
  }
  const reload = async ({
    inventoryRefreshProductId = null,
    clearLifecycleStale = true,
  } = {}) => {
    if (disposed) return false
    const currentRequestId = ++requestId
    publish({ ...state, categories: [], productEntries: [], isLoading: true, error: null })

    try {
      const repository = await getRepository()
      const [categories, productEntries] = await Promise.all([
        repository.listCategories(), repository.listProducts(),
      ])
      if (disposed || currentRequestId !== requestId) return false
      await validateCategoryReferences(categories, productEntries)
      let lifecycleSuccess = state.lifecycleSuccess
      if (pendingLifecycleConfirmation) {
        const { result, action, inventoryVersion } = pendingLifecycleConfirmation
        const confirmedEntry = productEntries.find(
          ({ product }) => String(product.id) === String(result.product.id),
        )
        if (!confirmedEntry ||
            confirmedEntry.product.status !== result.product.status ||
            confirmedEntry.product.status !== PRODUCT_LIFECYCLE_TARGET_STATUS[action] ||
            confirmedEntry.product.version !== result.product.version ||
            confirmedEntry.inventory.version !== result.inventory.version ||
            confirmedEntry.inventory.version !== inventoryVersion) {
          throw Object.assign(new Error('safe'), { code: 'MALFORMED_RESPONSE' })
        }
        lifecycleSuccess = PRODUCT_LIFECYCLE_SUCCESS[action]
        pendingLifecycleConfirmation = null
      }
      let inventorySuccess = state.inventorySuccess
      let inventoryQuantity = state.inventoryQuantity
      if (pendingInventoryConfirmation) {
        const {
          result,
          productId,
          productVersion,
          previousInventoryVersion,
          trackingMode,
          availableQuantity,
        } = pendingInventoryConfirmation
        const confirmedEntry = productEntries.find(
          ({ product }) => String(product.id) === String(productId),
        )
        const confirmedInventory = confirmedEntry?.inventory
        const quantityMatches = trackingMode === 'tracked'
          ? confirmedInventory?.availableQuantity === availableQuantity &&
            result.availableQuantity === availableQuantity
          : confirmedInventory &&
            !Object.hasOwn(confirmedInventory, 'availableQuantity') &&
            !Object.hasOwn(result, 'availableQuantity')
        if (!confirmedEntry ||
            confirmedEntry.product.version !== productVersion ||
            confirmedInventory.productId !== result.productId ||
            confirmedInventory.trackingMode !== trackingMode ||
            confirmedInventory.trackingMode !== result.trackingMode ||
            confirmedInventory.version !== previousInventoryVersion + 1 ||
            confirmedInventory.version !== result.version ||
            confirmedInventory.stockUnit !== result.stockUnit ||
            !quantityMatches) {
          throw Object.assign(new Error('safe'), { code: 'MALFORMED_RESPONSE' })
        }
        inventorySuccess = 'Estoque atualizado com sucesso.'
        inventoryQuantity = trackingMode === 'tracked' ? String(availableQuantity) : ''
        pendingInventoryConfirmation = null
      }
      const refreshedInventoryEntry = inventoryRefreshProductId === null
        ? null
        : productEntries.find(
          ({ product }) => String(product.id) === String(inventoryRefreshProductId),
        )
      if (inventoryRefreshProductId !== null && !refreshedInventoryEntry) {
        throw Object.assign(new Error('safe'), { code: 'MALFORMED_RESPONSE' })
      }
      if (refreshedInventoryEntry) {
        inventoryQuantity = refreshedInventoryEntry.inventory.trackingMode === 'tracked'
          ? String(refreshedInventoryEntry.inventory.availableQuantity)
          : ''
      }
      const confirmsCreatedCategory = pendingCategoryConfirmation
      if (confirmsCreatedCategory) pendingCategoryConfirmation = false
      publish({
        ...state,
        categories,
        productEntries,
        isLoading: false,
        error: null,
        isCategoryFormOpen: confirmsCreatedCategory ? false : state.isCategoryFormOpen,
        categoryName: confirmsCreatedCategory ? '' : state.categoryName,
        isCreatingCategory: confirmsCreatedCategory ? false : state.isCreatingCategory,
        categoryMutationError: null,
        categorySuccess: confirmsCreatedCategory
          ? 'Categoria criada com sucesso.'
          : state.categorySuccess,
        lifecycleProductId: null,
        lifecycleError: null,
        lifecycleSuccess,
        lifecycleStaleProductIds: clearLifecycleStale ? [] : state.lifecycleStaleProductIds,
        lifecycleConfirmationPending: false,
        inventoryQuantity,
        isUpdatingInventory: false,
        inventoryError: refreshedInventoryEntry
          ? null
          : state.inventoryStaleProductId ? state.inventoryError : null,
        inventorySuccess,
        inventoryStaleProductId: refreshedInventoryEntry &&
          String(state.inventoryStaleProductId) === String(inventoryRefreshProductId)
          ? null
          : state.inventoryStaleProductId,
        inventoryConfirmationPending: false,
      })
      return true
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state,
        categories: [],
        productEntries: [],
        isLoading: false,
        error,
      })
      return false
    }
  }

  const createCategory = async () => {
    if (
      disposed ||
      createInProgress ||
      pendingCategoryConfirmation ||
      state.categoryMutationError?.code === 'ACTIVE_ADMIN_REQUIRED'
    ) return false
    const trimmedName = state.categoryName.trim()
    if (trimmedName.length === 0) {
      publish({
        ...state,
        categoryMutationError: invalidCategoryName('Informe o nome da categoria.'),
        categorySuccess: null,
      })
      return false
    }
    if (trimmedName.length > 160) {
      publish({
        ...state,
        categoryMutationError: invalidCategoryName(
          'O nome da categoria deve ter no máximo 160 caracteres.',
        ),
        categorySuccess: null,
      })
      return false
    }

    createInProgress = true
    publish({
      ...state,
      isCreatingCategory: true,
      categoryMutationError: null,
      categorySuccess: null,
    })
    try {
      const repository = await getRepository()
      await repository.createCategory(state.categoryName)
      pendingCategoryConfirmation = true
      const refreshed = await reload({ clearLifecycleStale: false })
      createInProgress = false
      if (!refreshed && !disposed) {
        publish({ ...state, isCreatingCategory: false })
      }
      return refreshed
    } catch (error) {
      createInProgress = false
      if (!disposed) {
        publish({
          ...state,
          isCreatingCategory: false,
          categoryMutationError: error,
          categorySuccess: null,
        })
      }
      return false
    }
  }

  const changeProductLifecycle = async (productId, action) => {
    if (
      disposed || lifecycleInProgress || pendingLifecycleConfirmation ||
      state.lifecycleStaleProductIds.some((id) => String(id) === String(productId))
    ) return false
    const entry = state.productEntries.find(
      ({ product }) => String(product.id) === String(productId),
    )
    if (!entry || !canChangeProductLifecycle(entry.product.status, action)) return false
    lifecycleInProgress = true
    publish({
      ...state,
      lifecycleProductId: entry.product.id,
      lifecycleError: null,
      lifecycleSuccess: null,
    })
    try {
      const repository = await getRepository()
      const result = await repository.changeProductLifecycle(
        entry.product.id,
        entry.product.version,
        action,
      )
      pendingLifecycleConfirmation = {
        result,
        action,
        inventoryVersion: entry.inventory.version,
      }
      publish({ ...state, lifecycleConfirmationPending: true })
      const refreshed = await reload({ clearLifecycleStale: false })
      lifecycleInProgress = false
      if (!refreshed && !disposed) {
        publish({ ...state, lifecycleProductId: null, lifecycleConfirmationPending: true })
      }
      return refreshed
    } catch (error) {
      lifecycleInProgress = false
      if (!disposed) {
        publish({
          ...state,
          lifecycleProductId: null,
          lifecycleError: error,
          lifecycleSuccess: null,
          lifecycleStaleProductIds: error?.code === 'STALE_PRODUCT_VERSION'
            ? [...new Set([...state.lifecycleStaleProductIds, entry.product.id])]
            : state.lifecycleStaleProductIds,
        })
      }
      return false
    }
  }

  const updateInventory = async (productId, trackingMode = 'tracked') => {
    if (
      disposed || inventoryInProgress || pendingInventoryConfirmation ||
      String(state.inventoryStaleProductId) === String(productId)
    ) return false
    const entry = state.productEntries.find(
      ({ product }) => String(product.id) === String(productId),
    )
    if (!entry || entry.product.status === 'archived' || state.inventoryProductId !== entry.product.id) {
      if (entry?.product.status === 'archived') {
        publish({
          ...state,
          inventoryError: {
            code: 'ARCHIVED_INVENTORY_READ_ONLY',
            message: 'O estoque de produtos arquivados está disponível apenas para leitura.',
          },
          inventorySuccess: null,
        })
      }
      return false
    }

    let availableQuantity = null
    try {
      if (trackingMode === 'tracked') {
        availableQuantity = parseInventoryQuantity(state.inventoryQuantity)
      } else if (trackingMode !== 'untracked') {
        throw Object.assign(new Error('safe'), { code: 'INVALID_TRACKING_MODE' })
      }
    } catch (error) {
      publish({ ...state, inventoryError: error, inventorySuccess: null })
      return false
    }

    inventoryInProgress = true
    publish({
      ...state,
      isUpdatingInventory: true,
      inventoryError: null,
      inventorySuccess: null,
    })
    try {
      const repository = await getRepository()
      const result = await repository.updateInventory(
        entry.product.id,
        entry.inventory.version,
        trackingMode,
        availableQuantity,
      )
      pendingInventoryConfirmation = {
        result,
        productId: entry.product.id,
        productVersion: entry.product.version,
        previousInventoryVersion: entry.inventory.version,
        trackingMode,
        availableQuantity,
      }
      publish({ ...state, inventoryConfirmationPending: true })
      const refreshed = await reload({ clearLifecycleStale: false })
      inventoryInProgress = false
      if (!refreshed && !disposed) {
        publish({
          ...state,
          isUpdatingInventory: false,
          inventoryConfirmationPending: true,
        })
      }
      return refreshed
    } catch (error) {
      inventoryInProgress = false
      if (!disposed) {
        publish({
          ...state,
          isUpdatingInventory: false,
          inventoryError: error,
          inventorySuccess: null,
          inventoryStaleProductId: error?.code === 'STALE_INVENTORY_VERSION'
            ? entry.product.id
            : state.inventoryStaleProductId,
        })
      }
      return false
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => {}
      listeners.add(listener)
      listener(state)
      return () => listeners.delete(listener)
    },
    reload,
    openCategoryForm() {
      if (createInProgress || pendingCategoryConfirmation) return
      publish({ ...state, isCategoryFormOpen: true, categoryMutationError: null })
    },
    cancelCategoryForm() {
      if (createInProgress || pendingCategoryConfirmation) return
      publish({
        ...state,
        isCategoryFormOpen: false,
        categoryName: '',
        categoryMutationError: null,
      })
    },
    setCategoryName(categoryName) {
      if (createInProgress || pendingCategoryConfirmation) return
      publish({ ...state, categoryName, categoryMutationError: null, categorySuccess: null })
    },
    createCategory,
    changeProductLifecycle,
    openInventory(productId) {
      if (inventoryInProgress || pendingInventoryConfirmation) return false
      const entry = state.productEntries.find(
        ({ product }) => String(product.id) === String(productId),
      )
      if (!entry || entry.product.status === 'archived') return false
      publish({
        ...state,
        inventoryProductId: entry.product.id,
        inventoryQuantity: entry.inventory.trackingMode === 'tracked'
          ? String(entry.inventory.availableQuantity)
          : '',
        inventoryError: null,
        inventorySuccess: null,
      })
      return true
    },
    closeInventory() {
      if (inventoryInProgress || pendingInventoryConfirmation) return
      publish({
        ...state,
        inventoryProductId: null,
        inventoryQuantity: '',
        inventoryError: null,
        inventorySuccess: null,
      })
    },
    setInventoryQuantity(inventoryQuantity) {
      if (inventoryInProgress || pendingInventoryConfirmation) return
      publish({
        ...state,
        inventoryQuantity,
        inventoryError: null,
        inventorySuccess: null,
      })
    },
    updateInventory,
    refreshInventory(productId) {
      if (
        inventoryInProgress || pendingInventoryConfirmation ||
        String(state.inventoryProductId) !== String(productId)
      ) return false
      return reload({ inventoryRefreshProductId: productId, clearLifecycleStale: false })
    },
    cancelPending() {
      requestId += 1
    },
    dispose() {
      disposed = true
      requestId += 1
      listeners.clear()
    },
  }
}
