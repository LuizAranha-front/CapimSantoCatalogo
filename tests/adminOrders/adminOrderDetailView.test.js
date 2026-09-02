import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const pageUrl = new URL('../../src/pages/admin/AdminOrderDetailPage.jsx', import.meta.url)

test('detail usa controller/repository indiretamente e não acessa Supabase, private ou storage', async () => {
  const source = await readFile(pageUrl, 'utf8')
  assert.match(source, /useAdminOrderDetail/)
  assert.match(source, /getAdminOrderLifecycleActions\(order\.status\)/)
  assert.doesNotMatch(source, /supabaseClient|\.rpc\(|\.from\(|private\.|localStorage|sessionStorage|console\./)
  assert.doesNotMatch(source, /inventoryQuantity/)
})

test('detail mostra snapshots operacionais, confirmação inline e feedback remoto', async () => {
  const source = await readFile(pageUrl, 'utf8')
  for (const expected of [
    'order.orderCode', 'order.totalCents', 'order.customer.name', 'order.customer.phone',
    'order.fulfillment.street', 'order.fulfillment.number', 'order.fulfillment.neighborhood',
    'item.selectionPriceCents', 'item.lineTotalCents', 'item.weightGrams',
    'A alteração pode ter sido salva', 'Atualizar', 'Voltar para pedidos',
  ]) assert.match(source, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.doesNotMatch(source, /window\.confirm/)
})

test('detail distingue conflito recuperado de falha no reload do conflito', async () => {
  const source = await readFile(pageUrl, 'utf8')
  assert.match(source, /state\.lifecycleConflict\?\.code === 'ORDER_STALE'/)
  assert.match(source, /state\.lifecycleConflict\?\.code === 'INVALID_ORDER_TRANSITION'/)
  assert.match(source, /state\.lifecycleConflict\?\.reloadFailed/)
  assert.match(source, /O pedido mudou, mas não foi possível carregar o estado atual/)
})

test('detail bloqueia lifecycle e distingue incerteza durante recovery de falha persistente', async () => {
  const source = await readFile(pageUrl, 'utf8')
  assert.match(source, /state\.remoteStateUncertain/)
  assert.match(source, /Não foi possível confirmar o resultado da alteração/)
  assert.match(source, /Estamos atualizando o pedido antes de permitir uma nova ação/)
  assert.match(source, /Não foi possível confirmar o estado atual do pedido/)
  assert.match(source, /state\.remoteStateUncertain \|\| state\.remoteConfirmationFailed/)
})

test('detail preserva contexto allowlisted da listagem sem history.back', async () => {
  const source = await readFile(pageUrl, 'utf8')
  assert.match(source, /useLocation/)
  assert.match(source, /buildAdminOrderListReturnUrl\(search\)/)
  assert.match(source, /to=\{returnUrl\}/)
  assert.doesNotMatch(source, /history\.back|navigate\(-1\)/)
})
