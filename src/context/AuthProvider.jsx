import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createInitialAuthState,
  createUnauthenticatedAuthState,
} from '../domain/authSessionState.js'
import { createInitialMfaState } from '../domain/authMfaState.js'
import { createAuthMfaController } from '../services/authMfaController.js'
import { createAuthSessionController } from '../services/authSessionController.js'
import { AuthContext } from './AuthContext.jsx'

export function AuthProvider({
  children,
  repository,
  repositoryLoader,
  authAvailable,
  configError,
}) {
  const [authState, setAuthState] = useState(() =>
    createInitialAuthState({ authAvailable, configError }),
  )
  const [mfaState, setMfaState] = useState(createInitialMfaState)
  const controllerRef = useRef(null)
  const mfaControllerRef = useRef(null)

  useEffect(() => {
    if (!authAvailable) {
      setAuthState(createInitialAuthState({ authAvailable: false, configError }))
      setMfaState(createInitialMfaState())
      controllerRef.current = null
      mfaControllerRef.current = null
      return undefined
    }

    setAuthState(createInitialAuthState())
    setMfaState(createInitialMfaState())
    let controller = null
    let mfaController = null

    const startController = (resolvedRepository) => {
      mfaController = createAuthMfaController({
        repository: resolvedRepository,
        getAuthState: () => controller?.getState() ?? createInitialAuthState(),
        refreshAuthState: () => controller.refreshAuthState(),
        onChange: setMfaState,
      })
      controller = createAuthSessionController({
        repository: resolvedRepository,
        onChange: (nextAuthState) => {
          setAuthState(nextAuthState)
          mfaController.handleAuthStateChange(nextAuthState)
        },
      })
      controllerRef.current = controller
      mfaControllerRef.current = mfaController
      mfaController.start()
      controller.start()
    }

    if (repository) {
      startController(repository)
    } else if (!repositoryLoader) {
      setAuthState(
        createUnauthenticatedAuthState({
          error: {
            code: 'AUTH_INFRASTRUCTURE_UNAVAILABLE',
            message: 'A infraestrutura de autenticação está indisponível.',
          },
        }),
      )
    }

    const stopLoading = repositoryLoader?.subscribe({
      onReady: startController,
      onError: () => {
        setAuthState(
          createUnauthenticatedAuthState({
            error: {
              code: 'AUTH_INFRASTRUCTURE_LOAD_FAILED',
              message: 'Não foi possível carregar a infraestrutura de autenticação.',
            },
          }),
        )
      },
    })

    return () => {
      stopLoading?.()
      mfaController?.stop()
      controller?.stop()
      if (controllerRef.current === controller) controllerRef.current = null
      if (mfaControllerRef.current === mfaController) mfaControllerRef.current = null
    }
  }, [authAvailable, configError, repository, repositoryLoader])

  const signIn = useCallback(async (email, password) => {
    if (!controllerRef.current) return false
    return controllerRef.current.signIn(email, password)
  }, [])

  const signOut = useCallback(async () => {
    if (!controllerRef.current) return false
    await controllerRef.current.signOut()
    return true
  }, [])

  const refreshAuthState = useCallback(async () => {
    if (!controllerRef.current) return false
    return controllerRef.current.refreshAuthState()
  }, [])

  const loadMfaFactors = useCallback(async () => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.loadMfaFactors()
  }, [])

  const beginTotpEnrollment = useCallback(async () => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.beginTotpEnrollment()
  }, [])

  const resumeIncompleteTotpFactor = useCallback((factorId) => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.resumeIncompleteTotpFactor(factorId)
  }, [])

  const removeIncompleteTotpFactor = useCallback(async (factorId) => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.removeIncompleteTotpFactor(factorId)
  }, [])

  const beginTotpChallenge = useCallback(async (factorId) => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.beginTotpChallenge(factorId)
  }, [])

  const verifyTotp = useCallback(async (code) => {
    if (!mfaControllerRef.current) return false
    return mfaControllerRef.current.verifyTotp(code)
  }, [])

  const clearMfaFlow = useCallback(() => {
    mfaControllerRef.current?.clearMfaFlow()
  }, [])

  const value = useMemo(
    () => ({
      ...authState,
      mfa: mfaState,
      signIn,
      signOut,
      refreshAuthState,
      loadMfaFactors,
      beginTotpEnrollment,
      resumeIncompleteTotpFactor,
      removeIncompleteTotpFactor,
      beginTotpChallenge,
      verifyTotp,
      clearMfaFlow,
    }),
    [
      authState,
      beginTotpChallenge,
      beginTotpEnrollment,
      resumeIncompleteTotpFactor,
      removeIncompleteTotpFactor,
      clearMfaFlow,
      loadMfaFactors,
      mfaState,
      refreshAuthState,
      signIn,
      signOut,
      verifyTotp,
    ],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
