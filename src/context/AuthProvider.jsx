import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  createInitialAuthState,
  createUnauthenticatedAuthState,
} from '../domain/authSessionState.js'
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
  const controllerRef = useRef(null)

  useEffect(() => {
    if (!authAvailable) {
      setAuthState(createInitialAuthState({ authAvailable: false, configError }))
      controllerRef.current = null
      return undefined
    }

    setAuthState(createInitialAuthState())
    let controller = null

    const startController = (resolvedRepository) => {
      controller = createAuthSessionController({
        repository: resolvedRepository,
        onChange: setAuthState,
      })
      controllerRef.current = controller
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
      controller?.stop()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [authAvailable, configError, repository, repositoryLoader])

  const signOut = useCallback(async () => {
    if (!controllerRef.current) return false
    await controllerRef.current.signOut()
    return true
  }, [])

  const value = useMemo(
    () => ({ ...authState, signOut }),
    [authState, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
