import { useEffect, useRef } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSafeAdminReturnPath,
} from '../domain/adminAuthFlow.js'
import '../pages/admin/AdminAuthPages.css'

function AdminRouteGuard() {
  const auth = useAuth()
  const location = useLocation()
  const factorsRequestUserRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)
  const adminReturnTo = getSafeAdminReturnPath(location.pathname)

  useEffect(() => {
    const userId = auth.user?.id

    if (!auth.isAuthenticated || auth.assuranceLevel?.currentLevel !== 'aal1') {
      factorsRequestUserRef.current = null
    }

    const shouldLoadFactors =
      auth.isAuthenticated &&
      auth.isReady &&
      !auth.isLoading &&
      !auth.error &&
      auth.assuranceLevel?.currentLevel === 'aal1' &&
      !auth.mfa.factorsLoaded &&
      !auth.mfa.isLoading &&
      !auth.mfa.error &&
      factorsRequestUserRef.current !== userId

    if (!shouldLoadFactors) return

    factorsRequestUserRef.current = userId
    void auth.loadMfaFactors().catch(() => {})
  }, [auth])

  if (flow === ADMIN_AUTH_FLOW.LOADING) {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card" role="status">
          <h1>Verificando acesso</h1>
          <p>Aguarde enquanto confirmamos a autenticação administrativa.</p>
        </section>
      </main>
    )
  }

  if (flow === ADMIN_AUTH_FLOW.UNAVAILABLE) {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card" role="status">
          <h1>Acesso administrativo indisponível</h1>
          <p>A autenticação administrativa não está disponível neste ambiente.</p>
        </section>
      </main>
    )
  }

  if (flow === ADMIN_AUTH_FLOW.ADMIN) {
    return <Outlet />
  }

  const destination = getAdminAuthDestination(flow, adminReturnTo)

  return destination ? (
    <Navigate
      to={destination}
      replace
      state={{ adminReturnTo }}
    />
  ) : null
}

export default AdminRouteGuard
