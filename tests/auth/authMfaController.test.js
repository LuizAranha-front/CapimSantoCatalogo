import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveAuthSessionState } from '../../src/domain/authSessionState.js'
import { createAuthMfaController } from '../../src/services/authMfaController.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function authStateFor(userId, {
  level = 'aal1',
  isAdmin = true,
  isActive = true,
} = {}) {
  if (!userId) {
    return deriveAuthSessionState({
      user: null,
      assuranceLevel: null,
      adminAccessContext: null,
      isLoading: false,
      isReady: true,
      isConfigured: true,
      authAvailable: true,
      error: null,
    })
  }

  return deriveAuthSessionState({
    user: { id: userId, email: `${userId}@example.test` },
    assuranceLevel: { currentLevel: level, nextLevel: level },
    adminAccessContext: {
      isAdmin,
      isActive,
      role: isAdmin ? 'admin' : null,
      currentAal: level,
      requiresMfa: level === 'aal1',
    },
    isLoading: false,
    isReady: true,
    isConfigured: true,
    authAvailable: true,
    error: null,
  })
}

function createHarness({ initialAuthState = authStateFor('user-a') } = {}) {
  let authState = initialAuthState
  let refreshCalls = 0
  const calls = []
  const repository = {
    async listFactors() {
      calls.push(['listFactors'])
      return [
        {
          id: 'verified-factor',
          friendlyName: 'Authenticator',
          factorType: 'totp',
          status: 'verified',
          createdAt: '2026-08-24T00:00:00Z',
          updatedAt: '2026-08-24T00:00:00Z',
          ignored: 'not-public',
        },
        {
          id: 'unverified-factor',
          friendlyName: 'Pending',
          factorType: 'totp',
          status: 'unverified',
        },
      ]
    },
    async enrollTotp() {
      calls.push(['enrollTotp'])
      return {
        factor: {
          id: 'enrollment-factor',
          factorType: 'totp',
          status: 'unverified',
        },
        totp: {
          qrCode: 'synthetic-qr',
          uri: 'otpauth://synthetic-only',
          secret: 'SYNTHETIC-TOTP-SECRET',
        },
      }
    },
    async challengeTotp(factorId) {
      calls.push(['challengeTotp', factorId])
      return { id: 'challenge-1' }
    },
    async verifyTotp(factorId, challengeId, code) {
      calls.push(['verifyTotp', factorId, challengeId, code])
      return { verified: true }
    },
    async unenrollFactor(factorId) {
      calls.push(['unenrollFactor', factorId])
    },
  }
  const states = []
  const controller = createAuthMfaController({
    repository,
    getAuthState: () => authState,
    refreshAuthState: async () => {
      refreshCalls += 1
      return true
    },
    onChange: (state) => states.push(state),
  })

  return {
    controller,
    repository,
    calls,
    states,
    getAuthState: () => authState,
    setAuthState(nextState) {
      authState = nextState
      controller.handleAuthStateChange(nextState)
    },
    getRefreshCalls: () => refreshCalls,
  }
}

async function prepareEmptyFactors(harness, controller = harness.controller) {
  harness.repository.listFactors = async () => {
    harness.calls.push(['listFactors'])
    return []
  }
  await controller.loadMfaFactors()
}

test('listar fatores e iniciar enrollment sem sessão são rejeitados', async () => {
  const harness = createHarness({ initialAuthState: authStateFor(null) })
  harness.controller.start()

  await assert.rejects(
    harness.controller.loadMfaFactors(),
    (error) => error.code === 'MFA_AUTH_REQUIRED',
  )
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_AUTH_REQUIRED',
  )
  assert.deepEqual(harness.calls, [])
  assert.deepEqual(harness.controller.getState().factors, [])
  harness.controller.stop()
})

