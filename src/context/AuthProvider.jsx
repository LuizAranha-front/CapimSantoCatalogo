import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createInitialAuthState } from '../domain/authSessionState.js'
import { createAuthSessionController } from '../services/authSessionController.js'
import { AuthContext } from './AuthContext.jsx'

export function AuthProvider({
  children,
  repository,
  authAvailable,
  configError,
}) {
  const [authState, setAuthState] = useState(() =>
    createInitialAuthState({ authAvailable, configError }),
  )
  const controllerRef = useRef(null)

  useEffect(() => {
    if (!authAvailable || !repository) {
      setAuthState(createInitialAuthState({ authAvailable: false, configError }))
      controllerRef.current = null
      return undefined
    }

    const controller = createAuthSessionController({
      repository,
      onChange: setAuthState,
    })
    controllerRef.current = controller
    controller.start()

    return () => {
      controller.stop()
      if (controllerRef.current === controller) controllerRef.current = null
    }
  }, [authAvailable, configError, repository])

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
