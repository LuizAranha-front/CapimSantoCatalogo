import { createAdminAnalyticsComposition } from '../composition/createAdminAnalyticsComposition.js'
import { isAnalyticsEmpty } from '../domain/adminAnalytics.js'

export function createAdminAnalyticsController({ loadRepository = createAdminAnalyticsComposition } = {}) {
  let generation = 0
  let state = { status: 'loading', data: null, error: null }
  const listeners = new Set()
  const publish = (next) => { state = next; listeners.forEach((listener) => listener(state)) }
  return {
    getState: () => state,
    subscribe(listener) { listeners.add(listener); listener(state); return () => listeners.delete(listener) },
    cancelPending() { generation++ },
    async load() {
      const current = ++generation
      // Clear previous snapshot, including on expired authorization or failed refresh.
      publish({ status: 'loading', data: null, error: null })
      try {
        const repository = await loadRepository()
        const data = await repository.read()
        if (current !== generation) return false
        publish({ status: isAnalyticsEmpty(data) ? 'empty' : 'ready', data, error: null })
        return true
      } catch (error) {
        if (current !== generation) return false
        publish({ status: error.code === 'UNAVAILABLE_DRIVER' ? 'unavailable' : 'error', data: null, error })
        return false
      }
    },
  }
}
