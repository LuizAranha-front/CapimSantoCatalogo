import { AdminAnalyticsError, mapAdminAnalytics } from '../domain/adminAnalytics.js'

export function createHttpAdminAnalyticsRepository({ apiBaseUrl, fetchImpl = globalThis.fetch }) {
  return { async read() {
    let response
    try {
      response = await fetchImpl(`${apiBaseUrl}/api/admin/analytics`, {
        method: 'GET', credentials: 'include', cache: 'no-store',
        headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000),
      })
    } catch { throw new AdminAnalyticsError('TRANSPORT_ERROR') }
    if (!response.ok) throw new AdminAnalyticsError(response.status === 401 || response.status === 403 ? 'AUTH_REQUIRED' : 'BACKEND_ERROR')
    let data
    try { data = await response.json() } catch { throw new AdminAnalyticsError('MALFORMED_RESPONSE') }
    return mapAdminAnalytics(data)
  } }
}
