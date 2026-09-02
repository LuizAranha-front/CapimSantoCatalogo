const VIEWS = new Set(['active', 'history'])
const HISTORY_STATUSES = new Set(['completed', 'cancelled'])
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/

export const DEFAULT_ADMIN_ORDER_LIST_QUERY = Object.freeze({
  view: 'active',
  historyStatus: null,
  dateFrom: null,
  dateTo: null,
  page: 1,
})

export function isCanonicalCivilDate(value) {
  if (typeof value !== 'string') return false
  const match = DATE_PATTERN.exec(value)
  if (!match) return false
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
}

export function getAdminOrderDateRangeError(dateFrom, dateTo) {
  if ((dateFrom !== null && !isCanonicalCivilDate(dateFrom)) ||
      (dateTo !== null && !isCanonicalCivilDate(dateTo))) {
    return 'Informe datas válidas.'
  }
  return dateFrom !== null && dateTo !== null && dateFrom > dateTo
    ? 'A data inicial não pode ser posterior à data final.'
    : null
}

export function parseAdminOrderListQuery(search = '') {
  const params = new URLSearchParams(typeof search === 'string' ? search : '')
  const viewValue = params.get('view')
  const view = VIEWS.has(viewValue) ? viewValue : 'active'
  const statusValue = params.get('status')
  const historyStatus = view === 'history' && HISTORY_STATUSES.has(statusValue)
    ? statusValue
    : null
  let dateFrom = isCanonicalCivilDate(params.get('from')) ? params.get('from') : null
  let dateTo = isCanonicalCivilDate(params.get('to')) ? params.get('to') : null
  if (getAdminOrderDateRangeError(dateFrom, dateTo)) {
    dateFrom = null
    dateTo = null
  }
  const pageValue = params.get('page')
  const parsedPage = /^(?:[1-9][0-9]*)$/.test(pageValue ?? '') ? Number(pageValue) : 1
  const page = Number.isSafeInteger(parsedPage) ? parsedPage : 1
  return { view, historyStatus, dateFrom, dateTo, page }
}

export function serializeAdminOrderListQuery(query) {
  const parsed = parseAdminOrderListQuery(new URLSearchParams({
    view: query?.view ?? '',
    ...(query?.historyStatus ? { status: query.historyStatus } : {}),
    ...(query?.dateFrom ? { from: query.dateFrom } : {}),
    ...(query?.dateTo ? { to: query.dateTo } : {}),
    page: String(query?.page ?? ''),
  }).toString())
  const params = new URLSearchParams()
  params.set('view', parsed.view)
  if (parsed.view === 'history' && parsed.historyStatus) params.set('status', parsed.historyStatus)
  if (parsed.dateFrom) params.set('from', parsed.dateFrom)
  if (parsed.dateTo) params.set('to', parsed.dateTo)
  params.set('page', String(parsed.page))
  return `?${params.toString()}`
}

export function sanitizeAdminOrderListSearch(search) {
  return serializeAdminOrderListQuery(parseAdminOrderListQuery(search))
}

export function buildAdminOrderDetailUrl(id, search) {
  if (!Number.isSafeInteger(id) || id < 1) throw new TypeError('Pedido inválido.')
  return `/admin/orders/${id}${sanitizeAdminOrderListSearch(search)}`
}

export function buildAdminOrderListReturnUrl(search) {
  return `/admin/orders${sanitizeAdminOrderListSearch(search)}`
}
