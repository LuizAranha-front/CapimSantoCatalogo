export const ADMIN_AUTH_FLOW = Object.freeze({
  UNAVAILABLE: 'unavailable',
  LOADING: 'loading',
  LOGIN: 'login',
  MFA_SETUP: 'mfa-setup',
  MFA_CHALLENGE: 'mfa-challenge',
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
    [ADMIN_AUTH_FLOW.MFA_SETUP]: '/admin/mfa/setup',
    [ADMIN_AUTH_FLOW.MFA_CHALLENGE]: '/admin/mfa',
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

export function getAdminAuthFlow(authState, mfaState) {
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

  const assuranceLevel = authState.assuranceLevel?.currentLevel
  const contextLevel = authState.adminAccessContext?.currentAal

  if (!assuranceLevel || !contextLevel || assuranceLevel !== contextLevel) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (assuranceLevel === 'aal2') {
    return authState.canAccessAdminUi === true &&
      authState.adminAccessContext?.isAdmin === true &&
      authState.adminAccessContext?.isActive === true
      ? ADMIN_AUTH_FLOW.ADMIN
      : ADMIN_AUTH_FLOW.UNAUTHORIZED
  }

  if (assuranceLevel !== 'aal1') {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (mfaState?.error && mfaState.error.kind !== 'recoverable') {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (mfaState?.isLoading || !mfaState?.factorsLoaded) {
    return ADMIN_AUTH_FLOW.LOADING
  }

  return getVerifiedTotpFactors(mfaState).length > 0
    ? ADMIN_AUTH_FLOW.MFA_CHALLENGE
    : ADMIN_AUTH_FLOW.MFA_SETUP
}
