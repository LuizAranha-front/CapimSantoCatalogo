export const ADMIN_AUTH_FLOW = Object.freeze({
  UNAVAILABLE: 'unavailable',
  LOADING: 'loading',
  LOGIN: 'login',
  MFA_SETUP: 'mfa-setup',
  MFA_CHALLENGE: 'mfa-challenge',
  UNAUTHORIZED: 'unauthorized',
  ADMIN: 'admin',
})

export function getVerifiedTotpFactors(mfaState) {
  return Array.isArray(mfaState?.factors)
    ? mfaState.factors.filter(
        (factor) =>
          factor?.factorType === 'totp' && factor?.isVerified === true,
      )
    : []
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

  if (authState.canAccessAdminUi === true) {
    return ADMIN_AUTH_FLOW.ADMIN
  }

  const assuranceLevel = authState.assuranceLevel?.currentLevel
  const contextLevel = authState.adminAccessContext?.currentAal

  if (!assuranceLevel || !contextLevel || assuranceLevel !== contextLevel) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (assuranceLevel === 'aal2') {
    return ADMIN_AUTH_FLOW.UNAUTHORIZED
  }

  if (assuranceLevel !== 'aal1') {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (mfaState?.error) {
    return ADMIN_AUTH_FLOW.UNAVAILABLE
  }

  if (mfaState?.isLoading || !mfaState?.factorsLoaded) {
    return ADMIN_AUTH_FLOW.LOADING
  }

  return getVerifiedTotpFactors(mfaState).length > 0
    ? ADMIN_AUTH_FLOW.MFA_CHALLENGE
    : ADMIN_AUTH_FLOW.MFA_SETUP
}
