import { createInitialMfaState, deriveMfaState } from '../domain/authMfaState.js'

function safeMfaError(error, fallbackCode, kind = 'blocking') {
  return {
    code: typeof error?.code === 'string' ? error.code : fallbackCode,
    message: 'Não foi possível concluir a operação MFA.',
    kind,
  }
}

function operationError(code, message) {
  const error = new Error(message)
  error.name = 'AuthMfaOperationError'
  error.code = code
  return error
}

const RECOVERABLE_MFA_ERROR_CODES = new Set([
  'mfa_challenge_expired',
  'mfa_verification_failed',
])

function classifyMfaError(error) {
  return RECOVERABLE_MFA_ERROR_CODES.has(error?.code)
    ? 'recoverable'
    : 'blocking'
}

export function createAuthMfaController({
  repository,
  getAuthState,
  refreshAuthState,
  onChange,
}) {
  if (
    !repository ||
    typeof getAuthState !== 'function' ||
    typeof refreshAuthState !== 'function' ||
    typeof onChange !== 'function'
  ) {
    throw new TypeError('Dependências do controller MFA são obrigatórias.')
  }

  let state = createInitialMfaState()
  let isRunning = false
  let generation = 0
  let currentUserId = null

  const publish = (nextState) => {
    if (!isRunning) return
    state = deriveMfaState(nextState)
    onChange(state)
  }

  const requireAuthenticatedUser = () => {
    const authState = getAuthState()
    const userId = authState?.isAuthenticated ? authState.user?.id : null

    if (typeof userId !== 'string') {
      throw operationError(
        'MFA_AUTH_REQUIRED',
        'Uma sessão autenticada é necessária para esta operação.',
      )
    }

    return userId
  }

  const beginOperation = (operation, { isLoading = false } = {}) => {
    if (state.isMutating) {
      throw operationError(
        'MFA_MUTATION_IN_PROGRESS',
        'Outra operação MFA está em andamento.',
      )
    }

    const userId = requireAuthenticatedUser()
    const operationGeneration = ++generation
    publish({
      ...state,
      isLoading,
      isMutating: true,
      mutationOperation: operation,
      error: null,
    })
    return { operationGeneration, userId }
  }

  const isCurrent = ({ operationGeneration, userId }) =>
    isRunning &&
    generation === operationGeneration &&
    getAuthState()?.user?.id === userId

  const failOperation = (operation, error, fallbackCode, kind = 'blocking') => {
    if (!isCurrent(operation)) return
    publish({
      ...state,
      isLoading: false,
      isMutating: false,
      mutationOperation: null,
      error: safeMfaError(error, fallbackCode, kind),
    })
  }

  const finishOperation = (operation, nextState) => {
    if (!isCurrent(operation)) return false
    publish({
      ...nextState,
      isLoading: false,
      isMutating: false,
      mutationOperation: null,
      error: null,
    })
    return true
  }

  const clearMfaFlow = ({ clearFactors = false } = {}) => {
    generation += 1
    publish(
      createInitialMfaState({
        factors: clearFactors ? [] : state.factors,
      }),
    )
  }

  const handleAuthStateChange = (authState) => {
    const nextUserId = authState?.isAuthenticated ? authState.user?.id ?? null : null

    if (nextUserId !== currentUserId) {
      currentUserId = nextUserId
      clearMfaFlow({ clearFactors: true })
    }
  }

  const start = () => {
    if (isRunning) return
    isRunning = true
    currentUserId = getAuthState()?.user?.id ?? null
    publish(createInitialMfaState())
  }

  const stop = () => {
    if (!isRunning) return
    isRunning = false
    generation += 1
    currentUserId = null
    state = createInitialMfaState()
  }

  const loadMfaFactors = async () => {
    let operation
    try {
      operation = beginOperation('load_factors', { isLoading: true })
      publish({ ...state, factorsLoaded: false, resumeFactor: null })
      const factors = await repository.listFactors()
      return finishOperation(operation, {
        ...state,
        factors,
        factorsLoaded: true,
        resumeFactor: null,
      })
    } catch (error) {
      if (operation) failOperation(operation, error, 'MFA_FACTORS_LOAD_FAILED')
      throw error
    }
  }

  const beginTotpEnrollment = async () => {
    const userId = requireAuthenticatedUser()

    if (
      currentUserId !== userId ||
      !state.factorsLoaded ||
      state.error ||
      state.isMutating ||
      state.factors.length > 0
    ) {
      throw operationError(
        'MFA_ENROLLMENT_BLOCKED',
        'Os fatores MFA atuais precisam ser verificados antes de um novo enrollment.',
      )
    }

    let operation
    try {
      operation = beginOperation('enroll_totp')
      publish({
        ...state,
        enrollment: null,
        resumeFactor: null,
        challenge: null,
        isMutating: true,
        mutationOperation: 'enroll_totp',
        error: null,
      })
      const enrollment = await repository.enrollTotp()
      return finishOperation(operation, { ...state, enrollment, challenge: null })
    } catch (error) {
      if (operation) failOperation(operation, error, 'MFA_ENROLLMENT_FAILED')
      throw error
    }
  }

  const resumeIncompleteTotpFactor = (factorId) => {
    const userId = requireAuthenticatedUser()
    const factor = state.factors.find((candidate) => candidate.id === factorId)

    if (
      currentUserId !== userId ||
      !state.factorsLoaded ||
      state.isMutating ||
      state.factors.length !== 1 ||
      !factor ||
      factor.factorType !== 'totp' ||
      factor.status !== 'unverified'
    ) {
      throw operationError(
        'MFA_FACTOR_NOT_RESUMABLE',
        'Somente uma configuração TOTP incompleta da sessão atual pode ser retomada.',
      )
    }

    publish({
      ...state,
      resumeFactor: factor,
      challenge: null,
      error: null,
    })
    return true
  }

  const removeIncompleteTotpFactor = async (factorId) => {
    requireAuthenticatedUser()
    const factor = state.factors.find((candidate) => candidate.id === factorId)

    if (
      !state.factorsLoaded ||
      !factor ||
      factor.factorType !== 'totp' ||
      factor.status !== 'unverified'
    ) {
      throw operationError(
        'MFA_FACTOR_NOT_REMOVABLE',
        'Somente uma configuração TOTP incompleta da sessão atual pode ser removida.',
      )
    }

    let operation
    try {
      operation = beginOperation('remove_incomplete_totp')
      await repository.unenrollFactor(factorId)

      if (!isCurrent(operation)) return false

      publish({
        ...state,
        enrollment: null,
        resumeFactor: null,
        challenge: null,
        factorsLoaded: false,
        isMutating: true,
        mutationOperation: 'remove_incomplete_totp',
        error: null,
      })

      const factors = await repository.listFactors()
      if (!isCurrent(operation)) return false

      return finishOperation(operation, {
        ...state,
        factors,
        factorsLoaded: true,
        enrollment: null,
        resumeFactor: null,
        challenge: null,
      })
    } catch (error) {
      if (operation) failOperation(operation, error, 'MFA_FACTOR_REMOVAL_FAILED')
      throw error
    }
  }

  const beginTotpChallenge = async (factorId) => {
    const isKnownFactor =
      state.factors.some((factor) => factor.id === factorId) ||
      state.enrollment?.factor.id === factorId ||
      state.resumeFactor?.id === factorId

    if (!isKnownFactor) {
      throw operationError(
        'MFA_FACTOR_NOT_AVAILABLE',
        'O fator MFA informado não está disponível neste fluxo.',
      )
    }

    let operation
    try {
      operation = beginOperation('challenge_totp')
      const challenge = await repository.challengeTotp(factorId)

      if (typeof challenge?.id !== 'string') {
        throw operationError(
          'INVALID_MFA_CHALLENGE',
          'O challenge MFA retornado é inválido.',
        )
      }

      return finishOperation(operation, {
        ...state,
        challenge: { factorId, challengeId: challenge.id },
      })
    } catch (error) {
      if (operation) {
        failOperation(
          operation,
          error,
          'MFA_CHALLENGE_FAILED',
          classifyMfaError(error),
        )
      }
      throw error
    }
  }

  const verifyTotp = async (code) => {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      throw operationError(
        'INVALID_TOTP_CODE',
        'Informe um código TOTP válido.',
      )
    }

    const challenge = state.challenge
    if (!challenge) {
      throw operationError(
        'MFA_CHALLENGE_REQUIRED',
        'Inicie um challenge MFA antes da verificação.',
      )
    }

    let operation
    let verifySucceeded = false
    try {
      operation = beginOperation('verify_totp')
      await repository.verifyTotp(
        challenge.factorId,
        challenge.challengeId,
        code,
      )
      verifySucceeded = true

      if (!isCurrent(operation)) return false

      publish({
        ...state,
        enrollment: null,
        resumeFactor: null,
        challenge: null,
        isMutating: true,
        mutationOperation: 'verify_totp',
        error: null,
      })

      const refreshed = await refreshAuthState()

      if (!isCurrent(operation)) return false

      const refreshedAuthState = getAuthState()
      const confirmedAal2 =
        refreshed === true &&
        refreshedAuthState?.assuranceLevel?.currentLevel === 'aal2' &&
        refreshedAuthState?.adminAccessContext?.currentAal === 'aal2'

      generation += 1
      publish(
        createInitialMfaState({
          error: confirmedAal2
            ? null
            : {
                code: 'MFA_REVALIDATION_FAILED',
                message: 'Não foi possível confirmar o novo nível de autenticação.',
                kind: 'blocking',
              },
        }),
      )
      return confirmedAal2
    } catch (error) {
      if (operation && verifySucceeded && isCurrent(operation)) {
        generation += 1
        publish(
          createInitialMfaState({
            error: {
              code: 'MFA_REVALIDATION_FAILED',
              message: 'Não foi possível confirmar o novo nível de autenticação.',
              kind: 'blocking',
            },
          }),
        )
      } else if (operation) {
        failOperation(
          operation,
          error,
          'MFA_VERIFY_FAILED',
          classifyMfaError(error),
        )
      }
      throw error
    }
  }

  return {
    start,
    stop,
    handleAuthStateChange,
    loadMfaFactors,
    beginTotpEnrollment,
    resumeIncompleteTotpFactor,
    removeIncompleteTotpFactor,
    beginTotpChallenge,
    verifyTotp,
    clearMfaFlow,
    getState: () => state,
  }
}
