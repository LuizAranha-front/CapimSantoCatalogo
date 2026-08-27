import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuthComposition } from '../../src/composition/createAuthComposition.js'
import {
  createInitialAuthState,
  createUnauthenticatedAuthState,
  deriveAuthSessionState,
} from '../../src/domain/authSessionState.js'

function authenticatedState({
  level = 'aal1',
  contextLevel = level,
  isAdmin = true,
  isActive = true,
  requiresMfa = level !== 'aal2',
  error = null,
} = {}) {
  return deriveAuthSessionState({
    user: { id: 'user-1', email: 'admin@example.test' },
    assuranceLevel: { currentLevel: level, nextLevel: level },
    adminAccessContext: {
      isAdmin,
      isActive,
      role: isAdmin ? 'admin' : null,
      currentAal: contextLevel,
      requiresMfa,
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
  assert.equal(state.mutationOperation, null)
  assert.equal(state.mutationError, null)
})

test('Auth sem configuração fica indisponível sem criar repository', () => {
  const composition = createAuthComposition({})
  const state = createInitialAuthState(composition)

  assert.equal(composition.repository, null)
  assert.equal(state.authAvailable, false)
  assert.equal(state.isConfigured, false)
  assert.equal(state.isReady, true)
  assert.equal(state.isAuthenticated, false)
  assert.equal(state.canAccessAdminUi, false)
  assert.deepEqual(state.error, {
    code: 'AUTH_NOT_CONFIGURED',
    message: 'A autenticação não está configurada neste ambiente.',
  })
})

test('canAccessAdminUi exige configuração mesmo com Auth disponível', () => {
  const state = authenticatedState()
  const notConfigured = deriveAuthSessionState({ ...state, isConfigured: false })

  assert.equal(notConfigured.authAvailable, true)
  assert.equal(notConfigured.canAccessAdminUi, false)
})

test('estado sem sessão fica ready e não autenticado', () => {
  const state = createUnauthenticatedAuthState()
  assert.equal(state.isReady, true)
  assert.equal(state.isLoading, false)
  assert.equal(state.isAuthenticated, false)
  assert.equal(state.adminAccessContext, null)
})

test('admin ativo AAL1 acessa UI sem requisito MFA', () => {
  const state = authenticatedState({ level: 'aal1' })
  assert.equal(state.isAdminActive, true)
  assert.equal(state.isAal2, false)
  assert.equal(state.requiresMfa, true)
  assert.equal(state.canAccessAdminUi, true)
})

test('admin ativo AAL2 possui acesso derivado de UI', () => {
  const state = authenticatedState({ level: 'aal2' })
  assert.equal(state.isAuthenticated, true)
  assert.equal(state.isAdminActive, true)
  assert.equal(state.isAal2, true)
  assert.equal(state.canAccessAdminUi, true)
})

test('não-admin e admin inativo permanecem fail-closed', () => {
  assert.equal(authenticatedState({ isAdmin: false }).canAccessAdminUi, false)
  assert.equal(authenticatedState({ isActive: false }).canAccessAdminUi, false)
})

test('role administrativa inválida permanece fail-closed', () => {
  const state = authenticatedState()
  const invalidRole = deriveAuthSessionState({
    ...state,
    adminAccessContext: { ...state.adminAccessContext, role: 'editor' },
  })

  assert.equal(invalidRole.isAdmin, false)
  assert.equal(invalidRole.canAccessAdminUi, false)
})

test('assuranceLevel ausente e requiresMfa não bloqueiam admin ativo', () => {
  const state = authenticatedState({ level: 'aal1', requiresMfa: true })
  const withoutAssurance = deriveAuthSessionState({ ...state, assuranceLevel: null })

  assert.equal(withoutAssurance.isAal2, false)
  assert.equal(withoutAssurance.requiresMfa, true)
  assert.equal(withoutAssurance.canAccessAdminUi, true)
})

test('erro de contexto remove acesso e contexto ausente não é inventado', () => {
  const state = authenticatedState({
    level: 'aal2',
    error: { code: 'CONTEXT_FAILED', message: 'Falha segura.' },
  })
  assert.equal(state.canAccessAdminUi, false)

  const withoutContext = deriveAuthSessionState({
    ...state,
    adminAccessContext: null,
    error: null,
  })
  assert.equal(withoutContext.adminAccessContext, null)
  assert.equal(withoutContext.canAccessAdminUi, false)
})

test('divergência entre AAL do SDK e contexto não bloqueia admin ativo', () => {
  const state = authenticatedState({ level: 'aal2', contextLevel: 'aal1' })
  assert.equal(state.isAal2, false)
  assert.equal(state.canAccessAdminUi, true)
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
    assuranceLevel: null,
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
