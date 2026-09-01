import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../', import.meta.url)

test('factory administrativa é lazy, cacheia promise e libera retry após falha', async () => {
  const source = await readFile(new URL('src/repositories/index.js', root), 'utf8')
  assert.match(source, /let adminOrderRepositoryPromise/)
  assert.match(source, /adminOrderRepositoryPromise \?\?= import\('\.\/supabaseAdminOrderRepository\.js'\)/)
  assert.match(source, /adminOrderRepositoryPromise = undefined/)
  assert.match(source, /createSupabaseAdminOrderRepository\(\)/)
})

test('boundary usa somente RPCs api e não acessa tabelas privadas ou service role', async () => {
  const source = await readFile(
    new URL('src/repositories/supabaseAdminOrderRepository.js', root),
    'utf8',
  )
  assert.match(source, /schema\('api'\)/)
  for (const rpc of ['admin_list_orders', 'admin_get_order', 'admin_change_order_lifecycle']) {
    assert.match(source, new RegExp(`rpc\\('${rpc}'`))
  }
  assert.doesNotMatch(source, /private\.(?:orders|order_items|inventory)|service_role|\.from\(/)
  assert.doesNotMatch(source, /console\./)
})

test('B1 não cria JSX, controller, hook ou rota administrativa', async () => {
  const files = await readdir(new URL('src/', root), { recursive: true })
  const orderFiles = files.filter((file) => /adminOrder/i.test(file))
  assert.ok(orderFiles.length > 0)
  assert.equal(orderFiles.some((file) => /\.jsx$|Controller|^hooks[\\/]/i.test(file)), false)
  const app = await readFile(new URL('src/App.jsx', root), 'utf8')
  assert.doesNotMatch(app, /\/admin\/orders/)
})
