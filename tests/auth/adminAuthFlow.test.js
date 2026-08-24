import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_AUTH_FLOW,
  getAdminAuthFlow,
  getSafeTotpQrSource,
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

function authenticated(level = 'aal1', overrides = {}) {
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
    },
    ...overrides,
  })
}

const mfaState = (overrides = {}) => ({
  factors: [],
  factorsLoaded: true,
  isLoading: false,
  ...overrides,
})

test('sem sessão decide login', () => {
  assert.equal(getAdminAuthFlow(authState(), mfaState()), ADMIN_AUTH_FLOW.LOGIN)
})

test('Auth não configurado e erro ficam indisponíveis', () => {
  assert.equal(
    getAdminAuthFlow(authState({ authAvailable: false, isConfigured: false }), mfaState()),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', { error: { code: 'FAIL' } }), mfaState()),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
})

test('loading nunca concede acesso', () => {
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', {
      isLoading: true,
      isReady: false,
      canAccessAdminUi: true,
    }), mfaState()),
    ADMIN_AUTH_FLOW.LOADING,
  )
})

test('AAL1 aguarda factorsLoaded', () => {
  assert.equal(
    getAdminAuthFlow(authenticated(), mfaState({ factorsLoaded: false })),
    ADMIN_AUTH_FLOW.LOADING,
  )
})

test('erro ao carregar fatores permanece indisponível e fail-closed', () => {
  assert.equal(
    getAdminAuthFlow(authenticated(), mfaState({
      factorsLoaded: false,
      error: { code: 'LIST_FAILED' },
    })),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
})

test('AAL1 com TOTP verified decide challenge', () => {
  assert.equal(
    getAdminAuthFlow(authenticated(), mfaState({
      factors: [{ id: 'factor-1', factorType: 'totp', isVerified: true }],
    })),
    ADMIN_AUTH_FLOW.MFA_CHALLENGE,
  )
})

test('AAL1 sem verified decide setup', () => {
  assert.equal(getAdminAuthFlow(authenticated(), mfaState()), ADMIN_AUTH_FLOW.MFA_SETUP)
  assert.equal(
    getAdminAuthFlow(authenticated(), mfaState({
      factors: [{ id: 'pending', factorType: 'totp', isVerified: false }],
    })),
    ADMIN_AUTH_FLOW.MFA_SETUP,
  )
})

test('AAL2 admin ativo e consistente decide admin', () => {
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', { canAccessAdminUi: true }), mfaState()),
    ADMIN_AUTH_FLOW.ADMIN,
  )
})

test('AAL2 não-admin ou admin inativo decide unauthorized', () => {
  for (const context of [
    { isAdmin: false, isActive: false, role: null, currentAal: 'aal2', requiresMfa: false },
    { isAdmin: true, isActive: false, role: 'admin', currentAal: 'aal2', requiresMfa: false },
  ]) {
    assert.equal(
      getAdminAuthFlow(authenticated('aal2', { adminAccessContext: context }), mfaState()),
      ADMIN_AUTH_FLOW.UNAUTHORIZED,
    )
  }
})

test('contexto ausente ou AAL divergente permanece indisponível', () => {
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', { adminAccessContext: null }), mfaState()),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', {
      adminAccessContext: {
        isAdmin: true,
        isActive: true,
        role: 'admin',
        currentAal: 'aal1',
        requiresMfa: true,
      },
    }), mfaState()),
    ADMIN_AUTH_FLOW.UNAVAILABLE,
  )
})

test('verify isolado e dados sensíveis não fazem parte da decisão', () => {
  const base = authenticated('aal1')
  const expected = getAdminAuthFlow(base, mfaState())
  assert.equal(
    getAdminAuthFlow(
      { ...base, verifySucceeded: true, password: 'synthetic-password' },
      { ...mfaState(), totpCode: '123456' },
    ),
    expected,
  )
  assert.equal(getAdminAuthFlow.length, 2)
})

test('QR aceita somente data URL SVG ou PNG prevista', () => {
  assert.equal(
    getSafeTotpQrSource('data:image/svg+xml;charset=utf-8,synthetic-svg'),
    'data:image/svg+xml;charset=utf-8,synthetic-svg',
  )
  assert.equal(
    getSafeTotpQrSource('data:image/png;base64,c3ludGhldGlj'),
    'data:image/png;base64,c3ludGhldGlj',
  )

  for (const unsafe of [
    'https://example.test/qr.png',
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
