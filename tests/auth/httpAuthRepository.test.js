import test from 'node:test'
import assert from 'node:assert/strict'
import { HttpAuthRepository } from '../../src/repositories/httpAuthRepository.js'
import { createAuthComposition } from '../../src/composition/createAuthComposition.js'

function response(body, status = 200) { return new Response(JSON.stringify(body), { status }) }
const authenticated = { authenticated: true, user: { id: 'id', email: 'a@b.test' }, adminAccessContext: { isAdmin: true, isActive: true, role: 'admin' }, expiresAt: 1, csrfToken: 'csrf' }

test('HTTP auth uses credentials include and emits equivalent events', async () => {
  const calls = []
  const repository = new HttpAuthRepository({ apiBaseUrl: 'http://127.0.0.1:3100', fetchImpl: async (...args) => { calls.push(args); return response(authenticated) }, readCsrfToken: () => 'csrf' })
  const events = []
  const unsubscribe = repository.subscribeToAuthChanges((event) => events.push(event))
  await repository.signIn('a@b.test', 'secret')
  assert.equal(calls[0][1].credentials, 'include')
  assert.equal(calls[0][0], 'http://127.0.0.1:3100/api/admin/session')
  assert.deepEqual(events, ['SIGNED_IN'])
  unsubscribe()
})

test('HTTP auth recovery maps session and offline password flows are explicit', async () => {
  const repository = new HttpAuthRepository({ apiBaseUrl: 'http://local', fetchImpl: async () => response(authenticated) })
  assert.equal((await repository.getSession()).user.id, 'id')
  assert.deepEqual(await repository.getAdminAccessContext(), authenticated.adminAccessContext)
  await assert.rejects(repository.requestPasswordReset(), (error) => error.code === 'PASSWORD_RESET_OFFLINE_ONLY')
  await assert.rejects(repository.updatePassword(), (error) => error.code === 'PASSWORD_ROTATION_OFFLINE_ONLY')
})

test('auth composition selects HTTP explicitly and leaves Supabase default', async () => {
  const http = createAuthComposition({ VITE_BACKEND_DRIVER: 'http', VITE_API_BASE_URL: 'http://127.0.0.1:3100', VITE_TURNSTILE_SITE_KEY: 'test-site-key' })
  assert.ok(await http.repositoryLoader.load() instanceof HttpAuthRepository)
  const supabase = createAuthComposition({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321', VITE_SUPABASE_PUBLISHABLE_KEY: 'publishable-test' })
  assert.equal(supabase.authAvailable, true)
})
