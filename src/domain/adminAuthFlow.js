export const ADMIN_AUTH_FLOW = Object.freeze({
  UNAVAILABLE: 'unavailable',
  LOADING: 'loading',
  LOGIN: 'login',
  UNAUTHORIZED: 'unauthorized',
  ADMIN: 'admin',
})

export const DEFAULT_ADMIN_RETURN_PATH = '/admin/products'

const ADMIN_RETURN_PATH_PATTERN = /^\/admin\/(?:analytics|products(?:\/new|\/[1-9][0-9]*)?|orders(?:\/[1-9][0-9]*)?)$/

export function getSafeAdminReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('#')) {
    return DEFAULT_ADMIN_RETURN_PATH
  }
  const url = new URL(value, 'https://admin.local')
  if (url.origin !== 'https://admin.local' || !ADMIN_RETURN_PATH_PATTERN.test(url.pathname)) {
    return DEFAULT_ADMIN_RETURN_PATH
  }
  return url.pathname.startsWith('/admin/orders') && url.search
    ? `${url.pathname}${sanitizeAdminOrderListSearch(url.search)}`
    : url.pathname
}

export function getAdminAuthDestination(flow, returnPath) {
  const destinations = {
    [ADMIN_AUTH_FLOW.LOGIN]: '/admin/login',
    [ADMIN_AUTH_FLOW.UNAUTHORIZED]: '/admin/unauthorized',
  }

  return flow === ADMIN_AUTH_FLOW.ADMIN
    ? getSafeAdminReturnPath(returnPath)
    : destinations[flow] ?? null
}

export function getAdminAuthFlow(authState) {
  if (!authState?.authAvailable || !authState?.isConfigured) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (authState.isLoading || !authState.isReady) {
    return ADMIN_AUTH_FLOW.LOADING
  }

  if (authState.error) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (!authState.isAuthenticated || !authState.user) {
    return ADMIN_AUTH_FLOW.LOGIN
  }

  if (!authState.adminAccessContext) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  return authState.canAccessAdminUi === true &&
    authState.adminAccessContext.isAdmin === true &&
    authState.adminAccessContext.isActive === true &&
    authState.adminAccessContext.role === 'admin'
    ? ADMIN_AUTH_FLOW.ADMIN
    : ADMIN_AUTH_FLOW.UNAUTHORIZED
}
import { sanitizeAdminOrderListSearch } from './adminOrderListQuery.js'
