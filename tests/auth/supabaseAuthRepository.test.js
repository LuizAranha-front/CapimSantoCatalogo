import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AuthRepositoryError,
  SupabaseAuthRepository,
} from '../../src/repositories/supabaseAuthRepository.js'

function createClient(overrides = {}) {
  const calls = []
  const auth = {
    signInWithPassword: async (credentials) => {
      calls.push(['signInWithPassword', credentials])
      return {
        data: {
          user: { id: 'user-1', email: 'admin@example.test' },
          session: {
            user: { id: 'user-1', email: 'admin@example.test' },
            expires_at: 123,
            access_token: 'not-returned',
            refresh_token: 'not-returned',
          },
        },
        error: null,
      }
    },
    signOut: async (...args) => {
      calls.push(['signOut', ...args])
      return { error: null }
    },
    getSession: async () => ({
      data: {
        session: {
          user: { id: 'user-1', email: 'admin@example.test' },
          expires_at: 123,
          access_token: 'not-returned',
          refresh_token: 'not-returned',
        },
      },
      error: null,
    }),
    onAuthStateChange: (callback) => {
      calls.push(['onAuthStateChange', callback])
      return {
        data: {
          subscription: {
            unsubscribe() {
              calls.push(['unsubscribe'])
            },
          },
        },
      }
    },
    resetPasswordForEmail: async (email) => {
      calls.push(['resetPasswordForEmail', email])
      return { error: null }
    },
    updateUser: async (attributes) => {
      calls.push(['updateUser', attributes])
      return { data: { user: { id: 'user-1', email: 'admin@example.test' } }, error: null }
    },
    mfa: {
      getAuthenticatorAssuranceLevel: async () => ({
        data: {
          currentLevel: 'aal1',
          nextLevel: 'aal2',
          currentAuthenticationMethods: [{ method: 'password', timestamp: 456 }],
        },
        error: null,
      }),
      listFactors: async () => ({
        data: {
          all: [{
            id: 'factor-1',
            friendly_name: 'Authenticator',
            factor_type: 'totp',
            status: 'verified',
            created_at: '2026-08-24T00:00:00Z',
            updated_at: '2026-08-24T00:00:00Z',
          }],
        },
        error: null,
      }),
      enroll: async (params) => {
        calls.push(['enroll', params])
        return {
          data: {
            id: 'factor-2',
            factor_type: 'totp',
            status: 'unverified',
            totp: { qr_code: 'qr', uri: 'uri', secret: 'temporary-secret' },
          },
          error: null,
        }
      },
      challenge: async (params) => {
        calls.push(['challenge', params])
        return { data: { id: 'challenge-1' }, error: null }
      },
      verify: async (params) => {
        calls.push(['verify', params])
        return { data: { access_token: 'not-returned' }, error: null }
      },
      unenroll: async (params) => {
        calls.push(['unenroll', params])
        return { error: null }
      },
    },
    ...overrides.auth,
  }
  const rpc = overrides.rpc ?? (async (...args) => {
    calls.push(['rpc', ...args])
    return {
      data: {
        isAdmin: true,
        isActive: true,
        role: 'admin',
        currentAal: 'aal2',
        requiresMfa: false,
        ignored: 'not-allowlisted',
      },
      error: null,
    }
  })

  return {
    client: {
      auth,
      schema(name) {
        calls.push(['schema', name])
        return { rpc }
      },
    },
    calls,
  }
}

test('signIn delega credenciais e retorna sessão sem tokens', async () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)
  const result = await repository.signIn('admin@example.test', 'password-value')

  assert.deepEqual(calls[0], [
    'signInWithPassword',
    { email: 'admin@example.test', password: 'password-value' },
  ])
  assert.deepEqual(result, {
    user: { id: 'user-1', email: 'admin@example.test' },
    session: {
      user: { id: 'user-1', email: 'admin@example.test' },
      expiresAt: 123,
    },
  })
  assert.doesNotMatch(JSON.stringify(result), /not-returned|password-value/)
})

test('senha não é registrada em console', async () => {
  const { client } = createClient()
  const repository = new SupabaseAuthRepository(client)
  const originalLog = console.log
  const entries = []
  console.log = (...args) => entries.push(args)

  try {
    await repository.signIn('admin@example.test', 'password-value')
  } finally {
    console.log = originalLog
  }

  assert.deepEqual(entries, [])
})

test('signOut delega opções corretamente', async () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)
  await repository.signOut({ scope: 'local' })
  assert.deepEqual(calls.at(-1), ['signOut', { scope: 'local' }])
})

test('getSession retorna contrato normalizado sem tokens', async () => {
  const { client } = createClient()
  const repository = new SupabaseAuthRepository(client)
  assert.deepEqual(await repository.getSession(), {
    user: { id: 'user-1', email: 'admin@example.test' },
    expiresAt: 123,
  })
})

