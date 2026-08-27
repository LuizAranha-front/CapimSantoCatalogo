const SAFE_AUTH_UNAVAILABLE_ERROR = Object.freeze({
  code: 'AUTH_NOT_CONFIGURED',
  message: 'A autenticação não está configurada neste ambiente.',
})

function normalizePublicUser(user) {
  if (!user || typeof user.id !== 'string') return null

  return {
    id: user.id,
    email: typeof user.email === 'string' ? user.email : null,
  }
}

export function createInitialAuthState({
  authAvailable = true,
  configError = null,
} = {}) {
  const isConfigured = authAvailable

  return deriveAuthSessionState({
    user: null,
    assuranceLevel: null,
    adminAccessContext: null,
    isLoading: isConfigured,
    isReady: !isConfigured,
    isConfigured,
    authAvailable,
    error: isConfigured
      ? null
      : {
          ...SAFE_AUTH_UNAVAILABLE_ERROR,
          code:
            typeof configError?.code === 'string'
              ? configError.code
              : SAFE_AUTH_UNAVAILABLE_ERROR.code,
        },
  })
}

export function deriveAuthSessionState(input) {
  const user = normalizePublicUser(input.user)
  const isAuthenticated = Boolean(user)
  const assuranceLevel = input.assuranceLevel
    ? {
        currentLevel: input.assuranceLevel.currentLevel ?? null,
        nextLevel: input.assuranceLevel.nextLevel ?? null,
      }
    : null
  const adminAccessContext = input.adminAccessContext
    ? {
        isAdmin: input.adminAccessContext.isAdmin === true,
        isActive: input.adminAccessContext.isActive === true,
        role: input.adminAccessContext.role ?? null,
        currentAal: input.adminAccessContext.currentAal ?? null,
        requiresMfa: input.adminAccessContext.requiresMfa === true,
      }
    : null
  const hasError = Boolean(input.error)
  const hasValidAdminRole = adminAccessContext?.role === 'admin'
  const isAdmin =
    !hasError && adminAccessContext?.isAdmin === true && hasValidAdminRole
  const isAdminActive = isAdmin && adminAccessContext.isActive === true
  const aalSourcesAgree =
    assuranceLevel !== null &&
    adminAccessContext !== null &&
    assuranceLevel.currentLevel === adminAccessContext.currentAal
  const isAal2 = aalSourcesAgree && assuranceLevel.currentLevel === 'aal2'
  const requiresMfa =
    !hasError && adminAccessContext?.requiresMfa === true
  const canAccessAdminUi = Boolean(
    input.authAvailable &&
      input.isConfigured &&
      input.isReady &&
      !input.isLoading &&
      !hasError &&
      isAuthenticated &&
      isAdminActive,
  )

  return {
    user,
    isAuthenticated,
    assuranceLevel,
    adminAccessContext,
    isLoading: Boolean(input.isLoading),
    isReady: Boolean(input.isReady),
    isConfigured: Boolean(input.isConfigured),
    authAvailable: Boolean(input.authAvailable),
    error: input.error ?? null,
    isMutating: Boolean(input.isMutating),
    mutationOperation: input.mutationOperation ?? null,
    mutationError: input.mutationError ?? null,
    isAdmin,
    isAdminActive,
    isAal2,
    requiresMfa,
    canAccessAdminUi,
  }
}

export function createUnauthenticatedAuthState(overrides = {}) {
  return deriveAuthSessionState({
    user: null,
    assuranceLevel: null,
    adminAccessContext: null,
    isLoading: false,
    isReady: true,
    isConfigured: true,
    authAvailable: true,
    error: null,
    ...overrides,
  })
}
