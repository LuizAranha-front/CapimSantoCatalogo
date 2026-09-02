import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_AUTH_FLOW,
  DEFAULT_ADMIN_RETURN_PATH,
  getAdminAuthDestination,
  getAdminAuthFlow,
  getSafeAdminReturnPath,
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
    adminAccessContext: null,
    canAccessAdminUi: false,
    ...overrides,
  }
}

function authenticated({ context = {}, ...overrides } = {}) {
  return authState({
    isAuthenticated: true,
    user: { id: 'user-1', email: 'admin@example.test' },
    adminAccessContext: {
      isAdmin: true,
      isActive: true,
      role: 'admin',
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

test('admin ativo decide ADMIN somente pelo contexto administrativo', () => {
  assert.equal(getAdminAuthFlow(authenticated()), ADMIN_AUTH_FLOW.ADMIN)
})

test('admin confirmado permanece ADMIN durante revalidation não bloqueante', () => {
  assert.equal(
    getAdminAuthFlow(authenticated({
      isRevalidating: true,
      revalidationError: { code: 'PGRST000', message: 'safe' },
    })),
    ADMIN_AUTH_FLOW.ADMIN,
  )
})

test('return path aceita somente as rotas administrativas aprovadas', () => {
  for (const safePath of [
    '/admin/products', '/admin/products/new', '/admin/products/5',
    '/admin/orders', '/admin/orders/1', '/admin/orders/999',
  ]) {
    assert.equal(getSafeAdminReturnPath(safePath), safePath)
  }
})

test('return path preserva somente query allowlisted de pedidos', () => {
  assert.equal(
    getSafeAdminReturnPath('/admin/orders?view=history&status=cancelled&from=2026-09-01&page=2&token=secret'),
    '/admin/orders?view=history&status=cancelled&from=2026-09-01&page=2',
  )
  assert.equal(
    getSafeAdminReturnPath('/admin/orders/5?view=active&to=2026-09-02&page=1'),
    '/admin/orders/5?view=active&to=2026-09-02&page=1',
  )
  assert.equal(getSafeAdminReturnPath('/admin/products?token=secret'), '/admin/products')
})

test('return path rejeita rotas MFA, URLs externas e formatos inválidos', () => {
  for (const unsafePath of [
    '/admin/mfa', '/admin/mfa/setup', '/admin/products/0', '/admin/products/abc',
    '/admin/products/5/extra', '/admin/orders/0', '/admin/orders/-1', '/admin/orders/foo',
    '/admin/orders/1/extra', '/admin/login', 'https://evil.example', '//evil.example',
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

test('dados isolados de verify não concedem acesso sem sessão', () => {
  assert.equal(
    getAdminAuthFlow(authState({ verifySucceeded: true, canAccessAdminUi: true })),
    ADMIN_AUTH_FLOW.LOGIN,
  )
})
