const INITIAL_STATE = Object.freeze({
  categories: [], isLoading: true, loadError: null,
  isSubmitting: false, submitError: null, confirmationPending: false,
})

async function loadDefaultRepository() {
  const { createSupabaseAdminCatalogRepository } = await import(
    '../repositories/supabaseAdminCatalogRepository.js'
  )
  return createSupabaseAdminCatalogRepository()
}

export function createAdminProductCreateController(options = {}) {
  const loadRepository = options.loadRepository ?? loadDefaultRepository
  const navigate = options.navigate ?? (() => {})
  let repositoryPromise
  let state = INITIAL_STATE
  let requestId = 0
  let submitLocked = false
  let disposed = false
  let createdProductId = null
  const listeners = new Set()
  const publish = (next) => {
    if (disposed) return
    state = Object.freeze(next)
    listeners.forEach((listener) => listener(state))
  }
  const getRepository = () => {
    repositoryPromise ??= Promise.resolve().then(loadRepository)
    return repositoryPromise
  }
  const reload = async () => {
    if (disposed) return false
    const currentRequestId = ++requestId
    publish({ ...state, categories: [], isLoading: true, loadError: null })
    try {
      const repository = await getRepository()
      const [categories, productEntries] = await Promise.all([
        repository.listCategories(), repository.listProducts(),
      ])
      if (disposed || currentRequestId !== requestId) return false
      if (createdProductId !== null &&
          !productEntries.some(({ product }) => product.id === createdProductId)) {
        throw Object.assign(new Error('safe'), { code: 'MALFORMED_RESPONSE' })
      }
      publish({ ...state, categories, isLoading: false, loadError: null })
      return true
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return false
      publish({ ...state, categories: [], isLoading: false, loadError: error })
      return false
    }
  }
  const submit = async (productInput) => {
    if (disposed || submitLocked || state.confirmationPending) return false
    if (!state.categories.some(({ id }) => id === productInput?.categoryId)) {
      publish({ ...state, submitError: Object.assign(new Error('safe'), { code: 'CATEGORY_NOT_FOUND' }) })
      return false
    }
    submitLocked = true
    publish({ ...state, isSubmitting: true, submitError: null })
    try {
      const repository = await getRepository()
      const result = await repository.createProduct(productInput)
      createdProductId = result.product.id
      publish({ ...state, confirmationPending: true })
      const confirmed = await reload()
      submitLocked = false
      if (!confirmed) {
        publish({ ...state, isSubmitting: false, confirmationPending: true })
        return false
      }
      publish({ ...state, isSubmitting: false, confirmationPending: false })
      navigate('/admin/products', {
        state: {
          adminFlash: { type: 'success', message: 'Produto criado com sucesso.' },
        },
      })
      return true
    } catch (error) {
      submitLocked = false
      publish({ ...state, isSubmitting: false, submitError: error })
      return false
    }
  }
  return {
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => {}
      listeners.add(listener); listener(state)
      return () => listeners.delete(listener)
    },
    reload,
    submit,
    cancelPending() { requestId += 1 },
    dispose() { disposed = true; requestId += 1; listeners.clear() },
  }
}
