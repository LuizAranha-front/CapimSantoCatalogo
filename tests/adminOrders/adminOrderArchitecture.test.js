import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const root = new URL('../../', import.meta.url)

test('factory administrativa é lazy, cacheia promise e libera retry após falha', async () => {
  const source = await readFile(new URL('src/repositories/index.js', root), 'utf8')
  assert.match(source, /let adminOrderRepositoryPromise/)
  assert.match(source, /adminOrderRepositoryPromise \?\?= import\('\.\.\/config\/backendConfig\.js'\)/)
  assert.match(source, /createHttpAdminOrderRepository/)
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

test('rotas de lista e detalhe estão sob o mesmo guard', async () => {
  const app = await readFile(new URL('src/App.jsx', root), 'utf8')
  assert.match(app, /<Route element=\{<AdminRouteGuard \/>\}>[\s\S]*path="\/admin\/orders"/)
  assert.match(app, /<Route element=\{<AdminRouteGuard \/>\}>[\s\S]*path="\/admin\/orders\/:id"/)
})

test('página e controller de lista não acessam detail, lifecycle, Supabase ou PII', async () => {
  const [page, controller] = await Promise.all([
    readFile(new URL('src/pages/admin/AdminOrderListPage.jsx', root), 'utf8'),
    readFile(new URL('src/services/adminOrderListController.js', root), 'utf8'),
  ])
  assert.match(page, /useAdminOrderList/)
  assert.match(controller, /repository\.listOrders\(query\)/)
  for (const source of [page, controller]) {
    assert.doesNotMatch(source, /admin_get_order|getOrder\(|changeLifecycle|admin_change_order_lifecycle/)
    assert.doesNotMatch(source, /supabaseClient|private\.|service_role|console\./)
    assert.doesNotMatch(source, /customer\.phone|street|neighborhood|complement|notes/)
  }
})

test('listagem mantém navegação, ação de detalhe e semântica responsiva acessível', async () => {
  const [page, table, productPage, navigation, hook, css] = await Promise.all([
    readFile(new URL('src/pages/admin/AdminOrderListPage.jsx', root), 'utf8'),
    readFile(new URL('src/components/admin/AdminOrderListTable.jsx', root), 'utf8'),
    readFile(new URL('src/pages/admin/ProductListPage.jsx', root), 'utf8'),
    readFile(new URL('src/components/AdminNavigation.jsx', root), 'utf8'),
    readFile(new URL('src/hooks/useAdminOrderList.js', root), 'utf8'),
    readFile(new URL('src/App.css', root), 'utf8'),
  ])
  assert.match(page, /<AdminNavigation \/>/)
  assert.match(productPage, /<AdminNavigation \/>/)
  assert.match(navigation, /aria-current=/)
  assert.match(table, /<table[\s\S]*<thead>[\s\S]*scope="col"/)
  assert.match(page, /aria-pressed=/)
  assert.match(table, />Abrir<|buildAdminOrderDetailUrl/)
  assert.match(css, /\.admin-table-scroll\s*\{[\s\S]*overflow-x: auto;/)
  assert.match(hook, /controller\.cancelPending\(\)/)
  assert.doesNotMatch(hook, /controller\.dispose\(\)/)
  assert.doesNotMatch(`${page}${hook}`, /setInterval|setTimeout|visibilitychange/)
})

test('visão operacional usa uma lista RPC, counts remotos, datas draft e seções', async () => {
  const [page, controller, repository] = await Promise.all([
    readFile(new URL('src/pages/admin/AdminOrderListPage.jsx', root), 'utf8'),
    readFile(new URL('src/services/adminOrderListController.js', root), 'utf8'),
    readFile(new URL('src/repositories/supabaseAdminOrderRepository.js', root), 'utf8'),
  ])
  assert.match(page, /Em andamento/)
  assert.match(page, /Histórico/)
  assert.match(page, /draftFrom/)
  assert.match(page, /state\.counts\?\.pending/)
  assert.match(page, /pendingOrders[\s\S]*confirmedOrders/)
  assert.match(controller, /status: state\.view === 'history' \? state\.historyStatus : null/)
  assert.equal((repository.match(/rpc\('admin_list_orders'/g) ?? []).length, 1)
})

test('polling fica isolado no scheduler, usa 15 s e não adiciona Realtime ou Supabase direto', async () => {
  const [scheduler, hook, page] = await Promise.all([
    readFile(new URL('src/services/adminOrderPollingScheduler.js', root), 'utf8'),
    readFile(new URL('src/hooks/useAdminOrderList.js', root), 'utf8'),
    readFile(new URL('src/pages/admin/AdminOrderListPage.jsx', root), 'utf8'),
  ])
  assert.match(scheduler, /ADMIN_ORDER_POLL_INTERVAL_MS = 15000/)
  assert.match(scheduler, /controller\.refresh\('automatic'\)/)
  assert.match(scheduler, /state\.view === 'active'/)
  assert.match(scheduler, /visibilitychange/)
  assert.doesNotMatch(scheduler, /setInterval|channel\(|postgres_changes|@supabase\/realtime/)
  assert.doesNotMatch(`${scheduler}${hook}${page}`, /supabaseClient|\.rpc\(|private\.orders/)
  assert.match(page, /Atualização automática a cada 15 s/)
})
