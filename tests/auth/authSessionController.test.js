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
  const signInCalls = []

  const repository = {
    async getSession() {
      return session
    },
    async signIn(email, password) {
      signInCalls.push({ email, password })
      return { user: null, session: null }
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
      return { subscriptions, unsubscriptions, signOutCalls, signInCalls }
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

test('erro ao consultar assurance level preserva contexto e acesso administrativo', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAssuranceLevel = async () => {
    throw Object.assign(new Error('Falha'), { code: 'AAL_FAILED' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()

  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().error, null)
  assert.equal(controller.getState().assuranceLevel, null)
  assert.deepEqual(controller.getState().adminAccessContext, activeAdminContext())
  assert.equal(controller.getState().canAccessAdminUi, true)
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
  assert.equal(controller.getState().canAccessAdminUi, true)

  assuranceA.resolve({ currentLevel: 'aal2', nextLevel: 'aal2' })
  contextA.resolve(activeAdminContext('aal2'))
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('TOKEN_REFRESHED de AAL2 para AAL1 preserva acesso administrativo', async () => {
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
  assert.equal(controller.getState().canAccessAdminUi, true)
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
    signInCalls: [],
  })
})

test('divergência de AAL durante evento não bloqueia admin ativo', async () => {
  const fake = createRepository({
    session: sessionFor('user-1'),
    assuranceLevel: { currentLevel: 'aal2', nextLevel: 'aal2' },
    adminAccessContext: activeAdminContext('aal1'),
  })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  assert.equal(controller.getState().isAal2, false)
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('signIn normaliza email, preserva senha e não concede acesso diretamente', async () => {
  const signInResult = deferred()
  const fake = createRepository()
  fake.repository.signIn = (email, password) => {
    fake.metrics().signInCalls.push({ email, password })
    return signInResult.promise
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  const pending = controller.signIn('  admin@example.test  ', ' Password Unchanged ')
  assert.equal(controller.getState().isMutating, true)
  assert.equal(controller.getState().mutationOperation, 'sign_in')
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.deepEqual(fake.metrics().signInCalls, [{
    email: 'admin@example.test',
    password: ' Password Unchanged ',
  }])

  signInResult.resolve({ user: { id: 'user-1' }, session: sessionFor('user-1') })
  await pending
  assert.equal(controller.getState().isMutating, false)
  assert.equal(controller.getState().isAuthenticated, false)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.doesNotMatch(JSON.stringify(controller.getState()), /Password Unchanged/)
  controller.stop()
})

test('input ausente falha controladamente sem incluir senha no estado', async () => {
  const fake = createRepository()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  await assert.rejects(
    controller.signIn(' ', ''),
    (error) => error.code === 'INVALID_SIGN_IN_INPUT',
  )
  assert.equal(controller.getState().mutationError.code, 'INVALID_SIGN_IN_INPUT')
  assert.doesNotMatch(JSON.stringify(controller.getState()), /password|senha-vazia/i)
  controller.stop()
})

test('duplo signIn concorrente é rejeitado sem duplicar chamada', async () => {
  const signInResult = deferred()
  const fake = createRepository()
  let calls = 0
  fake.repository.signIn = () => {
    calls += 1
    return signInResult.promise
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  const first = controller.signIn('admin@example.test', 'synthetic-password')
  await assert.rejects(
    controller.signIn('admin@example.test', 'synthetic-password'),
    (error) => error.code === 'AUTH_MUTATION_IN_PROGRESS',
  )
  assert.equal(calls, 1)
  signInResult.resolve({})
  await first
  assert.equal(controller.getState().isMutating, false)
  controller.stop()
})

test('SIGNED_IN posterior ao login reavalia AAL1 e contexto', async () => {
  const fake = createRepository({
    assuranceLevel: { currentLevel: 'aal1', nextLevel: 'aal2' },
    adminAccessContext: activeAdminContext('aal1'),
  })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)
  await controller.signIn('admin@example.test', 'synthetic-password')

  fake.emit('SIGNED_IN', sessionFor('user-1'))
  await waitFor(() => controller.getState().isReady && controller.getState().isAuthenticated)
  assert.equal(controller.getState().assuranceLevel.currentLevel, 'aal1')
  assert.equal(controller.getState().isAdminActive, true)
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('refreshAuthState permanece fail-closed durante recarga do contexto', async () => {
  const fake = createRepository({
    session: sessionFor('user-1'),
    assuranceLevel: { currentLevel: 'aal1', nextLevel: 'aal2' },
    adminAccessContext: activeAdminContext('aal1'),
  })
  let level = 'aal1'
  fake.repository.getAssuranceLevel = async () => ({ currentLevel: level, nextLevel: 'aal2' })
  fake.repository.getAdminAccessContext = async () => activeAdminContext(level)
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().canAccessAdminUi, true)

  level = 'aal2'
  const pending = controller.refreshAuthState()
  assert.equal(controller.getState().isMutating, true)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(await pending, true)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(controller.getState().isMutating, false)
  controller.stop()
})

test('refresh com erro limpa autorização anterior e permanece fail-closed', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.repository.getSession = async () => {
    throw Object.assign(new Error('synthetic failure'), { code: 'REFRESH_FAILED' })
  }

  await assert.rejects(controller.refreshAuthState(), /synthetic failure/)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(controller.getState().isMutating, false)
  assert.equal(controller.getState().mutationError.code, 'REFRESH_FAILED')
  controller.stop()
})

test('mudança de usuário durante refresh descarta sessão antiga', async () => {
  const refreshSession = deferred()
  const fake = createRepository({ session: sessionFor('user-a') })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().user?.id === 'user-a' && controller.getState().isReady)
  fake.repository.getSession = () => refreshSession.promise

  const pending = controller.refreshAuthState()
  fake.emit('USER_UPDATED', sessionFor('user-b'))
  await waitFor(() => controller.getState().user?.id === 'user-b' && controller.getState().isReady)
  refreshSession.resolve(sessionFor('user-a'))

  assert.equal(await pending, false)
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().isMutating, false)
  controller.stop()
})

test('erro de signOut não restaura contexto administrativo anterior', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.signOut = async () => {
    throw Object.assign(new Error('synthetic signout failure'), { code: 'SIGN_OUT_FAILED' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)

  await assert.rejects(controller.signOut(), /synthetic signout failure/)
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(controller.getState().isMutating, false)
  controller.stop()
})

test('unmount durante signIn impede publicação tardia', async () => {
  const signInResult = deferred()
  const fake = createRepository()
  fake.repository.signIn = () => signInResult.promise
  let publications = 0
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange() {
      publications += 1
    },
  })
  controller.start()
  await waitFor(() => controller.getState().isReady)
  const pending = controller.signIn('admin@example.test', 'synthetic-password')
  controller.stop()
  const publicationsAtStop = publications
  signInResult.resolve({})
  await pending

  assert.equal(publications, publicationsAtStop)
  assert.equal(JSON.stringify(controller.getState()).includes('synthetic-password'), false)
})
