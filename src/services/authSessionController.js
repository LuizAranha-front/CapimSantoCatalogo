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

export function createAuthSessionController({ repository, onChange }) {
  if (!repository || typeof onChange !== 'function') {
    throw new TypeError('Repository e callback de estado são obrigatórios.')
  }

  let state = createInitialAuthState()
  let generation = 0
  let isRunning = false
  let unsubscribe = null

  const publish = (nextState) => {
    if (!isRunning) return
    state = nextState
    onChange(state)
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
      return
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
        repository.getAssuranceLevel(),
        repository.getAdminAccessContext(),
      ])

      if (!isCurrent(requestGeneration, user.id)) return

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
    } catch (error) {
      if (!isCurrent(requestGeneration, user.id)) return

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
    const currentUnsubscribe = unsubscribe
    unsubscribe = null
    currentUnsubscribe?.()
  }

  const signOut = async () => {
    generation += 1
    publish(createUnauthenticatedAuthState({ isLoading: true, isReady: false }))

    try {
      await repository.signOut()
      generation += 1
      publish(createUnauthenticatedAuthState())
    } catch (error) {
      generation += 1
      publish(
        createUnauthenticatedAuthState({
          error: safeError(error, 'SIGN_OUT_FAILED'),
        }),
      )
      throw error
    }
  }

  return {
    start,
    stop,
    signOut,
    getState: () => state,
  }
}
