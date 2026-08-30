const INITIAL_STATE = Object.freeze({
  categories: [], entry: null, isLoading: true, loadError: null,
  isSubmitting: false, submitError: null, confirmationPending: false,
  noChanges: false, stale: false,
})

async function loadDefaultRepository() {
  const { createSupabaseAdminCatalogRepository } = await import('../repositories/supabaseAdminCatalogRepository.js')
  return createSupabaseAdminCatalogRepository()
}

const safeError = (code) => Object.assign(new Error('safe'), { code })

export function createAdminProductEditController({ productId, loadRepository = loadDefaultRepository, navigate = () => {} }) {
  let state = INITIAL_STATE
  let repositoryPromise
  let requestId = 0
  let submitLocked = false
  let writeCompleted = false
  let disposed = false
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
  const reload = async ({ confirmation } = {}) => {
    if (disposed) return false
    const currentRequest = ++requestId
    publish({ ...state, isLoading: true, loadError: null, submitError: null, stale: false })
    try {
      const repository = await getRepository()
      const [categories, entries] = await Promise.all([repository.listCategories(), repository.listProducts()])
      if (disposed || currentRequest !== requestId) return false
      const entry = entries.find(({ product }) => String(product.id) === String(productId))
      if (!entry) throw safeError('PRODUCT_NOT_FOUND')
      if (!categories.some(({ id }) => id === entry.product.categoryId)) throw safeError('MALFORMED_RESPONSE')
      if (confirmation && (entry.product.version !== confirmation.version || String(entry.product.id) !== String(confirmation.id))) {
        throw safeError('MALFORMED_RESPONSE')
      }
      publish({ ...state, categories, entry, isLoading: false, loadError: null, submitError: null, stale: false })
      return true
    } catch (error) {
      if (disposed || currentRequest !== requestId) return false
      publish({ ...state, categories: [], entry: null, isLoading: false, loadError: error })
      return false
    }
  }
  const submit = async (patch) => {
    if (disposed || submitLocked || writeCompleted || state.stale || !state.entry) return false
    if (!patch || Object.keys(patch).length === 0) {
      publish({ ...state, noChanges: true, submitError: null })
      return false
    }
    submitLocked = true
    publish({ ...state, isSubmitting: true, submitError: null, noChanges: false })
    try {
      const repository = await getRepository()
      const result = await repository.updateProduct(state.entry.product.id, state.entry.product.version, patch)
      writeCompleted = true
      publish({ ...state, confirmationPending: true })
      const confirmed = await reload({ confirmation: result.product })
      submitLocked = false
      if (!confirmed) {
        publish({ ...state, isSubmitting: false, confirmationPending: true })
        return false
      }
      publish({ ...state, isSubmitting: false, confirmationPending: false })
      navigate('/admin/products', {
        state: {
          adminFlash: { type: 'success', message: 'Produto atualizado com sucesso.' },
        },
      })
      return true
    } catch (error) {
      submitLocked = false
      const stale = error?.code === 'STALE_PRODUCT_VERSION'
      publish({ ...state, isSubmitting: false, submitError: error, stale })
      return false
    }
  }
  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); listener(state); return () => listeners.delete(listener) },
    reload, submit,
    cancelPending() { requestId += 1 },
    dispose() { disposed = true; requestId += 1; listeners.clear() },
  }
}
