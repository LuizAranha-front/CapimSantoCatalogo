const INITIAL_STATE = Object.freeze({
  categories: [], productEntries: [], isLoading: true, error: null,
})

async function loadDefaultRepository() {
  const { createSupabaseAdminCatalogRepository } = await import(
    '../repositories/supabaseAdminCatalogRepository.js'
  )
  return createSupabaseAdminCatalogRepository()
}

async function validateCategoryReferences(categories, productEntries) {
  const categoryIds = new Set(categories.map((category) => category.id))
  if (productEntries.some(({ product }) => !categoryIds.has(product.categoryId))) {
    const { AdminCatalogRepositoryError } = await import(
      '../repositories/supabaseAdminCatalogRepository.js'
    )
    throw new AdminCatalogRepositoryError(
      'MALFORMED_RESPONSE',
      'O catálogo administrativo retornou dados inválidos.',
      { path: 'products[].product.categoryId' },
    )
  }
}

export function createAdminCatalogListController(options = {}) {
  const loadRepository = options.loadRepository ?? loadDefaultRepository
  let repositoryPromise
  let state = INITIAL_STATE
  let requestId = 0
  let disposed = false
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
    if (disposed) return
    const currentRequestId = ++requestId
    publish({ categories: [], productEntries: [], isLoading: true, error: null })

    try {
      const repository = await getRepository()
      const [categories, productEntries] = await Promise.all([
        repository.listCategories(), repository.listProducts(),
      ])
      if (disposed || currentRequestId !== requestId) return
      await validateCategoryReferences(categories, productEntries)
      publish({ categories, productEntries, isLoading: false, error: null })
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return
      publish({ categories: [], productEntries: [], isLoading: false, error })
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
