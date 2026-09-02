import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  getAdminOrderDateRangeError,
  parseAdminOrderListQuery,
  serializeAdminOrderListQuery,
} from '../domain/adminOrderListQuery.js'
import { createAdminOrderListController } from '../services/adminOrderListController.js'
import { createAdminOrderPollingScheduler } from '../services/adminOrderPollingScheduler.js'

export function useAdminOrderList(options) {
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.toString()
  const query = useMemo(() => parseAdminOrderListQuery(search), [search])
  const canonicalSearch = serializeAdminOrderListQuery(query)
  const [controller] = useState(() => createAdminOrderListController({ ...options, initialQuery: query }))
  const [pollingScheduler] = useState(() => createAdminOrderPollingScheduler({ controller }))
  const [state, setState] = useState(controller.getState)
  const updateQuery = useCallback((nextQuery, replace = false) => {
    setSearchParams(serializeAdminOrderListQuery(nextQuery).slice(1), { replace })
  }, [setSearchParams])

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.load()
    return () => { unsubscribe(); controller.cancelPending() }
  }, [controller])

  useEffect(() => {
    pollingScheduler.start()
    return () => { pollingScheduler.stop() }
  }, [pollingScheduler])

  useEffect(() => {
    if (`?${search}` !== canonicalSearch) {
      setSearchParams(canonicalSearch.slice(1), { replace: true })
      return
    }
    void controller.setQuery(query)
  }, [canonicalSearch, controller, query, search, setSearchParams])

  return {
    ...state,
    query,
    refresh: useCallback(() => controller.refresh(), [controller]),
    setView: useCallback((view) => updateQuery({ ...query, view, historyStatus: null, page: 1 }), [query, updateQuery]),
    setHistoryStatus: useCallback((historyStatus) => updateQuery({ ...query, historyStatus, page: 1 }), [query, updateQuery]),
    applyDates: useCallback((dateFrom, dateTo) => {
      const error = getAdminOrderDateRangeError(dateFrom, dateTo)
      if (error) return { ok: false, error }
      updateQuery({ ...query, dateFrom, dateTo, page: 1 })
      return { ok: true, error: null }
    }, [query, updateQuery]),
    clearDates: useCallback(() => updateQuery({ ...query, dateFrom: null, dateTo: null, page: 1 }), [query, updateQuery]),
    nextPage: useCallback(() => updateQuery({ ...query, page: query.page + 1 }), [query, updateQuery]),
    previousPage: useCallback(() => {
      if (query.page <= 1) return false
      updateQuery({ ...query, page: query.page - 1 })
      return true
    }, [query, updateQuery]),
  }
}
