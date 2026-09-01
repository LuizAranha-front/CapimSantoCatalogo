import { getAdminOrderPageState } from '../domain/adminOrderPagination.js'
import { getAdminOrderRepository } from '../repositories/index.js'

export const ADMIN_ORDER_PAGE_SIZE = 25
const ORDER_STATUSES = new Set(['pending', 'confirmed', 'cancelled', 'completed'])

const INITIAL_STATE = Object.freeze({
  orders: [],
  totalCount: 0,
  status: null,
  offset: 0,
  limit: ADMIN_ORDER_PAGE_SIZE,
  isLoading: true,
  isRefreshing: false,
  hasLoaded: false,
  error: null,
  refreshError: null,
})

export function createAdminOrderListController(options = {}) {
  const loadRepository = options.loadRepository ?? getAdminOrderRepository
  let repositoryPromise
  let state = INITIAL_STATE
  let requestId = 0
  let disposed = false
  const listeners = new Set()

  const publish = (nextState) => {
    if (disposed) return
    state = nextState
    listeners.forEach((listener) => listener(state))
  }

  const getRepository = () => {
    repositoryPromise ??= Promise.resolve().then(loadRepository)
    return repositoryPromise
  }

  const load = async ({ preserveData = false } = {}) => {
    if (disposed) return false
    const currentRequestId = ++requestId
    const query = { status: state.status, limit: state.limit, offset: state.offset }
    publish({
      ...state,
      isLoading: !preserveData,
      isRefreshing: preserveData,
      error: null,
      refreshError: null,
    })
    try {
      const repository = await getRepository()
      const result = await repository.listOrders(query)
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state,
        orders: result.orders,
        totalCount: result.totalCount,
        isLoading: false,
        isRefreshing: false,
        hasLoaded: true,
        error: null,
        refreshError: null,
      })
      return true
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state,
        isLoading: false,
        isRefreshing: false,
        error: preserveData ? null : error,
        refreshError: preserveData ? error : null,
      })
      return false
    }
  }

  const replaceQuery = (changes) => {
    requestId += 1
    publish({
      ...state,
      ...changes,
      orders: [],
      totalCount: 0,
      hasLoaded: false,
      isLoading: true,
      isRefreshing: false,
      error: null,
      refreshError: null,
    })
    return load()
  }

  return {
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => {}
      listeners.add(listener)
      listener(state)
      return () => listeners.delete(listener)
    },
    load,
    refresh() {
      return load({ preserveData: state.hasLoaded })
    },
    setStatus(status) {
      if (status !== null && !ORDER_STATUSES.has(status)) return false
      if (status === state.status) return false
      return replaceQuery({ status, offset: 0 })
    },
    nextPage() {
      const page = getAdminOrderPageState({
        offset: state.offset,
        limit: state.limit,
        totalCount: state.totalCount,
        currentCount: state.orders.length,
      })
      if (!page.hasNext) return false
      return replaceQuery({ offset: state.offset + state.limit })
    },
    previousPage() {
      if (state.offset === 0) return false
      return replaceQuery({ offset: Math.max(0, state.offset - state.limit) })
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
