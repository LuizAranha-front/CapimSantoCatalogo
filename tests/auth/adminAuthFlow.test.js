import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_AUTH_FLOW,
  DEFAULT_ADMIN_RETURN_PATH,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSafeAdminReturnPath,
  getSafeTotpQrSource,
  getSingleUnverifiedTotpFactor,
} from '../../src/domain/adminAuthFlow.js'

function authState(overrides = {}) {
  return {
    authAvailable: true,
    isConfigured: true,
    isLoading: false,
    isReady: true,
    error: null,
    isAuthenticated: false,
    user: null,
    assuranceLevel: null,
    adminAccessContext: null,
    canAccessAdminUi: false,
    ...overrides,
  }
}

function authenticated({ level = 'aal1', context = {}, ...overrides } = {}) {
  return authState({
    isAuthenticated: true,
    user: { id: 'user-1', email: 'admin@example.test' },
    assuranceLevel: { currentLevel: level, nextLevel: level },
    adminAccessContext: {
      isAdmin: true,
      isActive: true,
      role: 'admin',
      currentAal: level,
      requiresMfa: level === 'aal1',
      ...context,
    },
    canAccessAdminUi: true,
    ...overrides,
  })
}

test('sem sessão decide LOGIN', () => {
  assert.equal(getAdminAuthFlow(authState()), ADMIN_AUTH_FLOW.LOGIN)
})

test('Auth indisponível ou com erro estrutural decide UNAVAILABLE', () => {
  assert.equal(
    getAdminAuthFlow(authState({ authAvailable: false, isConfigured: false })),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
  assert.equal(
    getAdminAuthFlow(authenticated({ error: { code: 'CONTEXT_FAILED' } })),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
})

test('hidratação incompleta permanece LOADING e fail-closed', () => {
  for (const state of [
    authenticated({ isLoading: true, isReady: false }),
    authenticated({ isLoading: false, isReady: false }),
  ]) {
    assert.equal(getAdminAuthFlow(state), ADMIN_AUTH_FLOW.LOADING)
  }
})

test('contexto administrativo ausente permanece UNAVAILABLE', () => {
  assert.equal(
    getAdminAuthFlow(authenticated({ adminAccessContext: null })),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
})

test('não-admin e admin inativo decidem UNAUTHORIZED', () => {
  for (const context of [
    { isAdmin: false, isActive: false, role: null },
    { isAdmin: true, isActive: false, role: 'admin' },
    { isAdmin: true, isActive: true, role: 'editor' },
  ]) {
    assert.equal(
      getAdminAuthFlow(authenticated({ context, canAccessAdminUi: false })),
      ADMIN_AUTH_FLOW.UNAUTHORIZED,
    )
  }
})

test('admin ativo AAL1 e AAL2 decidem ADMIN igualmente', () => {
  assert.equal(getAdminAuthFlow(authenticated({ level: 'aal1' })), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(getAdminAuthFlow(authenticated({ level: 'aal2' })), ADMIN_AUTH_FLOW.ADMIN)
})

test('requiresMfa e currentAal não participam da decisão', () => {
  for (const context of [
    { requiresMfa: true, currentAal: 'aal1' },
    { requiresMfa: false, currentAal: 'aal2' },
    { requiresMfa: true, currentAal: null },
  ]) {
    assert.equal(getAdminAuthFlow(authenticated({ context })), ADMIN_AUTH_FLOW.ADMIN)
  }
})

test('assuranceLevel ausente ou divergente não bloqueia admin ativo', () => {
  assert.equal(getAdminAuthFlow(authenticated({ assuranceLevel: null })), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(
    getAdminAuthFlow(authenticated({ level: 'aal2', context: { currentAal: 'aal1' } })),
    ADMIN_AUTH_FLOW.ADMIN,
  )
})

test('estado e erro MFA isolados não participam da decisão', () => {
  const auth = authenticated()
  assert.equal(getAdminAuthFlow(auth, { error: { kind: 'blocking' } }), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(getAdminAuthFlow(auth, { isLoading: true, factorsLoaded: false }), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(getAdminAuthFlow.length, 1)
})

test('return path aceita somente as rotas administrativas aprovadas', () => {
  for (const safePath of ['/admin/products', '/admin/products/new', '/admin/products/5']) {
    assert.equal(getSafeAdminReturnPath(safePath), safePath)
  }
})

test('return path rejeita rotas MFA, URLs externas e formatos inválidos', () => {
  for (const unsafePath of [
    '/admin/mfa', '/admin/mfa/setup', '/admin/products/0', '/admin/products/abc',
    '/admin/products/5/extra', '/admin/login', 'https://evil.example', '//evil.example',
    'javascript:alert(1)', 'admin/products/5', undefined, null,
  ]) {
    assert.equal(getSafeAdminReturnPath(unsafePath), DEFAULT_ADMIN_RETURN_PATH)
  }
})

test('destinos administrativos não incluem MFA', () => {
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.ADMIN, '/admin/products/5'), '/admin/products/5')
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.LOGIN), '/admin/login')
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.UNAUTHORIZED), '/admin/unauthorized')
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.LOADING), null)
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.UNAVAILABLE), null)
  assert.equal(Object.hasOwn(ADMIN_AUTH_FLOW, 'MFA_SETUP'), false)
  assert.equal(Object.hasOwn(ADMIN_AUTH_FLOW, 'MFA_CHALLENGE'), false)
})

test('snapshot antigo após signOut não concede retorno', () => {
  assert.equal(getAdminAuthFlow(authState({ canAccessAdminUi: true })), ADMIN_AUTH_FLOW.LOGIN)
})

test('helpers MFA temporários continuam validando QR e fator pendente', () => {
  assert.equal(
    getSafeTotpQrSource('data:image/svg+xml;charset=utf-8,synthetic-svg'),
    'data:image/svg+xml;charset=utf-8,synthetic-svg',
  )
  assert.equal(getSafeTotpQrSource('https://example.test/qr.png'), null)

  const pending = { id: 'synthetic-factor', factorType: 'totp', status: 'unverified' }
  assert.equal(getSingleUnverifiedTotpFactor({ factors: [pending] }), pending)
  assert.equal(getSingleUnverifiedTotpFactor({ factors: [pending, pending] }), null)
})

test('QR temporário ainda aceita PNG em data URL', () => {
  assert.equal(
    getSafeTotpQrSource('data:image/png;base64,c3ludGhldGlj'),
    'data:image/png;base64,c3ludGhldGlj',
  )
})

test('QR temporário rejeita protocolos e formatos não aprovados', () => {
  for (const unsafe of [
    'http://example.test/qr.png',
    'javascript:alert(1)',
    'blob:synthetic',
    'file:///qr.png',
    'data:text/html,synthetic',
    'data:image/jpeg;base64,c3ludGhldGlj',
  ]) {
    assert.equal(getSafeTotpQrSource(unsafe), null)
  }
})

test('retomada temporária rejeita fator verified e tipo diferente', () => {
  assert.equal(
    getSingleUnverifiedTotpFactor({
      factors: [{ id: 'verified', factorType: 'totp', status: 'verified' }],
    }),
    null,
  )
  assert.equal(
    getSingleUnverifiedTotpFactor({
      factors: [{ id: 'phone', factorType: 'phone', status: 'unverified' }],
    }),
    null,
  )
})

test('dados isolados de verify não concedem acesso sem sessão', () => {
  assert.equal(
    getAdminAuthFlow(authState({ verifySucceeded: true, canAccessAdminUi: true })),
    ADMIN_AUTH_FLOW.LOGIN,
  )
})
