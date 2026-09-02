import assert from 'node:assert/strict'
import test from 'node:test'
import { ADMIN_ORDER_PAGE_SIZE, createAdminOrderListController } from '../../src/services/adminOrderListController.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => { resolve = resolvePromise; reject = rejectPromise })
  return { promise, resolve, reject }
}
function order(id = 1, status = 'pending') { return { id, status, orderCode: `code-${id}` } }
function response(orders = [order()], totalCount = orders.length, counts = { pending: totalCount, confirmed: 0 }) {
  return { orders, totalCount, counts }
}
function controllerWith(listOrders, initialQuery) {
  return createAdminOrderListController({ initialQuery, loadRepository: async () => ({ listOrders }) })
}

test('primeira carga usa active, status null, datas null e página 1', async () => {
  const calls = []
  const controller = controllerWith(async (query) => { calls.push(query); return response() })
  assert.equal(await controller.load(), true)
  assert.deepEqual(calls, [{
    status: null, limit: ADMIN_ORDER_PAGE_SIZE, offset: 0,
    view: 'active', dateFrom: null, dateTo: null,
  }])
  assert.deepEqual(controller.getState().counts, { pending: 1, confirmed: 0 })
})

test('query inicial da URL gera history, status, período e offset corretos', async () => {
  const calls = []
  const controller = controllerWith(async (query) => { calls.push(query); return response([], 0, null) }, {
    view: 'history', historyStatus: 'cancelled', dateFrom: '2026-09-01', dateTo: '2026-09-30', page: 2,
  })
  await controller.load()
  assert.deepEqual(calls[0], {
    status: 'cancelled', limit: 25, offset: 25, view: 'history',
    dateFrom: '2026-09-01', dateTo: '2026-09-30',
  })
})

test('troca active para history invalida dados, reseta página e nunca envia status active', async () => {
  const calls = []
  const controller = controllerWith(async (query) => { calls.push(query); return response([], 0, query.view === 'active' ? { pending: 0, confirmed: 0 } : null) })
  await controller.load()
  const pending = controller.setQuery({ view: 'history', historyStatus: null, dateFrom: null, dateTo: null, page: 1 })
  assert.equal(controller.getState().offset, 0)
  assert.deepEqual(controller.getState().orders, [])
  await pending
  assert.equal(calls.at(-1).view, 'history')
  assert.equal(calls.at(-1).status, null)
})

test('status history e datas aplicadas resetam página e são enviados sem timestamps', async () => {
  const calls = []
  const controller = controllerWith(async (query) => { calls.push(query); return response([], 0, null) }, {
    view: 'history', historyStatus: null, page: 3,
  })
  await controller.load()
  await controller.setQuery({ view: 'history', historyStatus: 'completed', dateFrom: '2026-09-01', dateTo: '2026-09-01', page: 1 })
  assert.deepEqual(calls.at(-1), {
    status: 'completed', limit: 25, offset: 0, view: 'history',
    dateFrom: '2026-09-01', dateTo: '2026-09-01',
  })
})

test('range inválido é normalizado sem request quando equivale ao estado atual', async () => {
  let calls = 0
  const controller = controllerWith(async () => { calls += 1; return response() })
  await controller.load()
  assert.equal(controller.setQuery({ view: 'active', dateFrom: '2026-09-02', dateTo: '2026-09-01', page: 1 }), false)
  assert.equal(calls, 1)
})

test('paginação usa offset combinado e página anterior restaura offset', async () => {
  const calls = []
  const controller = controllerWith(async (query) => {
    calls.push(query)
    const count = query.offset === 50 ? 10 : 25
    return response(Array.from({ length: count }, (_, index) => order(query.offset + index + 1)), 60, { pending: 60, confirmed: 0 })
  })
  await controller.load()
  await controller.setQuery({ view: 'active', page: 3 })
  assert.equal(controller.getState().offset, 50)
  await controller.setQuery({ view: 'active', page: 2 })
  assert.deepEqual(calls.map((call) => call.offset), [0, 50, 25])
})

test('refresh manual preserva query, dados e erro não remove tabela', async () => {
  const refresh = deferred()
  let calls = 0
  const controller = controllerWith(() => (++calls === 1 ? Promise.resolve(response()) : refresh.promise))
  await controller.load()
  const pending = controller.refresh()
  assert.equal(controller.getState().isRefreshing, true)
  assert.deepEqual(controller.getState().orders, [order()])
  const failure = Object.assign(new Error('safe'), { code: 'ADMIN_ORDER_TRANSPORT_ERROR' })
  refresh.reject(failure)
  assert.equal(await pending, false)
  assert.deepEqual(controller.getState().orders, [order()])
  assert.equal(controller.getState().refreshError, failure)
})

