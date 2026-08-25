import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSingleUnverifiedTotpFactor,
  getSafeAdminReturnPath,
  getSafeTotpQrSource,
} from '../../domain/adminAuthFlow.js'
import './AdminAuthPages.css'
import { resumeIncompleteTotpConfiguration } from './adminMfaSetupActions.js'

function AdminMfaSetupPage() {
  const auth = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [pageError, setPageError] = useState('')
  const factorLoadStartedRef = useRef(false)
  const lastDestinationRef = useRef(null)
  const flow = getAdminAuthFlow(auth, auth.mfa)
  const adminReturnTo = getSafeAdminReturnPath(location.state?.adminReturnTo)
  const enrollment = auth.mfa.enrollment
  const resumeFactor = auth.mfa.resumeFactor
  const incompleteTotpFactor = getSingleUnverifiedTotpFactor(auth.mfa)
  const canBeginEnrollment =
    auth.isAuthenticated &&
    auth.mfa.factorsLoaded &&
    !auth.mfa.error &&
    !auth.mfa.isMutating &&
    auth.mfa.factors.length === 0
  const qrSource = getSafeTotpQrSource(enrollment?.setup?.qrCode)
  const activeFactorId = enrollment?.factor.id ?? resumeFactor?.id
  const clearMfaFlow = auth.clearMfaFlow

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
      !auth.mfa.isMutating &&
      !auth.mfa.error &&
      !factorLoadStartedRef.current
    ) {
      factorLoadStartedRef.current = true
      void auth.loadMfaFactors()
        .then(() => setPageError(''))
        .catch(() => {
          setPageError('Não foi possível verificar os fatores de autenticação.')
        })
    }
  }, [auth])

  useEffect(() => {
    const destination = getAdminAuthDestination(flow, adminReturnTo)
    const navigationKey = destination && `${destination}|${adminReturnTo}`
    if (!destination || lastDestinationRef.current === navigationKey) return
    lastDestinationRef.current = navigationKey
    navigate(destination, { replace: true, state: { adminReturnTo } })
  }, [adminReturnTo, flow, navigate])

  const beginEnrollment = async () => {
    if (auth.mfa.isMutating || !canBeginEnrollment) return
    setPageError('')
    try {
      await auth.beginTotpEnrollment()
    } catch {
      setPageError('Não foi possível iniciar a configuração do autenticador.')
    }
  }

  const resumeIncompleteConfiguration = () => {
    if (auth.mfa.isMutating || !incompleteTotpFactor) return
    try {
      resumeIncompleteTotpConfiguration({
        auth,
        factor: incompleteTotpFactor,
        clearCode: () => setCode(''),
        clearError: () => setPageError(''),
      })
    } catch {
      setPageError('Não foi possível retomar a configuração incompleta.')
    }
  }

  const removeIncompleteConfiguration = async () => {
    if (auth.mfa.isMutating || !incompleteTotpFactor) return
    setPageError('')
    try {
      await auth.removeIncompleteTotpFactor(incompleteTotpFactor.id)
    } catch {
      setPageError('Não foi possível remover a configuração incompleta.')
    }
  }

  const handleVerify = async (event) => {
    event.preventDefault()
    if (auth.mfa.isMutating || !activeFactorId) return
    setPageError('')
    try {
      await auth.beginTotpChallenge(activeFactorId)
      await auth.verifyTotp(code)
    } catch {
      setPageError(
        'Não foi possível confirmar o código. Aguarde um novo código no autenticador e tente novamente.',
      )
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
          <p>Este ambiente não está preparado para configurar autenticação em duas etapas.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-auth-page">
      <section className="admin-auth-card">
        <h1>Configurar autenticador</h1>
        <p>Use um aplicativo autenticador para adicionar a verificação em duas etapas.</p>

        {!enrollment && incompleteTotpFactor && (
          <div className="admin-auth-setup">
            <p className="admin-auth-notice" role="status">
              Existe uma configuração de autenticador incompleta. Remova-a antes de iniciar uma nova.
            </p>
            <button
              className="admin-auth-primary"
              type="button"
              disabled={auth.mfa.isMutating}
              onClick={resumeIncompleteConfiguration}
            >
              Retomar configuração
            </button>
            <button
              type="button"
              disabled={auth.mfa.isMutating}
              onClick={removeIncompleteConfiguration}
            >
              {auth.mfa.mutationOperation === 'remove_incomplete_totp'
                ? 'Removendo...'
                : 'Remover configuração incompleta'}
            </button>
          </div>
        )}

        {!enrollment && !incompleteTotpFactor && (
          <>
            {(!auth.mfa.factorsLoaded || auth.mfa.error) && (
              <p className="admin-auth-notice" role="status">
                A configuração permanece indisponível enquanto os fatores de autenticação não forem confirmados.
              </p>
            )}
            <button
              className="admin-auth-primary"
              type="button"
              disabled={flow === ADMIN_AUTH_FLOW.LOADING || !canBeginEnrollment}
              onClick={beginEnrollment}
            >
              {auth.mfa.mutationOperation === 'enroll_totp'
                ? 'Iniciando...'
                : 'Configurar autenticador'}
            </button>
          </>
        )}

        {(enrollment || resumeFactor) && (
          <div className="admin-auth-setup">
            {enrollment && qrSource ? (
              <img className="admin-auth-qr" src={qrSource} alt="QR code para configurar o autenticador" />
            ) : enrollment ? (
              <p className="admin-auth-notice" role="status">
                O QR code não está disponível em um formato seguro.
              </p>
            ) : (
              <p className="admin-auth-notice" role="status">
                Use o fator já cadastrado no aplicativo autenticador para continuar.
              </p>
            )}

            <form className="admin-auth-form" onSubmit={handleVerify}>
              <label htmlFor="admin-mfa-setup-code">Código do autenticador</label>
              <input
                id="admin-mfa-setup-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                value={code}
                disabled={auth.mfa.isMutating}
                onChange={(event) => setCode(event.target.value)}
                aria-describedby={pageError ? 'admin-mfa-setup-error' : undefined}
                required
              />
              <button className="admin-auth-primary" type="submit" disabled={auth.mfa.isMutating}>
                {auth.mfa.mutationOperation === 'verify_totp' ? 'Confirmando...' : 'Confirmar código'}
              </button>
            </form>
          </div>
        )}

        {(pageError || auth.mfa.error) && (
          <p id="admin-mfa-setup-error" className="admin-auth-error" role="alert">
            {pageError || 'Não foi possível concluir a verificação.'}
          </p>
        )}

        <div className="admin-auth-secondary-actions">
          <button type="button" onClick={() => { setCode(''); clearMfaFlow(); navigate('/') }}>
            Cancelar
          </button>
          <button type="button" disabled={auth.isMutating} onClick={handleLogout}>
            Sair
          </button>
        </div>
      </section>
    </main>
  )
}

export default AdminMfaSetupPage
