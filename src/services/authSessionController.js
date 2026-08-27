import {
  createInitialAuthState,
  createUnauthenticatedAuthState,
  deriveAuthSessionState,
} from '../domain/authSessionState.js'

function safeError(error, fallbackCode) {
  return {
    code: typeof error?.code === 'string' ? error.code : fallbackCode,
    message: 'Não foi possível atualizar o estado de autenticação.',
  }
}

function getSessionUser(session) {
  return session?.user && typeof session.user.id === 'string'
    ? { id: session.user.id, email: session.user.email ?? null }
    : null
}

function createOperationError(code, message) {
  const error = new Error(message)
  error.name = 'AuthOperationError'
  error.code = code
  return error
}

export function createAuthSessionController({ repository, onChange }) {
  if (!repository || typeof onChange !== 'function') {
    throw new TypeError('Repository e callback de estado são obrigatórios.')
  }

  let state = createInitialAuthState()
  let generation = 0
  let mutationGeneration = 0
  let isRunning = false
  let unsubscribe = null
  let mutationState = {
    isMutating: false,
    mutationOperation: null,
    mutationError: null,
  }

  const publish = (nextState) => {
    if (!isRunning) return
    state = deriveAuthSessionState({ ...nextState, ...mutationState })
    onChange(state)
  }

  const beginMutation = (operation) => {
    if (!isRunning || mutationState.isMutating) return null

    const requestMutationGeneration = ++mutationGeneration
    mutationState = {
      isMutating: true,
      mutationOperation: operation,
      mutationError: null,
    }
    publish(state)
    return requestMutationGeneration
  }

  const finishMutation = (requestMutationGeneration, error = null) => {
    if (!isRunning || mutationGeneration !== requestMutationGeneration) return

    mutationState = {
      isMutating: false,
      mutationOperation: null,
      mutationError: error ? safeError(error, 'AUTH_MUTATION_FAILED') : null,
    }
    publish(state)
  }

  const isCurrent = (requestGeneration, userId) =>
    isRunning &&
    generation === requestGeneration &&
    state.user?.id === userId

  const applySession = async (session) => {
    const requestGeneration = ++generation
    const user = getSessionUser(session)

    if (!user) {
      publish(createUnauthenticatedAuthState())
      return true
    }

    publish(
      deriveAuthSessionState({
        user,
        assuranceLevel: null,
        adminAccessContext: null,
        isLoading: true,
        isReady: false,
        isConfigured: true,
        authAvailable: true,
        error: null,
      }),
    )

    try {
      const [assuranceLevel, adminAccessContext] = await Promise.all([
        repository.getAssuranceLevel().catch(() => null),
        repository.getAdminAccessContext(),
      ])

      if (!isCurrent(requestGeneration, user.id)) return false

      publish(
        deriveAuthSessionState({
          user,
          assuranceLevel,
          adminAccessContext,
          isLoading: false,
          isReady: true,
          isConfigured: true,
          authAvailable: true,
          error: null,
        }),
      )
      return true
    } catch (error) {
      if (!isCurrent(requestGeneration, user.id)) return false

      publish(
        deriveAuthSessionState({
          user,
          assuranceLevel: null,
          adminAccessContext: null,
          isLoading: false,
          isReady: true,
          isConfigured: true,
          authAvailable: true,
          error: safeError(error, 'AUTH_CONTEXT_LOAD_FAILED'),
        }),
      )
      return false
    }
  }

  const handleAuthChange = (_event, session) => {
    void applySession(session)
  }

  const start = () => {
    if (isRunning) return

    isRunning = true
    generation += 1
    publish(createInitialAuthState())
    const hydrationGeneration = generation

    try {
      unsubscribe = repository.subscribeToAuthChanges(handleAuthChange)
    } catch (error) {
      publish(
        createUnauthenticatedAuthState({
          error: safeError(error, 'AUTH_SUBSCRIPTION_FAILED'),
        }),
      )
      return
    }

    void repository.getSession().then(
      (session) => {
        if (!isRunning || generation !== hydrationGeneration) return
        void applySession(session)
      },
      (error) => {
        if (!isRunning || generation !== hydrationGeneration) return
        generation += 1
        publish(
          createUnauthenticatedAuthState({
            error: safeError(error, 'SESSION_READ_FAILED'),
          }),
        )
      },
    )
  }

  const stop = () => {
    if (!isRunning && !unsubscribe) return

    isRunning = false
    generation += 1
    mutationGeneration += 1
    mutationState = {
      isMutating: false,
      mutationOperation: null,
      mutationError: null,
    }
    const currentUnsubscribe = unsubscribe
    unsubscribe = null
    currentUnsubscribe?.()
  }

  const signIn = async (email, password) => {
    const normalizedEmail = typeof email === 'string' ? email.trim() : ''

    if (!normalizedEmail || typeof password !== 'string' || password.length === 0) {
      const error = createOperationError(
        'INVALID_SIGN_IN_INPUT',
        'E-mail e senha são obrigatórios.',
      )
      mutationState = {
        isMutating: false,
        mutationOperation: null,
        mutationError: safeError(error, error.code),
      }
      publish(state)
      throw error
    }

    const requestMutationGeneration = beginMutation('sign_in')

    if (requestMutationGeneration === null) {
      throw createOperationError(
        'AUTH_MUTATION_IN_PROGRESS',
        'Outra operação de autenticação está em andamento.',
      )
    }

    generation += 1
    publish(createUnauthenticatedAuthState())

    try {
      await repository.signIn(normalizedEmail, password)
      finishMutation(requestMutationGeneration)
      return true
    } catch (error) {
      finishMutation(requestMutationGeneration, error)
      throw error
    }
  }

  const signOut = async () => {
    const requestMutationGeneration = beginMutation('sign_out')

    if (requestMutationGeneration === null) {
      throw createOperationError(
        'AUTH_MUTATION_IN_PROGRESS',
        'Outra operação de autenticação está em andamento.',
      )
    }

    generation += 1
    publish(createUnauthenticatedAuthState({ isLoading: true, isReady: false }))

    try {
      await repository.signOut()
      generation += 1
      publish(createUnauthenticatedAuthState())
      finishMutation(requestMutationGeneration)
    } catch (error) {
      generation += 1
      publish(
        createUnauthenticatedAuthState({
          error: safeError(error, 'SIGN_OUT_FAILED'),
        }),
      )
      finishMutation(requestMutationGeneration, error)
      throw error
    }
  }

  const refreshAuthState = async () => {
    const requestMutationGeneration = beginMutation('refresh_auth_state')

    if (requestMutationGeneration === null) {
      throw createOperationError(
        'AUTH_MUTATION_IN_PROGRESS',
        'Outra operação de autenticação está em andamento.',
      )
    }

    const refreshGeneration = ++generation
    const currentUser = state.user
    publish(
      deriveAuthSessionState({
        user: currentUser,
        assuranceLevel: null,
        adminAccessContext: null,
        isLoading: true,
        isReady: false,
        isConfigured: true,
        authAvailable: true,
        error: null,
      }),
    )

    try {
      const session = await repository.getSession()

      if (!isRunning || generation !== refreshGeneration) {
        finishMutation(requestMutationGeneration)
        return false
      }

      const applied = await applySession(session)
      finishMutation(requestMutationGeneration)
      return applied
    } catch (error) {
      if (isRunning && generation === refreshGeneration) {
        generation += 1
        publish(
          deriveAuthSessionState({
            user: currentUser,
            assuranceLevel: null,
            adminAccessContext: null,
            isLoading: false,
            isReady: true,
            isConfigured: true,
            authAvailable: true,
            error: safeError(error, 'AUTH_REFRESH_FAILED'),
          }),
        )
      }
      finishMutation(requestMutationGeneration, error)
      throw error
    }
  }

  return {
    start,
    stop,
    signIn,
    signOut,
    refreshAuthState,
    getState: () => state,
  }
}