test('fatores são allowlisted e distinguem verified de unverified', async () => {
  const harness = createHarness()
  harness.controller.start()
  assert.equal(harness.controller.getState().factorsLoaded, false)
  await harness.controller.loadMfaFactors()

  assert.equal(harness.controller.getState().factorsLoaded, true)
  assert.deepEqual(harness.controller.getState().factors.map((factor) => ({
    id: factor.id,
    isVerified: factor.isVerified,
  })), [
    { id: 'verified-factor', isVerified: true },
    { id: 'unverified-factor', isVerified: false },
  ])
  assert.equal(Object.hasOwn(harness.controller.getState().factors[0], 'ignored'), false)
  assert.equal(harness.getAuthState().assuranceLevel.currentLevel, 'aal1')
  assert.equal(harness.getAuthState().canAccessAdminUi, true)
  harness.controller.stop()
})

test('listagem vazia conclui factorsLoaded sem inventar fatores', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => []
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  assert.equal(harness.controller.getState().factorsLoaded, true)
  assert.deepEqual(harness.controller.getState().factors, [])
  harness.controller.stop()
})

test('erro de listagem mantém factorsLoaded false', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => {
    throw Object.assign(new Error('synthetic list failure'), { code: 'LIST_FAILED' })
  }
  harness.controller.start()
  await assert.rejects(harness.controller.loadMfaFactors())

  assert.equal(harness.controller.getState().factorsLoaded, false)
  assert.deepEqual(harness.controller.getState().factors, [])
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)
  harness.controller.stop()
})

test('reload vazio após erro limpa erro e libera enrollment explicitamente', async () => {
  const harness = createHarness()
  let shouldFail = true
  harness.repository.listFactors = async () => {
    harness.calls.push(['listFactors'])
    if (shouldFail) {
      throw Object.assign(new Error('synthetic list failure'), { code: 'LIST_FAILED' })
    }
    return []
  }
  harness.controller.start()
  await assert.rejects(harness.controller.loadMfaFactors())

  shouldFail = false
  await harness.controller.loadMfaFactors()
  assert.equal(harness.controller.getState().error, null)
  assert.equal(harness.controller.getState().factorsLoaded, true)
  assert.deepEqual(harness.controller.getState().factors, [])
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)

  await harness.controller.beginTotpEnrollment()
  assert.equal(harness.calls.filter(([name]) => name === 'enrollTotp').length, 1)
  harness.controller.stop()
})

test('troca de usuário e sign-out zeram factorsLoaded', async () => {
  const harness = createHarness()
  harness.controller.start()
  await harness.controller.loadMfaFactors()
  assert.equal(harness.controller.getState().factorsLoaded, true)

  harness.setAuthState(authStateFor('user-b'))
  assert.equal(harness.controller.getState().factorsLoaded, false)
  await harness.controller.loadMfaFactors()
  assert.equal(harness.controller.getState().factorsLoaded, true)

  harness.setAuthState(authStateFor(null))
  assert.equal(harness.controller.getState().factorsLoaded, false)
  harness.controller.stop()
})

test('listagem stale do usuário A não marca fatores do usuário B', async () => {
  const listResult = deferred()
  const harness = createHarness()
  harness.repository.listFactors = () => listResult.promise
  harness.controller.start()
  const pending = harness.controller.loadMfaFactors()

  harness.setAuthState(authStateFor('user-b'))
  listResult.resolve([{ id: 'stale-factor', factorType: 'totp', status: 'verified' }])
  assert.equal(await pending, false)
  assert.equal(harness.controller.getState().factorsLoaded, false)
  assert.deepEqual(harness.controller.getState().factors, [])
  harness.controller.stop()
})

