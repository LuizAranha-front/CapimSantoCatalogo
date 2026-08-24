import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthFlow,
} from '../../domain/adminAuthFlow.js'
import './AdminAuthPages.css'

const DESTINATIONS = {
  [ADMIN_AUTH_FLOW.ADMIN]: '/admin/products',
  [ADMIN_AUTH_FLOW.MFA_SETUP]: '/admin/mfa/setup',
  [ADMIN_AUTH_FLOW.MFA_CHALLENGE]: '/admin/mfa',
  [ADMIN_AUTH_FLOW.UNAUTHORIZED]: '/admin/unauthorized',
}

function AdminLoginPage() {
  const auth = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [formError, setFormError] = useState('')
  const factorsRequestUserRef = useRef(null)
  const lastDestinationRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)

  useEffect(() => {
    const userId = auth.user?.id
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
    void auth.loadMfaFactors().catch(() => {
      setFormError('Não foi possível verificar os fatores de autenticação.')
    })
  }, [auth])

  useEffect(() => {
    const destination = DESTINATIONS[flow]
    if (!destination || lastDestinationRef.current === destination) return
    lastDestinationRef.current = destination
    navigate(destination, { replace: true })
  }, [flow, navigate])

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (auth.isMutating) return

    setFormError('')
    try {
      await auth.signIn(email, password)
    } catch {
      setFormError('Não foi possível entrar com as credenciais informadas.')
    } finally {
      setPassword('')
    }
  }

  if (flow === ADMIN_AUTH_FLOW.UNAVAILABLE) {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card" role="status">
          <h1>Acesso administrativo indisponível</h1>
          <p>A autenticação administrativa não está habilitada neste ambiente.</p>
        </section>
      </main>
    )
  }

  if (flow === ADMIN_AUTH_FLOW.LOADING) {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card" role="status">
          <h1>Verificando acesso</h1>
          <p>Aguarde enquanto confirmamos a sessão e os fatores de autenticação.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <p className="admin-auth-eyebrow">Capim Santo</p>
        <h1>Login administrativo</h1>
        <p>Entre com suas credenciais para continuar.</p>

        <form className="admin-auth-form" method="post" onSubmit={handleSubmit}>
          <label htmlFor="admin-login-email">E-mail</label>
          <input
            id="admin-login-email"
            type="email"
            autoComplete="email"
            value={email}
            disabled={auth.isMutating}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <label htmlFor="admin-login-password">Senha</label>
          <input
            id="admin-login-password"
            type="password"
            autoComplete="current-password"
            value={password}
            disabled={auth.isMutating}
            onChange={(event) => setPassword(event.target.value)}
            aria-describedby={formError ? 'admin-login-error' : undefined}
            required
          />

          {(formError || auth.mutationError) && (
            <p id="admin-login-error" className="admin-auth-error" role="alert">
              {formError || 'Não foi possível concluir o login.'}
            </p>
          )}

          <button className="admin-auth-primary" type="submit" disabled={auth.isMutating}>
            {auth.mutationOperation === 'sign_in' ? 'Entrando...' : 'Entrar'}
          </button>
        </form>
      </section>
    </main>
  )
}

export default AdminLoginPage
