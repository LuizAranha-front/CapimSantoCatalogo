import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getSupabaseConfig,
  SupabaseConfigError,
} from '../../src/config/supabaseConfig.js'

test('configuração pode ser importada sem env e falha somente quando usada', () => {
  assert.equal(typeof getSupabaseConfig, 'function')
  assert.throws(
    () => getSupabaseConfig({}),
    (error) =>
      error instanceof SupabaseConfigError &&
      error.code === 'MISSING_VITE_SUPABASE_URL',
  )
})

test('rejeita URL inválida', () => {
  assert.throws(
    () =>
      getSupabaseConfig({
        VITE_SUPABASE_URL: 'não é uma URL',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
      }),
    (error) => error.code === 'INVALID_SUPABASE_URL',
  )
})

test('rejeita publishable key ausente', () => {
  assert.throws(
    () => getSupabaseConfig({ VITE_SUPABASE_URL: 'http://127.0.0.1:54321' }),
    (error) => error.code === 'MISSING_VITE_SUPABASE_PUBLISHABLE_KEY',
  )
})

test('rejeita deliberadamente marcadores de credenciais privilegiadas', () => {
  const privilegedValues = [
    'service_role',
    'sb_secret_example',
    'database_password',
    'management_api_token',
  ]

  for (const value of privilegedValues) {
    assert.throws(
      () =>
        getSupabaseConfig({
          VITE_SUPABASE_URL: 'https://example.test',
          VITE_SUPABASE_PUBLISHABLE_KEY: value,
        }),
      (error) => error.code === 'PRIVILEGED_KEY_NOT_ALLOWED',
    )
  }
})

test('aceita URL HTTP local e configuração injetada', () => {
  assert.deepEqual(
    getSupabaseConfig({
      VITE_SUPABASE_URL: 'http://127.0.0.1:54321/',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'public-test-key',
    }),
    {
      url: 'http://127.0.0.1:54321',
      publishableKey: 'public-test-key',
    },
  )
})