test('TOTP unverified em AAL1 exige ação explícita e pode ser removido', async () => {
  const harness = createHarness({
    initialAuthState: authStateFor('user-a', { isAdmin: false, isActive: false }),
  })
  let factors = [{ id: 'pending-factor', factorType: 'totp', status: 'unverified' }]
  harness.repository.listFactors = async () => {
    harness.calls.push(['listFactors'])
    return factors
  }
  harness.repository.unenrollFactor = async (factorId) => {
    harness.calls.push(['unenrollFactor', factorId])
    factors = []
  }
  harness.controller.start()

  await harness.controller.loadMfaFactors()
  assert.equal(harness.calls.some(([name]) => name === 'unenrollFactor'), false)
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )

  assert.equal(await harness.controller.removeIncompleteTotpFactor('pending-factor'), true)
  assert.deepEqual(harness.calls.slice(-2), [
    ['unenrollFactor', 'pending-factor'],
    ['listFactors'],
  ])
  assert.deepEqual(harness.controller.getState().factors, [])
  assert.equal(harness.controller.getState().factorsLoaded, true)
  assert.equal(harness.controller.getState().error, null)
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)

  await harness.controller.beginTotpEnrollment()
  assert.equal(harness.calls.filter(([name]) => name === 'enrollTotp').length, 1)
  harness.controller.stop()
})

test('retomar fator existente altera somente estado local', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => [
    { id: 'pending-factor', factorType: 'totp', status: 'unverified' },
  ]
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  assert.equal(harness.controller.resumeIncompleteTotpFactor('pending-factor'), true)
  assert.deepEqual(harness.controller.getState().resumeFactor, {
    id: 'pending-factor',
    friendlyName: null,
    factorType: 'totp',
    status: 'unverified',
    isVerified: false,
    createdAt: null,
    updatedAt: null,
  })
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)
  assert.equal(harness.calls.some(([name]) => name === 'challengeTotp'), false)
  assert.equal(harness.calls.some(([name]) => name === 'verifyTotp'), false)
  harness.controller.stop()
})

test('cleanup rejeita fator verified, outro tipo e identificador desconhecido', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => [
    { id: 'verified-totp', factorType: 'totp', status: 'verified' },
    { id: 'pending-phone', factorType: 'phone', status: 'unverified' },
  ]
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  for (const factorId of ['verified-totp', 'pending-phone', 'foreign-factor']) {
    await assert.rejects(
      harness.controller.removeIncompleteTotpFactor(factorId),
      (error) => error.code === 'MFA_FACTOR_NOT_REMOVABLE',
    )
  }
  assert.equal(harness.calls.some(([name]) => name === 'unenrollFactor'), false)
  harness.controller.stop()
})

test('lista ainda não vazia após cleanup mantém enrollment bloqueado', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => [
    { id: 'pending-factor', factorType: 'totp', status: 'unverified' },
  ]
  harness.controller.start()
  await harness.controller.loadMfaFactors()
  await harness.controller.removeIncompleteTotpFactor('pending-factor')

  assert.equal(harness.controller.getState().factors.length, 1)
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)
  harness.controller.stop()
})

test('erro no cleanup permanece fail-closed e sanitizado', async () => {
  const harness = createHarness()
  harness.repository.listFactors = async () => [
    { id: 'pending-factor', factorType: 'totp', status: 'unverified' },
  ]
  harness.repository.unenrollFactor = async () => {
    throw Object.assign(new Error('factorId=pending-factor access_token=SENSITIVE'), {
      code: 'UNENROLL_FAILED',
    })
  }
  harness.controller.start()
  await harness.controller.loadMfaFactors()
  await assert.rejects(harness.controller.removeIncompleteTotpFactor('pending-factor'))

  assert.equal(harness.controller.getState().error.code, 'UNENROLL_FAILED')
  assert.equal(harness.controller.getState().factors.length, 1)
  assert.doesNotMatch(JSON.stringify(harness.controller.getState()), /pending-factor access_token|SENSITIVE/)
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )
  harness.controller.stop()
})

test('clique duplicado não dispara dois unenrolls', async () => {
  const unenrollResult = deferred()
  const harness = createHarness()
  harness.repository.listFactors = async () => [
    { id: 'pending-factor', factorType: 'totp', status: 'unverified' },
  ]
  harness.repository.unenrollFactor = (factorId) => {
    harness.calls.push(['unenrollFactor', factorId])
    return unenrollResult.promise
  }
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  const removal = harness.controller.removeIncompleteTotpFactor('pending-factor')
  await assert.rejects(
    harness.controller.removeIncompleteTotpFactor('pending-factor'),
    (error) => error.code === 'MFA_MUTATION_IN_PROGRESS',
  )
  unenrollResult.resolve()
  await removal
  assert.equal(harness.calls.filter(([name]) => name === 'unenrollFactor').length, 1)
  harness.controller.stop()
})

