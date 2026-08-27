export const ADMIN_AUTH_FLOW = Object.freeze({
  UNAVAILABLE: 'unavailable',
  LOADING: 'loading',
  LOGIN: 'login',
  UNAUTHORIZED: 'unauthorized',
  ADMIN: 'admin',
})

export const DEFAULT_ADMIN_RETURN_PATH = '/admin/products'

const ADMIN_RETURN_PATH_PATTERN = /^\/admin\/products(?:\/new|\/[1-9][0-9]*)?$/

export function getSafeAdminReturnPath(value) {
  return typeof value === 'string' && ADMIN_RETURN_PATH_PATTERN.test(value)
    ? value
    : DEFAULT_ADMIN_RETURN_PATH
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

export function getVerifiedTotpFactors(mfaState) {
  return Array.isArray(mfaState?.factors)
    ? mfaState.factors.filter(
        (factor) =>
          factor?.factorType === 'totp' && factor?.isVerified === true,
      )
    : []
}

export function getSingleUnverifiedTotpFactor(mfaState) {
  if (!Array.isArray(mfaState?.factors) || mfaState.factors.length !== 1) {
    return null
  }

  const [factor] = mfaState.factors
  return factor?.factorType === 'totp' && factor?.status === 'unverified'
    ? factor
    : null
}

export function getSafeTotpQrSource(value) {
  return typeof value === 'string' &&
    /^data:image\/(?:svg\+xml|png)(?:;[^,]*)?,/i.test(value)
    ? value
    : null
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
