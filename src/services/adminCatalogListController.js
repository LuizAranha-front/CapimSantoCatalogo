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
})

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