test('recarga stale do cleanup do usuário anterior não altera o atual', async () => {
  const reloadResult = deferred()
  const harness = createHarness()
  let listCalls = 0
  harness.repository.listFactors = async () => {
    listCalls += 1
    return listCalls === 1
      ? [{ id: 'pending-factor', factorType: 'totp', status: 'unverified' }]
      : reloadResult.promise
  }
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  const removal = harness.controller.removeIncompleteTotpFactor('pending-factor')
  await Promise.resolve()
  harness.setAuthState(authStateFor('user-b'))
  reloadResult.resolve([])

  assert.equal(await removal, false)
  assert.equal(harness.controller.getState().factorsLoaded, false)
  assert.deepEqual(harness.controller.getState().factors, [])
  assert.equal(harness.calls.some(([name]) => name === 'enrollTotp'), false)
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )
  harness.controller.stop()
})

test('enrollment mantém setup somente no estado MFA e clear remove dados sensíveis', async () => {
  const harness = createHarness()
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()

  assert.deepEqual(harness.controller.getState().enrollment.setup, {
    qrCode: 'synthetic-qr',
    uri: 'otpauth://synthetic-only',
    secret: 'SYNTHETIC-TOTP-SECRET',
  })
  assert.equal(harness.getAuthState().canAccessAdminUi, true)

  harness.controller.clearMfaFlow()
  assert.equal(harness.controller.getState().enrollment, null)
  assert.equal(harness.controller.getState().challenge, null)
  assert.doesNotMatch(
    JSON.stringify(harness.controller.getState()),
    /SYNTHETIC-TOTP-SECRET|otpauth/,
  )
  harness.controller.stop()
})

test('challenge aceita fator listado e usa factorId correto', async () => {
  const harness = createHarness()
  harness.controller.start()
  await harness.controller.loadMfaFactors()
  await harness.controller.beginTotpChallenge('verified-factor')

  assert.deepEqual(harness.calls.at(-1), ['challengeTotp', 'verified-factor'])
  assert.deepEqual(harness.controller.getState().challenge, {
    factorId: 'verified-factor',
    challengeId: 'challenge-1',
  })

  harness.controller.clearMfaFlow()
  assert.equal(harness.controller.getState().challenge, null)
  harness.controller.stop()
})

test('challenge rejeita fator que não pertence ao fluxo atual', async () => {
  const harness = createHarness()
  harness.controller.start()
  await assert.rejects(
    harness.controller.beginTotpChallenge('foreign-factor'),
    (error) => error.code === 'MFA_FACTOR_NOT_AVAILABLE',
  )
  assert.equal(harness.calls.some(([name]) => name === 'challengeTotp'), false)
  harness.controller.stop()
})

test('verify delega dados exatos, limpa fluxo e chama revalidação', async () => {
  const harness = createHarness()
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()
  await harness.controller.beginTotpChallenge('enrollment-factor')
  harness.setAuthState(authStateFor('user-a', {
    level: 'aal2',
    isAdmin: false,
    isActive: false,
  }))
  const result = await harness.controller.verifyTotp('123456')

  assert.equal(result, true)
  assert.deepEqual(
    harness.calls.find(([name]) => name === 'verifyTotp'),
    ['verifyTotp', 'enrollment-factor', 'challenge-1', '123456'],
  )
  assert.equal(harness.getRefreshCalls(), 1)
  assert.equal(harness.controller.getState().enrollment, null)
  assert.equal(harness.controller.getState().challenge, null)
  assert.doesNotMatch(
    JSON.stringify(harness.controller.getState()),
    /123456|SYNTHETIC-TOTP-SECRET|otpauth/,
  )
  harness.controller.stop()
})

