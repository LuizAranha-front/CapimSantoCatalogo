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

const TRANSIENT_REVALIDATION_CODES = new Set([
  'PGRST000',
  'PGRST001',
  'PGRST002',
  'PGRST003',
  'NETWORK_ERROR',
  'NETWORK_REQUEST_FAILED',
  'FETCH_ERROR',
  'TIMEOUT',
  'ETIMEDOUT',
  'ECONNRESET',
  'ECONNREFUSED',
])

function isTransientRevalidationError(error) {
  return error instanceof TypeError ||
    error?.technical?.name === 'TypeError' ||
    error?.technical?.name === 'AbortError' ||
    error?.technical?.status === 0 ||
    TRANSIENT_REVALIDATION_CODES.has(error?.code)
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
  let backgroundRevalidation = null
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
        adminAccessContext: null,
        isLoading: true,
        isReady: false,
        isConfigured: true,
        authAvailable: true,
        error: null,
      }),
    )

    try {
      const adminAccessContext = await repository.getAdminAccessContext()

      if (!isCurrent(requestGeneration, user.id)) return false

      publish(
        deriveAuthSessionState({
          user,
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

  const revalidateConfirmedAdmin = (session) => {
    const user = getSessionUser(session)
    if (!user) return applySession(null)
    if (!state.canAccessAdminUi || state.user?.id !== user.id) {
      return applySession(session)
    }
    if (backgroundRevalidation?.userId === user.id) {
      return backgroundRevalidation.promise
    }

    const preservedState = state
    const requestGeneration = ++generation
    publish({
      ...preservedState,
      user,
      isLoading: false,
      isReady: true,
      error: null,
      isRevalidating: true,
      revalidationError: null,
    })

    const promise = repository.getAdminAccessContext().then(
      (adminAccessContext) => {
        if (!isCurrent(requestGeneration, user.id)) return false
        publish({
          ...preservedState,
          user,
          adminAccessContext,
          isLoading: false,
          isReady: true,
          error: null,
          isRevalidating: false,
          revalidationError: null,
        })
        return true
      },
      (error) => {
        if (!isCurrent(requestGeneration, user.id)) return false
        if (isTransientRevalidationError(error)) {
          publish({
            ...preservedState,
            user,
            isLoading: false,
            isReady: true,
            error: null,
            isRevalidating: false,
            revalidationError: safeError(error, 'AUTH_REVALIDATION_FAILED'),
          })
          return false
        }
        publish({
          user,
          adminAccessContext: null,
          isLoading: false,
          isReady: true,
          isConfigured: true,
          authAvailable: true,
          error: safeError(error, 'AUTH_CONTEXT_LOAD_FAILED'),
          isRevalidating: false,
          revalidationError: null,
        })
        return false
      },
    ).finally(() => {
      if (backgroundRevalidation?.promise === promise) {
        backgroundRevalidation = null
      }
    })

    backgroundRevalidation = { userId: user.id, promise }
    return promise
  }

  const handleAuthChange = (event, session) => {
    if (event === 'SIGNED_OUT' || !getSessionUser(session)) {
      backgroundRevalidation = null
      void applySession(null)
      return
    }
    if (state.canAccessAdminUi && state.user?.id === session.user.id) {
      void revalidateConfirmedAdmin(session)
      return
    }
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
    backgroundRevalidation = null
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

    if (
      state.canAccessAdminUi &&
      backgroundRevalidation?.userId === state.user?.id
    ) {
      const applied = await backgroundRevalidation.promise
      finishMutation(requestMutationGeneration)
      return applied
    }

    const hadConfirmedAdmin = state.canAccessAdminUi
    const refreshGeneration = ++generation
    const currentUser = state.user
    const preservedState = state
    publish(hadConfirmedAdmin
      ? {
          ...preservedState,
          isLoading: false,
          isReady: true,
          error: null,
          isRevalidating: true,
          revalidationError: null,
        }
      : deriveAuthSessionState({
          user: currentUser,
          adminAccessContext: null,
          isLoading: true,
          isReady: false,
          isConfigured: true,
          authAvailable: true,
          error: null,
        }))

    try {
      const session = await repository.getSession()

      if (!isRunning || generation !== refreshGeneration) {
        finishMutation(requestMutationGeneration)
        return false
      }

      if (!getSessionUser(session)) {
        const applied = await applySession(null)
        finishMutation(requestMutationGeneration)
        return applied
      }
      const applied = hadConfirmedAdmin && session.user.id === currentUser?.id
        ? await revalidateConfirmedAdmin(session)
        : await applySession(session)
      finishMutation(requestMutationGeneration)
      return applied
    } catch (error) {
      if (isRunning && generation === refreshGeneration) {
        if (hadConfirmedAdmin && isTransientRevalidationError(error)) {
          publish({
            ...preservedState,
            isLoading: false,
            isReady: true,
            error: null,
            isRevalidating: false,
            revalidationError: safeError(error, 'AUTH_REVALIDATION_FAILED'),
          })
        } else {
          generation += 1
          publish(
            deriveAuthSessionState({
              user: currentUser,
              adminAccessContext: null,
              isLoading: false,
              isReady: true,
              isConfigured: true,
              authAvailable: true,
              error: safeError(error, 'AUTH_REFRESH_FAILED'),
            }),
          )
        }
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
