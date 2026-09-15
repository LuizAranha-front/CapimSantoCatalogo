import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const source = await readFile(
  new URL('../../src/components/AdminNavigation.jsx', import.meta.url),
  'utf8',
)

test('navegação administrativa oferece logout pelo contrato de autenticação', () => {
  assert.match(source, /useAuth\(\)/)
  assert.match(source, /await auth\.signOut\(\)/)
  assert.match(source, /'Sair'/)
  assert.match(source, /disabled=\{auth\.isMutating\}/)
})

test('logout confirmado redireciona para login e falha permanece segura', () => {
  assert.match(source, /navigate\('\/admin\/login', \{ replace: true \}\)/)
  assert.match(source, /role="alert"/)
  assert.match(source, /Não foi possível sair\. Tente novamente\./)
  assert.doesNotMatch(source, /supabase|localStorage|document\.cookie/i)
})
