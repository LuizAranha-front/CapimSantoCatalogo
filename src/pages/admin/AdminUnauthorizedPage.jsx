import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSafeAdminReturnPath,
} from '../../domain/adminAuthFlow.js'
import './AdminAuthPages.css'

function AdminUnauthorizedPage() {
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [pageError, setPageError] = useState('')
  const lastDestinationRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)
  const adminReturnTo = getSafeAdminReturnPath(location.state?.adminReturnTo)

  useEffect(() => {
    const destination = getAdminAuthDestination(flow, adminReturnTo)
    const navigationKey = destination && `${destination}|${adminReturnTo}`
    if (!destination || lastDestinationRef.current === navigationKey) return
    lastDestinationRef.current = navigationKey
    navigate(destination, { replace: true, state: { adminReturnTo } })
  }, [adminReturnTo, flow, navigate])

  const handleLogout = async () => {
    setPageError('')
    try {
      await auth.signOut()
    } catch {
      setPageError('Não foi possível encerrar a sessão.')
    }
  }

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <h1>Acesso administrativo indisponível</h1>
        <p>A conta atual não possui acesso administrativo disponível.</p>
        {pageError && <p className="admin-auth-error" role="alert">{pageError}</p>}
        <button
          className="admin-auth-primary"
          type="button"
          disabled={auth.isMutating || !auth.isAuthenticated}
          onClick={handleLogout}
        >
          {auth.mutationOperation === 'sign_out' ? 'Saindo...' : 'Sair'}
        </button>
      </section>
    </main>
  )
}

export default AdminUnauthorizedPage