test('verify inválido preserva enrollment e retry usa novo challenge no mesmo fator', async () => {
  const harness = createHarness()
  let challengeNumber = 0
  let verifyNumber = 0
  harness.repository.challengeTotp = async (factorId) => {
    challengeNumber += 1
    harness.calls.push(['challengeTotp', factorId])
    return { id: `challenge-${challengeNumber}` }
  }
  harness.repository.verifyTotp = async (...args) => {
    verifyNumber += 1
    harness.calls.push(['verifyTotp', ...args])
    if (verifyNumber === 1) {
      throw Object.assign(new Error('sensitive SDK detail'), {
        code: 'mfa_verification_failed',
      })
    }
    return { verified: true }
  }
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()

  await harness.controller.beginTotpChallenge('enrollment-factor')
  await assert.rejects(harness.controller.verifyTotp('111111'))
  assert.equal(harness.controller.getState().error.kind, 'recoverable')
  assert.equal(harness.controller.getState().enrollment.factor.id, 'enrollment-factor')
  assert.deepEqual(harness.controller.getState().challenge, {
    factorId: 'enrollment-factor',
    challengeId: 'challenge-1',
  })

  await harness.controller.beginTotpChallenge('enrollment-factor')
  assert.deepEqual(harness.controller.getState().challenge, {
    factorId: 'enrollment-factor',
    challengeId: 'challenge-2',
  })
  assert.equal(harness.calls.filter(([name]) => name === 'enrollTotp').length, 1)
  assert.deepEqual(
    harness.calls.filter(([name]) => name === 'challengeTotp'),
    [
      ['challengeTotp', 'enrollment-factor'],
      ['challengeTotp', 'enrollment-factor'],
    ],
  )
  harness.controller.stop()
})

test('challenge recuperável preserva setup e não chama verify', async () => {
  const harness = createHarness()
  harness.repository.challengeTotp = async () => {
    throw Object.assign(new Error('challenge expired'), {
      code: 'mfa_challenge_expired',
    })
  }
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()
  await assert.rejects(harness.controller.beginTotpChallenge('enrollment-factor'))

  assert.equal(harness.controller.getState().error.kind, 'recoverable')
  assert.equal(harness.controller.getState().enrollment.factor.id, 'enrollment-factor')
  assert.equal(harness.calls.some(([name]) => name === 'verifyTotp'), false)
  harness.controller.stop()
})

test('challenge concorrente é rejeitado sem criar segunda chamada', async () => {
  const challengeResult = deferred()
  const harness = createHarness()
  harness.repository.challengeTotp = (factorId) => {
    harness.calls.push(['challengeTotp', factorId])
    return challengeResult.promise
  }
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()

  const first = harness.controller.beginTotpChallenge('enrollment-factor')
  await assert.rejects(
    harness.controller.beginTotpChallenge('enrollment-factor'),
    (error) => error.code === 'MFA_MUTATION_IN_PROGRESS',
  )
  challengeResult.resolve({ id: 'new-challenge' })
  await first
  assert.equal(harness.calls.filter(([name]) => name === 'challengeTotp').length, 1)
  harness.controller.stop()
})

test('verify remoto bem-sucedido com refresh em erro bloqueia nova verificação', async () => {
  const harness = createHarness()
  harness.controller.stop()
  const controller = createAuthMfaController({
    repository: harness.repository,
    getAuthState: harness.getAuthState,
    refreshAuthState: async () => {
      throw Object.assign(new Error('refresh failed'), { code: 'REFRESH_FAILED' })
    },
    onChange() {},
  })
  controller.start()
  await prepareEmptyFactors(harness, controller)
  await controller.beginTotpEnrollment()
  await controller.beginTotpChallenge('enrollment-factor')
  await assert.rejects(controller.verifyTotp('123456'))

  assert.equal(controller.getState().error.code, 'MFA_REVALIDATION_FAILED')
  assert.equal(controller.getState().error.kind, 'blocking')
  assert.equal(controller.getState().enrollment, null)
  assert.equal(controller.getState().challenge, null)
  await assert.rejects(
    controller.verifyTotp('123456'),
    (error) => error.code === 'MFA_CHALLENGE_REQUIRED',
  )
  assert.equal(harness.calls.filter(([name]) => name === 'verifyTotp').length, 1)
  controller.stop()
})

