import { parseAdminOrderListQuery, serializeAdminOrderListQuery } from '../domain/adminOrderListQuery.js'
import { getAdminOrderRepository } from '../repositories/index.js'

export const ADMIN_ORDER_PAGE_SIZE = 25

function normalizeQuery(query) {
  return parseAdminOrderListQuery(serializeAdminOrderListQuery(query))
}

function sameQuery(state, query) {
  return state.view === query.view &&
    state.historyStatus === query.historyStatus &&
    state.dateFrom === query.dateFrom &&
    state.dateTo === query.dateTo &&
    state.offset === (query.page - 1) * state.limit
}

export function createAdminOrderListController(options = {}) {
  const loadRepository = options.loadRepository ?? getAdminOrderRepository
  const initialQuery = normalizeQuery(options.initialQuery)
  let repositoryPromise
  let state = {
    orders: [], totalCount: 0, counts: null,
    view: initialQuery.view, historyStatus: initialQuery.historyStatus,
    dateFrom: initialQuery.dateFrom, dateTo: initialQuery.dateTo,
    offset: (initialQuery.page - 1) * ADMIN_ORDER_PAGE_SIZE,
    limit: ADMIN_ORDER_PAGE_SIZE,
    isLoading: true, isRefreshing: false, hasLoaded: false,
    error: null, refreshError: null,
  }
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
    const query = {
      status: state.view === 'history' ? state.historyStatus : null,
      limit: state.limit, offset: state.offset, view: state.view,
      dateFrom: state.dateFrom, dateTo: state.dateTo,
    }
    publish({ ...state, isLoading: !preserveData, isRefreshing: preserveData, error: null, refreshError: null })
    try {
      const repository = await getRepository()
      const result = await repository.listOrders(query)
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state, orders: result.orders, totalCount: result.totalCount, counts: result.counts,
        isLoading: false, isRefreshing: false, hasLoaded: true, error: null, refreshError: null,
      })
      return true
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state, isLoading: false, isRefreshing: false,
        error: preserveData ? null : error, refreshError: preserveData ? error : null,
      })
      return false
    }
  }
  const replaceQuery = (query) => {
    requestId += 1
    publish({
      ...state,
      view: query.view, historyStatus: query.historyStatus,
      dateFrom: query.dateFrom, dateTo: query.dateTo,
      offset: (query.page - 1) * state.limit,
      orders: [], totalCount: 0, counts: null, hasLoaded: false,
      isLoading: true, isRefreshing: false, error: null, refreshError: null,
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
    refresh() { return load({ preserveData: state.hasLoaded }) },
    setQuery(query) {
      const normalized = normalizeQuery(query)
      if (sameQuery(state, normalized)) return false
      return replaceQuery(normalized)
    },
    cancelPending() { requestId += 1 },
    dispose() { disposed = true; requestId += 1; listeners.clear() },
  }
}
