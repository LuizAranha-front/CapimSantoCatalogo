import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuthSessionController } from '../../src/services/authSessionController.js'

const sessionFor = (id) => ({
  user: { id, email: `${id}@example.test` },
  expiresAt: 123,
  access_token: 'synthetic-access-token',
  refresh_token: 'synthetic-refresh-token',
})

const activeAdminContext = (currentAal = 'aal2') => ({
  isAdmin: true,
  isActive: true,
  role: 'admin',
  currentAal,
  requiresMfa: currentAal !== 'aal2',
})

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
  assert.fail('Condição assíncrona não foi atingida.')
}

function createRepository({
  session = null,
  assuranceLevel = { currentLevel: 'aal2', nextLevel: 'aal2' },
  adminAccessContext = activeAdminContext(),
} = {}) {
  let listener = null
  let subscriptions = 0
  let unsubscriptions = 0
  let signOutCalls = 0

  const repository = {
    async getSession() {
      return session
    },
    subscribeToAuthChanges(callback) {
      subscriptions += 1
      listener = callback
      let active = true
      return () => {
        if (!active) return
        active = false
        unsubscriptions += 1
      }
    },
    async getAssuranceLevel() {
      return assuranceLevel
    },
    async getAdminAccessContext() {
      return adminAccessContext
    },
    async signOut() {
      signOutCalls += 1
    },
  }

  return {
    repository,
    emit(event, nextSession) {
      listener?.(event, nextSession)
    },
    metrics() {
      return { subscriptions, unsubscriptions, signOutCalls }
    },
  }
}

test('hydration sem sessão publica ready não autenticado', async () => {
  const fake = createRepository()
  const states = []
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange: (state) => states.push(state),
  })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().isAuthenticated, false)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(states[0].isLoading, true)
  controller.stop()
})

test('hydration autenticada carrega AAL e contexto administrativo', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange() {},
  })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().user.id, 'user-1')
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.doesNotMatch(JSON.stringify(controller.getState()), /synthetic-(access|refresh)-token/)
  controller.stop()
})

test('erro ao consultar contexto administrativo é fail-closed', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAdminAccessContext = async () => {
    throw Object.assign(new Error('Falha'), { code: 'CONTEXT_FAILED' })
  }
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange() {},
  })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().error.code, 'CONTEXT_FAILED')
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('erro ao restaurar sessão termina ready e fail-closed', async () => {
  const fake = createRepository()
  fake.repository.getSession = async () => {
    throw Object.assign(new Error('Falha'), { code: 'SESSION_FAILED' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().error.code, 'SESSION_FAILED')
  assert.equal(controller.getState().isAuthenticated, false)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('erro ao consultar assurance level remove contexto e acesso', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAssuranceLevel = async () => {
    throw Object.assign(new Error('Falha'), { code: 'AAL_FAILED' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().error.code, 'AAL_FAILED')
  assert.equal(controller.getState().assuranceLevel, null)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('SIGNED_OUT limpa imediatamente contexto e invalida request pendente', async () => {
  const assurance = deferred()
  const context = deferred()
  const fake = createRepository({ session: null })
  fake.repository.getAssuranceLevel = () => assurance.promise
  fake.repository.getAdminAccessContext = () => context.promise
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange() {},
  })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  fake.emit('SIGNED_IN', sessionFor('user-1'))
  assert.equal(controller.getState().user.id, 'user-1')
  fake.emit('SIGNED_OUT', null)
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().adminAccessContext, null)

  assurance.resolve({ currentLevel: 'aal2', nextLevel: 'aal2' })
  context.resolve(activeAdminContext())
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('resultado stale do usuário A não sobrescreve usuário B', async () => {
  const assuranceA = deferred()
  const contextA = deferred()
  const assuranceB = deferred()
  const contextB = deferred()
  const assuranceQueue = [assuranceA.promise, assuranceB.promise]
  const contextQueue = [contextA.promise, contextB.promise]
  const fake = createRepository()
  fake.repository.getAssuranceLevel = () => assuranceQueue.shift()
  fake.repository.getAdminAccessContext = () => contextQueue.shift()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  fake.emit('SIGNED_IN', sessionFor('user-a'))
  fake.emit('USER_UPDATED', sessionFor('user-b'))
  assuranceB.resolve({ currentLevel: 'aal1', nextLevel: 'aal2' })
  contextB.resolve(activeAdminContext('aal1'))
  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().canAccessAdminUi, false)

  assuranceA.resolve({ currentLevel: 'aal2', nextLevel: 'aal2' })
  contextA.resolve(activeAdminContext('aal2'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('TOKEN_REFRESHED reavalia AAL2 para AAL1 e remove acesso', async () => {
  const assuranceQueue = [
    { currentLevel: 'aal2', nextLevel: 'aal2' },
    { currentLevel: 'aal1', nextLevel: 'aal2' },
  ]
  const contextQueue = [activeAdminContext('aal2'), activeAdminContext('aal1')]
  const fake = createRepository()
  fake.repository.getAssuranceLevel = async () => assuranceQueue.shift()
  fake.repository.getAdminAccessContext = async () => contextQueue.shift()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  fake.emit('SIGNED_IN', sessionFor('user-1'))
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  await waitFor(() => controller.getState().isReady && !controller.getState().isLoading)
  assert.equal(controller.getState().assuranceLevel.currentLevel, 'aal1')
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('signOut delega e limpa estado antes da resposta', async () => {
  const signOutResult = deferred()
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.signOut = () => signOutResult.promise
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)

  const pending = controller.signOut()
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  signOutResult.resolve()
  await pending
  assert.equal(controller.getState().isReady, true)
  controller.stop()
})

test('cleanup é idempotente e impede resultado posterior', async () => {
  const sessionResult = deferred()
  const fake = createRepository()
  fake.repository.getSession = () => sessionResult.promise
  let publications = 0
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange() {
      publications += 1
    },
  })
  controller.start()
  controller.stop()
  controller.stop()
  const publicationsAtStop = publications
  sessionResult.resolve(sessionFor('user-1'))
  await new Promise((resolve) => setTimeout(resolve, 0))

  assert.equal(publications, publicationsAtStop)
  assert.equal(fake.metrics().unsubscriptions, 1)
})

test('start/stop/start cria um listener por lifecycle sem deixar órfão', async () => {
  const fake = createRepository()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  controller.start()
  controller.stop()
  controller.start()
  await waitFor(() => controller.getState().isReady)
  controller.stop()

  assert.deepEqual(fake.metrics(), {
    subscriptions: 2,
    unsubscriptions: 2,
    signOutCalls: 0,
  })
})

test('divergência de AAL durante evento permanece fail-closed', async () => {
  const fake = createRepository({
    session: sessionFor('user-1'),
    assuranceLevel: { currentLevel: 'aal2', nextLevel: 'aal2' },
    adminAccessContext: activeAdminContext('aal1'),
  })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  assert.equal(controller.getState().isAal2, false)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})