test('verify success não promove AAL2 manualmente', async () => {
  const harness = createHarness()
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()
  await harness.controller.beginTotpChallenge('enrollment-factor')
  await harness.controller.verifyTotp('123456')

  assert.equal(harness.getAuthState().assuranceLevel.currentLevel, 'aal1')
  assert.equal(harness.getAuthState().canAccessAdminUi, true)
  harness.controller.stop()
})

test('revalidação preserva decisão por cadastro administrativo ativo', async () => {
  for (const scenario of [
    { isAdmin: true, isActive: true, expected: true },
    { isAdmin: false, isActive: false, expected: false },
    { isAdmin: true, isActive: false, expected: false },
  ]) {
    const harness = createHarness()
    harness.controller.stop()
    const controller = createAuthMfaController({
      repository: harness.repository,
      getAuthState: harness.getAuthState,
      refreshAuthState: async () => {
        harness.setAuthState(authStateFor('user-a', {
          level: 'aal2',
          isAdmin: scenario.isAdmin,
          isActive: scenario.isActive,
        }))
        return true
      },
      onChange() {},
    })
    controller.start()
    await prepareEmptyFactors(harness, controller)
    await controller.beginTotpEnrollment()
    await controller.beginTotpChallenge('enrollment-factor')
    await controller.verifyTotp('123456')
    assert.equal(harness.getAuthState().canAccessAdminUi, scenario.expected)
    controller.stop()
  }
})

test('erro de revalidação MFA não revoga acesso administrativo independente', async () => {
  let authState = authStateFor('user-a')
  const harness = createHarness({ initialAuthState: authState })
  const controller = createAuthMfaController({
    repository: harness.repository,
    getAuthState: () => authState,
    refreshAuthState: async () => {
      authState = deriveAuthSessionState({
        ...authState,
        assuranceLevel: { currentLevel: 'aal2', nextLevel: 'aal2' },
        adminAccessContext: {
          isAdmin: true,
          isActive: true,
          role: 'admin',
          currentAal: 'aal1',
          requiresMfa: true,
        },
      })
      return false
    },
    onChange() {},
  })
  controller.start()
  await prepareEmptyFactors(harness, controller)
  await controller.beginTotpEnrollment()
  await controller.beginTotpChallenge('enrollment-factor')
  assert.equal(await controller.verifyTotp('123456'), false)
  assert.equal(authState.canAccessAdminUi, true)
  assert.equal(controller.getState().error.code, 'MFA_REVALIDATION_FAILED')
  controller.stop()
})

test('troca de usuário descarta enrollment stale e limpa flow', async () => {
  const enrollmentResult = deferred()
  const harness = createHarness()
  harness.repository.enrollTotp = () => enrollmentResult.promise
  harness.controller.start()
  await prepareEmptyFactors(harness)

  const pending = harness.controller.beginTotpEnrollment()
  harness.setAuthState(authStateFor('user-b'))
  enrollmentResult.resolve({
    factor: { id: 'stale-factor', factorType: 'totp', status: 'unverified' },
    totp: { secret: 'STALE-SYNTHETIC-SECRET' },
  })

  assert.equal(await pending, false)
  assert.equal(harness.controller.getState().enrollment, null)
  assert.doesNotMatch(JSON.stringify(harness.controller.getState()), /STALE-SYNTHETIC-SECRET/)
  harness.controller.stop()
})

