import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_AUTH_FLOW,
  DEFAULT_ADMIN_RETURN_PATH,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSingleUnverifiedTotpFactor,
  getSafeAdminReturnPath,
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

test('hydration incompleta permanece loading sem redirect prematuro', () => {
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', {
      isLoading: false,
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

test('erro MFA recuperável mantém setup visível', () => {
  assert.equal(
    getAdminAuthFlow(
      authenticated(),
      mfaState({
        factorsLoaded: true,
        error: { code: 'mfa_verification_failed', kind: 'recoverable' },
      }),
    ),
    ADMIN_AUTH_FLOW.MFA_SETUP,
  )
})

test('erro MFA bloqueante continua indisponível', () => {
  assert.equal(
    getAdminAuthFlow(
      authenticated(),
      mfaState({
        factorsLoaded: true,
        error: { code: 'MFA_REVALIDATION_FAILED', kind: 'blocking' },
      }),
    ),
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

test('canAccessAdminUi isolado não ignora AAL ou contexto incoerente', () => {
  assert.equal(
    getAdminAuthFlow(authenticated('aal1', { canAccessAdminUi: true }), mfaState()),
    ADMIN_AUTH_FLOW.MFA_SETUP,
  )
  assert.equal(
    getAdminAuthFlow(authenticated('aal2', {
      canAccessAdminUi: true,
      adminAccessContext: {
        isAdmin: false,
        isActive: true,
        role: null,
        currentAal: 'aal2',
        requiresMfa: false,
      },
    }), mfaState()),
    ADMIN_AUTH_FLOW.UNAUTHORIZED,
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

test('return path aceita somente as três formas administrativas aprovadas', () => {
  for (const safePath of [
    '/admin/products',
    '/admin/products/new',
    '/admin/products/5',
  ]) {
    assert.equal(getSafeAdminReturnPath(safePath), safePath)
  }
})

test('return path rejeita IDs inválidos, segmentos extras e rotas não aprovadas', () => {
  for (const unsafePath of [
    '/admin/products/0005',
    '/admin/products/0',
    '/admin/products/-1',
    '/admin/products/abc',
    '/admin/products/5/extra',
    '/',
    '/admin/login',
    '/admin/mfa',
    '/admin/mfa/setup',
    '/admin/unauthorized',
    '/admin/anything',
    '/admin/products?next=https://evil.example',
    '/admin/products#fragment',
  ]) {
    assert.equal(getSafeAdminReturnPath(unsafePath), DEFAULT_ADMIN_RETURN_PATH)
  }
})

test('return path rejeita protocolos, URL externa e protocol-relative', () => {
  for (const unsafePath of [
    'https://evil.example',
    'http://evil.example',
    '//evil.example',
    'javascript:alert(1)',
    'data:text/html,evil',
    'blob:evil',
    'admin/products/5',
    undefined,
    null,
  ]) {
    assert.equal(getSafeAdminReturnPath(unsafePath), DEFAULT_ADMIN_RETURN_PATH)
  }
})

test('somente fluxo ADMIN pode usar o return path validado', () => {
  const returnPath = '/admin/products/5'

  assert.equal(
    getAdminAuthDestination(ADMIN_AUTH_FLOW.ADMIN, returnPath),
    returnPath,
  )
  assert.equal(
    getAdminAuthDestination(ADMIN_AUTH_FLOW.LOGIN, returnPath),
    '/admin/login',
  )
  assert.equal(
    getAdminAuthDestination(ADMIN_AUTH_FLOW.MFA_SETUP, returnPath),
    '/admin/mfa/setup',
  )
  assert.equal(
    getAdminAuthDestination(ADMIN_AUTH_FLOW.MFA_CHALLENGE, returnPath),
    '/admin/mfa',
  )
  assert.equal(
    getAdminAuthDestination(ADMIN_AUTH_FLOW.UNAUTHORIZED, returnPath),
    '/admin/unauthorized',
  )
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.LOADING, returnPath), null)
  assert.equal(getAdminAuthDestination(ADMIN_AUTH_FLOW.UNAVAILABLE, returnPath), null)
})

test('signIn ou verify isolados e snapshot antigo após signOut não concedem retorno', () => {
  const returnPath = '/admin/products/5'
  const signedOutSnapshot = authState({
    signInSucceeded: true,
    verifySucceeded: true,
    canAccessAdminUi: true,
  })
  const flow = getAdminAuthFlow(signedOutSnapshot, mfaState())

  assert.equal(flow, ADMIN_AUTH_FLOW.LOGIN)
  assert.equal(getAdminAuthDestination(flow, returnPath), '/admin/login')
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

test('retomada reconhece somente um único TOTP unverified', () => {
  const pending = { id: 'pending-factor', factorType: 'totp', status: 'unverified' }
  assert.equal(getSingleUnverifiedTotpFactor({ factors: [pending] }), pending)
  assert.equal(
    getSingleUnverifiedTotpFactor({
      factors: [{ id: 'verified-factor', factorType: 'totp', status: 'verified' }],
    }),
    null,
  )
  assert.equal(
    getSingleUnverifiedTotpFactor({
      factors: [{ id: 'phone-factor', factorType: 'phone', status: 'unverified' }],
    }),
    null,
  )
  assert.equal(getSingleUnverifiedTotpFactor({ factors: [pending, pending] }), null)
})
