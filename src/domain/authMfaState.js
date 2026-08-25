function normalizeFactor(factor) {
  if (!factor || typeof factor.id !== 'string') return null

  return {
    id: factor.id,
    friendlyName:
      typeof factor.friendlyName === 'string' ? factor.friendlyName : null,
    factorType: typeof factor.factorType === 'string' ? factor.factorType : null,
    status: typeof factor.status === 'string' ? factor.status : null,
    isVerified: factor.status === 'verified',
    createdAt: typeof factor.createdAt === 'string' ? factor.createdAt : null,
    updatedAt: typeof factor.updatedAt === 'string' ? factor.updatedAt : null,
  }
}

function normalizeEnrollment(enrollment) {
  const factor = normalizeFactor(enrollment?.factor)
  if (!factor) return null

  return {
    factor,
    setup: enrollment.totp
      ? {
          qrCode:
            typeof enrollment.totp.qrCode === 'string'
              ? enrollment.totp.qrCode
              : null,
          uri:
            typeof enrollment.totp.uri === 'string'
              ? enrollment.totp.uri
              : null,
          secret:
            typeof enrollment.totp.secret === 'string'
              ? enrollment.totp.secret
              : null,
        }
      : null,
  }
}

export function createInitialMfaState(overrides = {}) {
  return deriveMfaState({
    factors: [],
    factorsLoaded: false,
    enrollment: null,
    resumeFactor: null,
    challenge: null,
    isLoading: false,
    isMutating: false,
    mutationOperation: null,
    error: null,
    ...overrides,
  })
}

export function deriveMfaState(input) {
  return {
    factors: Array.isArray(input.factors)
      ? input.factors.map(normalizeFactor).filter(Boolean)
      : [],
    factorsLoaded: input.factorsLoaded === true,
    enrollment: normalizeEnrollment(input.enrollment),
    resumeFactor: normalizeFactor(input.resumeFactor),
    challenge:
      typeof input.challenge?.factorId === 'string' &&
      typeof input.challenge?.challengeId === 'string'
        ? {
            factorId: input.challenge.factorId,
            challengeId: input.challenge.challengeId,
          }
        : null,
    isLoading: Boolean(input.isLoading),
    isMutating: Boolean(input.isMutating),
    mutationOperation: input.mutationOperation ?? null,
    error: input.error ?? null,
  }
}