test('challenge stale não sobrescreve fluxo limpo', async () => {
  const challengeResult = deferred()
  const harness = createHarness()
  harness.repository.challengeTotp = () => challengeResult.promise
  harness.controller.start()
  await harness.controller.loadMfaFactors()

  const pending = harness.controller.beginTotpChallenge('verified-factor')
  harness.controller.clearMfaFlow()
  challengeResult.resolve({ id: 'stale-challenge' })
  assert.equal(await pending, false)
  assert.equal(harness.controller.getState().challenge, null)
  harness.controller.stop()
})

test('verify stale após signOut não revalida nem restaura flow', async () => {
  const verifyResult = deferred()
  const harness = createHarness()
  harness.repository.verifyTotp = () => verifyResult.promise
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await harness.controller.beginTotpEnrollment()
  await harness.controller.beginTotpChallenge('enrollment-factor')

  const pending = harness.controller.verifyTotp('123456')
  harness.setAuthState(authStateFor(null))
  verifyResult.resolve({ verified: true })
  assert.equal(await pending, false)
  assert.equal(harness.getRefreshCalls(), 0)
  assert.equal(harness.controller.getState().enrollment, null)
  assert.equal(harness.controller.getState().challenge, null)
  harness.controller.stop()
})

test('duplo enrollment e duplo verify concorrentes são controlados', async () => {
  const enrollmentResult = deferred()
  const harness = createHarness()
  harness.repository.enrollTotp = () => enrollmentResult.promise
  harness.controller.start()
  await prepareEmptyFactors(harness)
  const enrollment = harness.controller.beginTotpEnrollment()
  await assert.rejects(
    harness.controller.beginTotpEnrollment(),
    (error) => error.code === 'MFA_ENROLLMENT_BLOCKED',
  )
  enrollmentResult.resolve({
    factor: { id: 'enrollment-factor', factorType: 'totp', status: 'unverified' },
    totp: null,
  })
  await enrollment
  await harness.controller.beginTotpChallenge('enrollment-factor')

  const verifyResult = deferred()
  harness.repository.verifyTotp = () => verifyResult.promise
  const verify = harness.controller.verifyTotp('123456')
  await assert.rejects(
    harness.controller.verifyTotp('123456'),
    (error) => error.code === 'MFA_MUTATION_IN_PROGRESS',
  )
  verifyResult.resolve({ verified: true })
  await verify
  harness.controller.stop()
})

test('unmount descarta resultado tardio e apaga estado em memória', async () => {
  const enrollmentResult = deferred()
  const harness = createHarness()
  harness.repository.enrollTotp = () => enrollmentResult.promise
  let publications = 0
  const controller = createAuthMfaController({
    repository: harness.repository,
    getAuthState: harness.getAuthState,
    refreshAuthState: async () => true,
    onChange() {
      publications += 1
    },
  })
  controller.start()
  await prepareEmptyFactors(harness, controller)
  const pending = controller.beginTotpEnrollment()
  controller.stop()
  const publicationsAtStop = publications
  enrollmentResult.resolve({
    factor: { id: 'late-factor', factorType: 'totp', status: 'unverified' },
    totp: { secret: 'LATE-SYNTHETIC-SECRET' },
  })
  assert.equal(await pending, false)
  assert.equal(publications, publicationsAtStop)
  assert.equal(controller.getState().enrollment, null)
})

test('erro MFA é normalizado sem payload sensível', async () => {
  const harness = createHarness()
  harness.repository.enrollTotp = async () => {
    throw Object.assign(
      new Error('secret=SENSITIVE otpauth://SENSITIVE access_token=SENSITIVE'),
      { code: 'MFA_SDK_ERROR' },
    )
  }
  harness.controller.start()
  await prepareEmptyFactors(harness)
  await assert.rejects(harness.controller.beginTotpEnrollment())

  const serialized = JSON.stringify(harness.controller.getState())
  assert.equal(harness.controller.getState().error.code, 'MFA_SDK_ERROR')
  assert.doesNotMatch(serialized, /SENSITIVE|otpauth|access_token/)
  harness.controller.stop()
})