test('subscription normaliza sessão e pode ser removida', () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)
  let received
  const unsubscribe = repository.subscribeToAuthChanges((event, session) => {
    received = { event, session }
  })
  const callback = calls.find(([name]) => name === 'onAuthStateChange')[1]
  callback('SIGNED_IN', {
    user: { id: 'user-1', email: 'admin@example.test' },
    expires_at: 123,
    access_token: 'not-returned',
  })
  unsubscribe()

  assert.deepEqual(received, {
    event: 'SIGNED_IN',
    session: {
      user: { id: 'user-1', email: 'admin@example.test' },
      expiresAt: 123,
    },
  })
  assert.deepEqual(calls.at(-1), ['unsubscribe'])
})

test('assurance level e fatores MFA são normalizados', async () => {
  const { client } = createClient()
  const repository = new SupabaseAuthRepository(client)

  assert.deepEqual(await repository.getAssuranceLevel(), {
    currentLevel: 'aal1',
    nextLevel: 'aal2',
    currentAuthenticationMethods: [{ method: 'password', timestamp: 456 }],
  })
  assert.deepEqual(await repository.listFactors(), [{
    id: 'factor-1',
    friendlyName: 'Authenticator',
    factorType: 'totp',
    status: 'verified',
    createdAt: '2026-08-24T00:00:00Z',
    updatedAt: '2026-08-24T00:00:00Z',
  }])
})

test('MFA delega enroll, challenge e verify sem persistência própria', async () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)

  const enrollment = await repository.enrollTotp()
  assert.equal(enrollment.totp.secret, 'temporary-secret')
  assert.deepEqual(await repository.challengeTotp('factor-2'), { id: 'challenge-1' })
  assert.deepEqual(
    await repository.verifyTotp('factor-2', 'challenge-1', '123456'),
    { verified: true },
  )
  await repository.unenrollFactor('factor-2')

  assert.deepEqual(calls.filter(([name]) => ['enroll', 'challenge', 'verify', 'unenroll'].includes(name)), [
    ['enroll', { factorType: 'totp' }],
    ['challenge', { factorId: 'factor-2' }],
    ['verify', { factorId: 'factor-2', challengeId: 'challenge-1', code: '123456' }],
    ['unenroll', { factorId: 'factor-2' }],
  ])
  assert.equal(calls.some(([name]) => /storage|persist/i.test(name)), false)
})

test('password reset e update delegam sem expor senha', async () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)
  await repository.requestPasswordReset('admin@example.test')
  const result = await repository.updatePassword('new-password')

  assert.deepEqual(calls.slice(-2), [
    ['resetPasswordForEmail', 'admin@example.test'],
    ['updateUser', { password: 'new-password' }],
  ])
  assert.deepEqual(result, { user: { id: 'user-1', email: 'admin@example.test' } })
})

test('admin_get_access_context usa schema api, RPC sem parâmetros e allowlist', async () => {
  const { client, calls } = createClient()
  const repository = new SupabaseAuthRepository(client)
  const result = await repository.getAdminAccessContext()

  assert.deepEqual(calls.slice(-2), [
    ['schema', 'api'],
    ['rpc', 'admin_get_access_context'],
  ])
  assert.deepEqual(result, {
    isAdmin: true,
    isActive: true,
    role: 'admin',
    currentAal: 'aal2',
    requiresMfa: false,
  })
  assert.equal(Object.hasOwn(result, 'ignored'), false)
})

test('retorno inesperado de admin_get_access_context falha controladamente', async () => {
  const { client } = createClient({
    rpc: async () => ({ data: { isAdmin: true }, error: null }),
  })
  const repository = new SupabaseAuthRepository(client)

  await assert.rejects(
    repository.getAdminAccessContext(),
    (error) =>
      error instanceof AuthRepositoryError &&
      error.code === 'INVALID_ADMIN_ACCESS_CONTEXT',
  )
})

test('erros são normalizados sem mensagens, tokens ou sessão do SDK', async () => {
  const { client } = createClient({
    auth: {
      signInWithPassword: async () => ({
        data: null,
        error: {
          name: 'AuthApiError',
          code: 'invalid_credentials',
          status: 400,
          message: 'technical access_token=secret refresh_token=secret password=secret',
          session: { access_token: 'secret' },
        },
      }),
    },
  })
  const repository = new SupabaseAuthRepository(client)

  await assert.rejects(repository.signIn('admin@example.test', 'password-value'), (error) => {
    const serialized = JSON.stringify(error)
    return (
      error instanceof AuthRepositoryError &&
      error.code === 'invalid_credentials' &&
      !serialized.includes('secret') &&
      !serialized.includes('password-value')
    )
  })
})
