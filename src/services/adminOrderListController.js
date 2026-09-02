import { parseAdminOrderListQuery, serializeAdminOrderListQuery } from '../domain/adminOrderListQuery.js'
import { getAdminOrderRepository } from '../repositories/index.js'

export const ADMIN_ORDER_PAGE_SIZE = 25

function normalizeQuery(query) {
  return parseAdminOrderListQuery(serializeAdminOrderListQuery(query))
}

function sameQuery(state, query) {
  return state.view === query.view && state.historyStatus === query.historyStatus &&
    state.dateFrom === query.dateFrom && state.dateTo === query.dateTo &&
    state.offset === (query.page - 1) * state.limit
}

export function createAdminOrderListController(options = {}) {
  const loadRepository = options.loadRepository ?? getAdminOrderRepository
  const now = options.now ?? Date.now
  const initialQuery = normalizeQuery(options.initialQuery)
  let repositoryPromise
  let generation = 0
  let inFlight = null
  let queued = null
  let disposed = false
  const listeners = new Set()
  let state = {
    orders: [], totalCount: 0, counts: null,
    view: initialQuery.view, historyStatus: initialQuery.historyStatus,
    dateFrom: initialQuery.dateFrom, dateTo: initialQuery.dateTo,
    offset: (initialQuery.page - 1) * ADMIN_ORDER_PAGE_SIZE,
    limit: ADMIN_ORDER_PAGE_SIZE,
    isLoading: true, isRefreshing: false, isRequestActive: false, hasLoaded: false,
    error: null, refreshError: null, refreshErrorSource: null, lastSyncedAt: null,
  }

  const publish = (nextState) => {
    if (disposed) return
    state = nextState
    listeners.forEach((listener) => listener(state))
  }
  const getRepository = () => {
    repositoryPromise ??= Promise.resolve().then(loadRepository)
    return repositoryPromise
  }
  const drainQueue = () => {
    inFlight = null
    if (disposed || !queued) return
    const next = queued
    queued = null
    runLoad(next.options, next.generation).then(next.resolve)
  }
  const runLoad = (options, requestGeneration) => {
    const { preserveData = false, source = 'manual' } = options
    const query = {
      status: state.view === 'history' ? state.historyStatus : null,
      limit: state.limit, offset: state.offset, view: state.view,
      dateFrom: state.dateFrom, dateTo: state.dateTo,
    }
    publish({
      ...state, isLoading: !preserveData, isRefreshing: preserveData,
      isRequestActive: true, error: null, refreshError: null, refreshErrorSource: null,
    })
    const promise = (async () => {
      try {
        const repository = await getRepository()
        const result = await repository.listOrders(query)
        if (disposed || requestGeneration !== generation) return false
        publish({
          ...state, orders: result.orders, totalCount: result.totalCount, counts: result.counts,
          isLoading: false, isRefreshing: false, isRequestActive: false, hasLoaded: true,
          error: null, refreshError: null, refreshErrorSource: null, lastSyncedAt: now(),
        })
        return true
      } catch (error) {
        if (disposed || requestGeneration !== generation) return false
        publish({
          ...state, isLoading: false, isRefreshing: false, isRequestActive: false,
          error: preserveData ? null : error,
          refreshError: preserveData ? error : null,
          refreshErrorSource: preserveData ? source : null,
        })
        return false
      }
    })()
    inFlight = { generation: requestGeneration, promise }
    void promise.then(drainQueue)
    return promise
  }
  const load = (options = {}) => {
    if (disposed) return Promise.resolve(false)
    if (!inFlight) return runLoad(options, generation)
    if (inFlight.generation === generation) return inFlight.promise
    if (queued) queued.resolve(false)
    return new Promise((resolve) => {
      queued = { options, generation, resolve }
    })
  }
  const replaceQuery = (query) => {
    generation += 1
    publish({
      ...state, view: query.view, historyStatus: query.historyStatus,
      dateFrom: query.dateFrom, dateTo: query.dateTo,
      offset: (query.page - 1) * state.limit,
      orders: [], totalCount: 0, counts: null, hasLoaded: false,
      isLoading: true, isRefreshing: false, error: null, refreshError: null, refreshErrorSource: null,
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
    refresh(source = 'manual') { return load({ preserveData: state.hasLoaded, source }) },
    setQuery(query) {
      const normalized = normalizeQuery(query)
      if (sameQuery(state, normalized)) return false
      return replaceQuery(normalized)
    },
    cancelPending() {
      generation += 1
      if (queued) { queued.resolve(false); queued = null }
    },
    dispose() {
      disposed = true
      generation += 1
      if (queued) queued.resolve(false)
      queued = null
      listeners.clear()
    },
  }
}
