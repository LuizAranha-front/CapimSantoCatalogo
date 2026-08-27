import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const readSource = (path) => readFile(new URL(path, import.meta.url), 'utf8')

test('guard e login não carregam nem executam operações MFA', async () => {
  const [guard, login] = await Promise.all([
    readSource('../../src/components/AdminRouteGuard.jsx'),
    readSource('../../src/pages/admin/AdminLoginPage.jsx'),
  ])
  const normalFlow = `${guard}\n${login}`

  for (const operation of [
    'loadMfaFactors',
    'listFactors',
    'enrollTotp',
    'beginTotpEnrollment',
    'challengeTotp',
    'verifyTotp',
    'unenrollFactor',
  ]) {
    assert.doesNotMatch(normalFlow, new RegExp(`\\b${operation}\\b`))
  }

  assert.doesNotMatch(normalFlow, /\/admin\/mfa(?:\/setup)?/)
  assert.match(login, /await auth\.signIn\(email, password\)/)
  assert.match(login, /await auth\.refreshAuthState\(\)/)
})

test('deep links MFA redirecionam sem montar páginas MFA', async () => {
  const app = await readSource('../../src/App.jsx')

  assert.doesNotMatch(app, /import AdminMfa(?:Setup)?Page/)
  assert.match(
    app,
    /path="\/admin\/mfa\/setup" element=\{<Navigate to="\/admin\/login" replace \/>\}/,
  )
  assert.match(
    app,
    /path="\/admin\/mfa" element=\{<Navigate to="\/admin\/login" replace \/>\}/,
  )
})

test('provider, sessão e repository não expõem APIs de segundo fator', async () => {
  const sources = await Promise.all([
    readSource('../../src/context/AuthProvider.jsx'),
    readSource('../../src/domain/authSessionState.js'),
    readSource('../../src/services/authSessionController.js'),
    readSource('../../src/repositories/authRepository.js'),
    readSource('../../src/repositories/supabaseAuthRepository.js'),
  ])
  const runtime = sources.join('\n')

  for (const symbol of [
    'authMfaState',
    'authMfaController',
    'mfa',
    'totp',
    'assuranceLevel',
    'isAal2',
    'requiresMfa',
    'currentAal',
    'getAssuranceLevel',
    'listFactors',
    'enrollTotp',
    'challengeTotp',
    'verifyTotp',
    'unenrollFactor',
  ]) {
    assert.doesNotMatch(runtime, new RegExp(`\\b${symbol}\\b`, 'i'))
  }
})
