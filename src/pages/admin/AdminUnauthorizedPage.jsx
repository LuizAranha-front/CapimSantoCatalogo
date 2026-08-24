import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthFlow,
} from '../../domain/adminAuthFlow.js'
import './AdminAuthPages.css'

function AdminUnauthorizedPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [pageError, setPageError] = useState('')
  const lastDestinationRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)

  useEffect(() => {
    const destination = {
      [ADMIN_AUTH_FLOW.LOGIN]: '/admin/login',
      [ADMIN_AUTH_FLOW.ADMIN]: '/admin/products',
      [ADMIN_AUTH_FLOW.MFA_SETUP]: '/admin/mfa/setup',
      [ADMIN_AUTH_FLOW.MFA_CHALLENGE]: '/admin/mfa',
    }[flow]
    if (!destination || lastDestinationRef.current === destination) return
    lastDestinationRef.current = destination
    navigate(destination, { replace: true })
  }, [flow, navigate])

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
