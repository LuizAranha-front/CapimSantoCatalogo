import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSafeAdminReturnPath,
  getVerifiedTotpFactors,
} from '../../domain/adminAuthFlow.js'
import './AdminAuthPages.css'

function AdminMfaPage() {
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [selectedFactorId, setSelectedFactorId] = useState('')
  const [code, setCode] = useState('')
  const [pageError, setPageError] = useState('')
  const factorLoadStartedRef = useRef(false)
  const lastDestinationRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)
  const adminReturnTo = getSafeAdminReturnPath(location.state?.adminReturnTo)
  const clearMfaFlow = auth.clearMfaFlow
  const verifiedFactors = useMemo(
    () => getVerifiedTotpFactors(auth.mfa),
    [auth.mfa],
  )
  const effectiveFactorId =
    verifiedFactors.length === 1 ? verifiedFactors[0].id : selectedFactorId

  useEffect(() => () => clearMfaFlow(), [clearMfaFlow])

  useEffect(() => {
    if (auth.mfa.factorsLoaded || !auth.isAuthenticated) {
      factorLoadStartedRef.current = false
    }

    if (
      auth.isAuthenticated &&
      auth.assuranceLevel?.currentLevel === 'aal1' &&
      !auth.mfa.factorsLoaded &&
      !auth.mfa.isLoading &&
      !auth.mfa.error &&
      !factorLoadStartedRef.current
    ) {
      factorLoadStartedRef.current = true
      void auth.loadMfaFactors().catch(() => {
        setPageError('Não foi possível carregar os fatores de autenticação.')
      })
    }
  }, [auth])

  useEffect(() => {
    if (
      selectedFactorId &&
      !verifiedFactors.some((factor) => factor.id === selectedFactorId)
    ) {
      setSelectedFactorId('')
    }
  }, [selectedFactorId, verifiedFactors])

  useEffect(() => {
    const destination = getAdminAuthDestination(flow, adminReturnTo)
    const navigationKey = destination && `${destination}|${adminReturnTo}`
    if (!destination || lastDestinationRef.current === navigationKey) return
    lastDestinationRef.current = navigationKey
    navigate(destination, { replace: true, state: { adminReturnTo } })
  }, [adminReturnTo, flow, navigate])

  const handleVerify = async (event) => {
    event.preventDefault()
    if (auth.mfa.isMutating || !effectiveFactorId) return
    setPageError('')
    try {
      await auth.beginTotpChallenge(effectiveFactorId)
      await auth.verifyTotp(code)
    } catch {
      setPageError('Não foi possível confirmar o código informado.')
    } finally {
      setCode('')
    }
  }

  const handleLogout = async () => {
    setCode('')
    clearMfaFlow()
    try {
      await auth.signOut()
    } catch {
      setPageError('Não foi possível encerrar a sessão.')
    }
  }

  if (flow === ADMIN_AUTH_FLOW.UNAVAILABLE) {
    return (
      <main className="admin-auth-page">
        <section className="admin-auth-card" role="status">
          <h1>Autenticação indisponível</h1>
          <p>Não foi possível confirmar o fluxo de autenticação neste ambiente.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <h1>Verificação em duas etapas</h1>
        <p>Informe o código atual do seu aplicativo autenticador.</p>

        <form className="admin-auth-form" onSubmit={handleVerify}>
          {verifiedFactors.length > 1 && (
            <>
              <label htmlFor="admin-mfa-factor">Autenticador</label>
              <select
                id="admin-mfa-factor"
                value={selectedFactorId}
                disabled={auth.mfa.isMutating}
                onChange={(event) => setSelectedFactorId(event.target.value)}
                required
              >
                <option value="">Selecione um fator</option>
                {verifiedFactors.map((factor) => (
                  <option key={factor.id} value={factor.id}>
                    {factor.friendlyName || factor.id}
                  </option>
                ))}
              </select>
            </>
          )}

          <label htmlFor="admin-mfa-code">Código do autenticador</label>
          <input
            id="admin-mfa-code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            value={code}
            disabled={auth.mfa.isMutating || flow === ADMIN_AUTH_FLOW.LOADING}
            onChange={(event) => setCode(event.target.value)}
            aria-describedby={pageError ? 'admin-mfa-error' : undefined}
            required
          />

          {(pageError || auth.mfa.error) && (
            <p id="admin-mfa-error" className="admin-auth-error" role="alert">
              {pageError || 'Não foi possível concluir a verificação.'}
            </p>
          )}

          <button
            className="admin-auth-primary"
            type="submit"
            disabled={auth.mfa.isMutating || !effectiveFactorId || flow === ADMIN_AUTH_FLOW.LOADING}
          >
            {auth.mfa.mutationOperation === 'verify_totp' ? 'Confirmando...' : 'Confirmar código'}
          </button>
        </form>

        <div className="admin-auth-secondary-actions">
          <button type="button" disabled={auth.isMutating} onClick={handleLogout}>
            Sair
          </button>
        </div>
      </section>
    </main>
  )
}

export default AdminMfaPage
