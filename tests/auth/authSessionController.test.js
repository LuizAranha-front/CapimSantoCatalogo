import assert from 'node:assert/strict'
import test from 'node:test'
import { createAuthSessionController } from '../../src/services/authSessionController.js'
import { ADMIN_AUTH_FLOW, getAdminAuthFlow } from '../../src/domain/adminAuthFlow.js'

const sessionFor = (id) => ({
  user: { id, email: `${id}@example.test` },
  expiresAt: 123,
  access_token: 'synthetic-access-token',
  refresh_token: 'synthetic-refresh-token',
})

const activeAdminContext = () => ({
  isAdmin: true,
  isActive: true,
  role: 'admin',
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

test('hydration autenticada carrega contexto administrativo', async () => {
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

test('SIGNED_OUT limpa imediatamente contexto e invalida request pendente', async () => {
  const context = deferred()
  const fake = createRepository({ session: null })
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

  context.resolve(activeAdminContext())
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  controller.stop()
})

test('resultado stale do usuário A não sobrescreve usuário B', async () => {
  const contextA = deferred()
  const contextB = deferred()
  const contextQueue = [contextA.promise, contextB.promise]
  const fake = createRepository()
  fake.repository.getAdminAccessContext = () => contextQueue.shift()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  fake.emit('SIGNED_IN', sessionFor('user-a'))
  fake.emit('USER_UPDATED', sessionFor('user-b'))
  contextB.resolve(activeAdminContext())
  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().canAccessAdminUi, true)

  contextA.resolve(activeAdminContext())
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().user.id, 'user-b')
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('TOKEN_REFRESHED revalida o contexto administrativo', async () => {
  const contextQueue = [activeAdminContext(), activeAdminContext()]
  const fake = createRepository()
  fake.repository.getAdminAccessContext = async () => contextQueue.shift()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)

  fake.emit('SIGNED_IN', sessionFor('user-1'))
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  await waitFor(() => controller.getState().isReady && !controller.getState().isLoading)
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('signOut preserva estado confirmado até a resposta', async () => {
  const signOutResult = deferred()
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.signOut = () => signOutResult.promise
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)

  const pending = controller.signOut()
  assert.equal(controller.getState().user.id, 'user-1')
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(controller.getState().isMutating, true)
  assert.equal(controller.getState().mutationOperation, 'sign_out')
  signOutResult.resolve()
  await pending
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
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

test('SIGNED_IN posterior ao login reavalia o contexto', async () => {
  const fake = createRepository({
    adminAccessContext: activeAdminContext(),
  })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)
  await controller.signIn('admin@example.test', 'synthetic-password')

  fake.emit('SIGNED_IN', sessionFor('user-1'))
  await waitFor(() => controller.getState().isReady && controller.getState().isAuthenticated)
  assert.equal(controller.getState().isAdminActive, true)
  assert.equal(controller.getState().canAccessAdminUi, true)
  controller.stop()
})

test('refreshAuthState de admin confirmado preserva rota durante recarga do contexto', async () => {
  const fake = createRepository({
    session: sessionFor('user-1'),
    adminAccessContext: activeAdminContext(),
  })
  fake.repository.getAdminAccessContext = async () => activeAdminContext()
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().isReady)
  assert.equal(controller.getState().canAccessAdminUi, true)

  const pending = controller.refreshAuthState()
  assert.equal(controller.getState().isMutating, true)
  assert.equal(controller.getState().isRevalidating, true)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(getAdminAuthFlow(controller.getState()), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(await pending, true)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(controller.getState().isMutating, false)
  controller.stop()
})

test('refresh com erro estrutural limpa autorização anterior e permanece fail-closed', async () => {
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

test('TOKEN_REFRESHED mantém ADMIN e formulário dirty durante revalidation', async () => {
  const revalidation = deferred()
  let contextCalls = 0
  let routeUnmounted = false
  let trackRoute = false
  let localFieldValue = 'Hibisco'
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAdminAccessContext = () => {
    contextCalls += 1
    return contextCalls === 1 ? Promise.resolve(activeAdminContext()) : revalidation.promise
  }
  const controller = createAuthSessionController({
    repository: fake.repository,
    onChange(state) {
      if (trackRoute && getAdminAuthFlow(state) !== ADMIN_AUTH_FLOW.ADMIN) {
        routeUnmounted = true
      }
    },
  })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  localFieldValue = 'Hibisco teste temporário'
  trackRoute = true

  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  assert.equal(controller.getState().isRevalidating, true)
  assert.equal(controller.getState().isLoading, false)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(getAdminAuthFlow(controller.getState()), ADMIN_AUTH_FLOW.ADMIN)
  assert.equal(localFieldValue, 'Hibisco teste temporário')
  assert.equal(routeUnmounted, false)

  revalidation.resolve(activeAdminContext())
  await waitFor(() => !controller.getState().isRevalidating)
  assert.equal(localFieldValue, 'Hibisco teste temporário')
  assert.equal(routeUnmounted, false)
  controller.stop()
})

test('acesso revogado confirmado muda ADMIN para UNAUTHORIZED', async () => {
  const revalidation = deferred()
  let contextCalls = 0
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAdminAccessContext = () => {
    contextCalls += 1
    return contextCalls === 1 ? Promise.resolve(activeAdminContext()) : revalidation.promise
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  revalidation.resolve({ isAdmin: true, isActive: false, role: 'admin' })
  await waitFor(() => !controller.getState().isRevalidating)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(getAdminAuthFlow(controller.getState()), ADMIN_AUTH_FLOW.UNAUTHORIZED)
  controller.stop()
})

test('falha de transporte em background preserva contexto ADMIN e registra erro não bloqueante', async () => {
  let contextCalls = 0
  const confirmedContext = activeAdminContext()
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAdminAccessContext = async () => {
    contextCalls += 1
    if (contextCalls === 1) return confirmedContext
    throw Object.assign(new Error('network detail'), { code: 'PGRST000' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  await waitFor(() => controller.getState().revalidationError)
  assert.deepEqual(controller.getState().adminAccessContext, confirmedContext)
  assert.equal(controller.getState().error, null)
  assert.equal(controller.getState().revalidationError.code, 'PGRST000')
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(getAdminAuthFlow(controller.getState()), ADMIN_AUTH_FLOW.ADMIN)
  controller.stop()
})

test('getSession confirma ausência real e remove ADMIN imediatamente', async () => {
  const missingSession = deferred()
  const fake = createRepository({ session: sessionFor('user-1') })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.repository.getSession = () => missingSession.promise
  const pending = controller.refreshAuthState()
  assert.equal(controller.getState().canAccessAdminUi, true)
  missingSession.resolve(null)
  assert.equal(await pending, true)
  assert.equal(controller.getState().user, null)
  assert.equal(controller.getState().adminAccessContext, null)
  assert.equal(controller.getState().canAccessAdminUi, false)
  assert.equal(getAdminAuthFlow(controller.getState()), ADMIN_AUTH_FLOW.LOGIN)
  controller.stop()
})

test('timeout ao ler sessão durante refresh preserva ADMIN confirmado', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  const confirmedContext = controller.getState().adminAccessContext
  fake.repository.getSession = async () => {
    throw Object.assign(new Error('timeout detail'), {
      code: 'SESSION_READ_FAILED',
      technical: { name: 'AbortError', status: 0 },
    })
  }
  await assert.rejects(controller.refreshAuthState(), /timeout detail/)
  assert.deepEqual(controller.getState().adminAccessContext, confirmedContext)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(controller.getState().revalidationError.code, 'SESSION_READ_FAILED')
  controller.stop()
})

test('eventos duplicados reutilizam uma única revalidation em andamento', async () => {
  const revalidation = deferred()
  let contextCalls = 0
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.getAdminAccessContext = () => {
    contextCalls += 1
    return contextCalls === 1 ? Promise.resolve(activeAdminContext()) : revalidation.promise
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  fake.emit('INITIAL_SESSION', sessionFor('user-1'))
  fake.emit('SIGNED_IN', sessionFor('user-1'))
  assert.equal(contextCalls, 2)
  revalidation.resolve(activeAdminContext())
  await waitFor(() => !controller.getState().isRevalidating)
  assert.equal(contextCalls, 2)
  controller.stop()
})

test('refreshAuthState reutiliza revalidation de evento sem deixá-la stale', async () => {
  const revalidation = deferred()
  let contextCalls = 0
  let sessionCalls = 0
  const fake = createRepository({ session: sessionFor('user-1') })
  const originalGetSession = fake.repository.getSession
  fake.repository.getSession = async () => {
    sessionCalls += 1
    return originalGetSession()
  }
  fake.repository.getAdminAccessContext = () => {
    contextCalls += 1
    return contextCalls === 1 ? Promise.resolve(activeAdminContext()) : revalidation.promise
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)
  fake.emit('TOKEN_REFRESHED', sessionFor('user-1'))
  const explicitRefresh = controller.refreshAuthState()
  assert.equal(controller.getState().isRevalidating, true)
  assert.equal(contextCalls, 2)
  assert.equal(sessionCalls, 1)
  revalidation.resolve(activeAdminContext())
  assert.equal(await explicitRefresh, true)
  assert.equal(controller.getState().isRevalidating, false)
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(contextCalls, 2)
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

test('erro de signOut preserva contexto administrativo confirmado', async () => {
  const fake = createRepository({ session: sessionFor('user-1') })
  fake.repository.signOut = async () => {
    throw Object.assign(new Error('synthetic signout failure'), { code: 'SIGN_OUT_FAILED' })
  }
  const controller = createAuthSessionController({ repository: fake.repository, onChange() {} })
  controller.start()
  await waitFor(() => controller.getState().canAccessAdminUi)

  await assert.rejects(controller.signOut(), /synthetic signout failure/)
  assert.equal(controller.getState().user.id, 'user-1')
  assert.equal(controller.getState().adminAccessContext.role, 'admin')
  assert.equal(controller.getState().canAccessAdminUi, true)
  assert.equal(controller.getState().isMutating, false)
  assert.equal(controller.getState().mutationError.code, 'SIGN_OUT_FAILED')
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