test('resposta active velha não sobrescreve history nova', async () => {
  const active = deferred()
  const history = deferred()
  const controller = controllerWith((query) => query.view === 'active' ? active.promise : history.promise)
  const requestA = controller.load()
  const requestB = controller.setQuery({ view: 'history', page: 1 })
  active.resolve(response([order(1)], 1))
  assert.equal(await requestA, false)
  history.resolve(response([order(2, 'completed')], 1, null))
  assert.equal(await requestB, true)
  assert.equal(controller.getState().view, 'history')
  assert.deepEqual(controller.getState().orders, [order(2, 'completed')])
})

test('resposta de período velho não sobrescreve período novo', async () => {
  const oldDate = deferred()
  const newDate = deferred()
  const controller = controllerWith((query) => query.dateFrom === '2026-09-01' ? oldDate.promise : newDate.promise, {
    view: 'active', dateFrom: '2026-09-01', dateTo: '2026-09-01', page: 1,
  })
  const oldRequest = controller.load()
  const newRequest = controller.setQuery({ view: 'active', dateFrom: '2026-09-02', dateTo: '2026-09-02', page: 1 })
  oldDate.resolve(response([order(1)]))
  assert.equal(await oldRequest, false)
  newDate.resolve(response([order(2)]))
  assert.equal(await newRequest, true)
  assert.equal(controller.getState().dateFrom, '2026-09-02')
  assert.deepEqual(controller.getState().orders, [order(2)])
})

test('erro inicial, retry, dispose e replay StrictMode permanecem fail-safe', async () => {
  let calls = 0
  const controller = controllerWith(async () => {
    calls += 1
    if (calls === 1) throw Object.assign(new Error('safe'), { code: 'ADMIN_ORDER_TRANSPORT_ERROR' })
    return response()
  })
  assert.equal(await controller.load(), false)
  assert.equal(await controller.refresh(), true)
  controller.cancelPending()
  assert.equal(await controller.load(), true)
  controller.dispose()
  assert.equal(await controller.load(), false)
})

test('single-flight coalesce manual e polling da mesma query', async () => {
  const request = deferred()
  let calls = 0
  const controller = controllerWith(() => { calls += 1; return request.promise })
  const initial = controller.load()
  const manual = controller.refresh('manual')
  const automatic = controller.refresh('automatic')
  assert.equal(calls, 0)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls, 1)
  request.resolve(response())
  assert.equal(await initial, true)
  assert.equal(await manual, true)
  assert.equal(await automatic, true)
  assert.equal(calls, 1)
})

test('troca de query espera request ativa terminar e executa somente a consulta mais nova', async () => {
  const active = deferred()
  const history = deferred()
  const calls = []
  const controller = controllerWith((query) => {
    calls.push(query)
    return query.view === 'active' ? active.promise : history.promise
  })
  const first = controller.load()
  await new Promise((resolve) => setImmediate(resolve))
  const second = controller.setQuery({ view: 'history', historyStatus: 'cancelled', page: 1 })
  assert.equal(calls.length, 1)
  active.resolve(response())
  assert.equal(await first, false)
  await new Promise((resolve) => setImmediate(resolve))
  assert.equal(calls.length, 2)
  history.resolve(response([], 0, null))
  assert.equal(await second, true)
})

test('sucesso atualiza snapshot, counts e lastSyncedAt; erro automático preserva todos', async () => {
  const times = [1000, 2000]
  let calls = 0
  const controller = createAdminOrderListController({
    now: () => times.shift(),
    loadRepository: async () => ({
      listOrders: async () => {
        calls += 1
        if (calls === 1) return response([order(1)], 1, { pending: 1, confirmed: 0 })
        throw Object.assign(new Error('safe'), { code: 'ADMIN_ORDER_TRANSPORT_ERROR' })
      },
    }),
  })
  await controller.load()
  assert.equal(controller.getState().lastSyncedAt, 1000)
  assert.equal(await controller.refresh('automatic'), false)
  assert.deepEqual(controller.getState().orders, [order(1)])
  assert.deepEqual(controller.getState().counts, { pending: 1, confirmed: 0 })
  assert.equal(controller.getState().lastSyncedAt, 1000)
  assert.equal(controller.getState().refreshErrorSource, 'automatic')
})

test('polling substitui snapshot para mover status e remover terminal sem merge local', async () => {
  const snapshots = [
    response([order(1, 'pending')], 1, { pending: 1, confirmed: 0 }),
    response([order(1, 'confirmed')], 1, { pending: 0, confirmed: 1 }),
    response([], 0, { pending: 0, confirmed: 0 }),
  ]
  const controller = controllerWith(async () => snapshots.shift())
  await controller.load()
  assert.equal(controller.getState().orders[0].status, 'pending')
  await controller.refresh('automatic')
  assert.deepEqual(controller.getState().orders, [order(1, 'confirmed')])
  await controller.refresh('automatic')
  assert.deepEqual(controller.getState().orders, [])
  assert.deepEqual(controller.getState().counts, { pending: 0, confirmed: 0 })
})
