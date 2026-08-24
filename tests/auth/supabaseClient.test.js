import assert from 'node:assert/strict'
import test from 'node:test'

test('import é lazy e client vira singleton após inicialização válida', async () => {
  let creations = 0
  const module = await import('../../src/infra/supabaseClient.js')

  assert.equal(creations, 0)
  assert.throws(
    () => module.getSupabaseClient({ env: {}, createClientImpl: () => {} }),
    (error) => error.code === 'MISSING_VITE_SUPABASE_URL',
  )
  assert.equal(creations, 0)

  const fakeClient = { id: 'client' }
  const env = {
    VITE_SUPABASE_URL: 'https://example.test',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
  }
  const createClientImpl = (url, key, options) => {
    creations += 1
    assert.equal(url, 'https://example.test')
    assert.equal(key, 'public-test-key')
    assert.deepEqual(options.auth, {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    })
    return fakeClient
  }

  const first = module.getSupabaseClient({ env, createClientImpl })
  const second = module.getSupabaseClient({ env, createClientImpl })

  assert.equal(first, fakeClient)
  assert.equal(second, fakeClient)
  assert.equal(creations, 1)
})
