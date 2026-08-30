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
  lifecycleStale: false,
  lifecycleConfirmationPending: false,
})

import {
  canChangeProductLifecycle,
  PRODUCT_LIFECYCLE_TARGET_STATUS,
  PRODUCT_LIFECYCLE_SUCCESS,
} from '../domain/adminProductLifecycle.js'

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
  const reload = async () => {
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
        lifecycleStale: false,
        lifecycleConfirmationPending: false,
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
      const refreshed = await reload()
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
    if (disposed || lifecycleInProgress || pendingLifecycleConfirmation || state.lifecycleStale) return false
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
      const refreshed = await reload()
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
          lifecycleStale: error?.code === 'STALE_PRODUCT_VERSION',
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
