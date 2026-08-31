import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuthComposition } from '../../src/composition/createAuthComposition.js'
import {
  createInitialAuthState,
  createUnauthenticatedAuthState,
  deriveAuthSessionState,
} from '../../src/domain/authSessionState.js'

function authenticatedState({ isAdmin = true, isActive = true, role, error = null } = {}) {
  return deriveAuthSessionState({
    user: { id: 'user-1', email: 'admin@example.test' },
    adminAccessContext: {
      isAdmin,
      isActive,
      role: role === undefined ? (isAdmin ? 'admin' : null) : role,
    },
    isLoading: false,
    isReady: true,
    isConfigured: true,
    authAvailable: true,
    error,
  })
}

test('estado inicial configurado está carregando e fail-closed', () => {
  const state = createInitialAuthState()
  assert.equal(state.isLoading, true)
  assert.equal(state.isReady, false)
  assert.equal(state.isAuthenticated, false)
  assert.equal(state.canAccessAdminUi, false)
  assert.equal(state.isMutating, false)
  assert.equal(state.isRevalidating, false)
  assert.equal(state.revalidationError, null)
})

test('Auth sem configuração fica indisponível sem criar repository', () => {
  const composition = createAuthComposition({})
  const state = createInitialAuthState(composition)

  assert.equal(composition.repository, null)
  assert.equal(state.authAvailable, false)
  assert.equal(state.isConfigured, false)
  assert.equal(state.isReady, true)
  assert.equal(state.canAccessAdminUi, false)
  assert.equal(state.error.code, 'AUTH_NOT_CONFIGURED')
})

test('canAccessAdminUi exige configuração e hidratação completas', () => {
  const state = authenticatedState()

  assert.equal(
    deriveAuthSessionState({ ...state, isConfigured: false }).canAccessAdminUi,
    false,
  )
  assert.equal(
    deriveAuthSessionState({ ...state, isReady: false }).canAccessAdminUi,
    false,
  )
  assert.equal(
    deriveAuthSessionState({ ...state, isLoading: true }).canAccessAdminUi,
    false,
  )
})

test('estado sem sessão fica ready e não autenticado', () => {
  const state = createUnauthenticatedAuthState()
  assert.equal(state.isReady, true)
  assert.equal(state.isLoading, false)
  assert.equal(state.isAuthenticated, false)
  assert.equal(state.adminAccessContext, null)
})

test('admin ativo possui acesso derivado somente do contexto', () => {
  const state = authenticatedState()
  assert.equal(state.isAuthenticated, true)
  assert.equal(state.isAdmin, true)
  assert.equal(state.isAdminActive, true)
  assert.equal(state.canAccessAdminUi, true)
})

test('revalidation e erro não bloqueante não removem acesso administrativo confirmado', () => {
  const revalidating = deriveAuthSessionState({
    ...authenticatedState(),
    isRevalidating: true,
  })
  assert.equal(revalidating.canAccessAdminUi, true)
  assert.equal(revalidating.isRevalidating, true)

  const transientFailure = deriveAuthSessionState({
    ...authenticatedState(),
    revalidationError: { code: 'PGRST000', message: 'safe' },
  })
  assert.equal(transientFailure.canAccessAdminUi, true)
  assert.equal(transientFailure.error, null)
})

test('não-admin, admin inativo e role inválida permanecem fail-closed', () => {
  assert.equal(authenticatedState({ isAdmin: false }).canAccessAdminUi, false)
  assert.equal(authenticatedState({ isActive: false }).canAccessAdminUi, false)
  assert.equal(authenticatedState({ role: 'editor' }).canAccessAdminUi, false)
})

test('erro de contexto ou contexto ausente remove acesso', () => {
  assert.equal(
    authenticatedState({ error: { code: 'CONTEXT_FAILED' } }).canAccessAdminUi,
    false,
  )

  const withoutContext = deriveAuthSessionState({
    ...authenticatedState(),
    adminAccessContext: null,
  })
  assert.equal(withoutContext.adminAccessContext, null)
  assert.equal(withoutContext.canAccessAdminUi, false)
})

test('estado público allowlisted não preserva sessão bruta ou tokens', () => {
  const state = deriveAuthSessionState({
    user: {
      id: 'user-1',
      email: 'admin@example.test',
      access_token: 'synthetic-access-token',
      refresh_token: 'synthetic-refresh-token',
    },
    session: { raw: true },
    access_token: 'synthetic-access-token',
    refresh_token: 'synthetic-refresh-token',
    adminAccessContext: null,
    isLoading: false,
    isReady: true,
    isConfigured: true,
    authAvailable: true,
    error: null,
  })
  const serialized = JSON.stringify(state)

  assert.equal(Object.hasOwn(state, 'session'), false)
  assert.equal(Object.hasOwn(state, 'access_token'), false)
  assert.equal(Object.hasOwn(state, 'refresh_token'), false)
  assert.doesNotMatch(serialized, /synthetic-(access|refresh)-token/)
})

test('estado público não expõe campos legados de segundo fator', () => {
  const state = authenticatedState()
  const legacyFields = ['mfa', 'assuranceLevel', 'isAal2', 'requiresMfa', 'currentAal']

  for (const field of legacyFields) {
    assert.equal(Object.hasOwn(state, field), false)
    assert.equal(Object.hasOwn(state.adminAccessContext, field), false)
  }
})
