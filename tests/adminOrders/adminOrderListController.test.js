import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_ORDER_PAGE_SIZE,
  createAdminOrderListController,
} from '../../src/services/adminOrderListController.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function order(id = 1) {
  return { id, orderCode: `code-${id}` }
}

function controllerWith(listOrders) {
  return createAdminOrderListController({
    loadRepository: async () => ({ listOrders }),
  })
}

test('primeira carga usa filtro null, limit 25 e offset 0', async () => {
  const calls = []
  const controller = controllerWith(async (query) => {
    calls.push(query)
    return { orders: [order()], totalCount: 1 }
  })
  const loading = controller.load()
  assert.equal(controller.getState().isLoading, true)
  assert.equal(await loading, true)
  assert.deepEqual(calls, [{ status: null, limit: ADMIN_ORDER_PAGE_SIZE, offset: 0 }])
  assert.deepEqual(controller.getState().orders, [order()])
})

test('troca de filtro reseta offset, substitui dados e envia status técnico', async () => {
  const calls = []
  const controller = controllerWith(async (query) => {
    calls.push(query)
    return { orders: [order(calls.length)], totalCount: 60 }
  })
  await controller.load()
  await controller.nextPage()
  assert.equal(controller.getState().offset, 25)
  const filterRequest = controller.setStatus('confirmed')
  assert.equal(controller.getState().offset, 0)
  assert.deepEqual(controller.getState().orders, [])
  await filterRequest
  assert.deepEqual(calls.at(-1), { status: 'confirmed', limit: 25, offset: 0 })
  assert.equal(controller.setStatus('other'), false)
})

test('next e previous respeitam limites e última página parcial', async () => {
  const calls = []
  const controller = controllerWith(async (query) => {
    calls.push(query)
    const count = query.offset === 50 ? 10 : 25
    return { orders: Array.from({ length: count }, (_, index) => order(query.offset + index + 1)), totalCount: 60 }
  })
  await controller.load()
  assert.equal(controller.previousPage(), false)
  await controller.nextPage()
  await controller.nextPage()
  assert.equal(controller.getState().offset, 50)
  assert.equal(controller.getState().orders.length, 10)
  assert.equal(controller.nextPage(), false)
  await controller.previousPage()
  assert.equal(controller.getState().offset, 25)
  assert.deepEqual(calls.map((call) => call.offset), [0, 25, 50, 25])
})

test('refresh mantém dados anteriores e erro de refresh não os remove', async () => {
  const refresh = deferred()
  let calls = 0
  const controller = controllerWith(() => {
    calls += 1
    return calls === 1
      ? Promise.resolve({ orders: [order()], totalCount: 1 })
      : refresh.promise
  })
  await controller.load()
  const pending = controller.refresh()
  assert.equal(controller.getState().isRefreshing, true)
  assert.deepEqual(controller.getState().orders, [order()])
  const failure = Object.assign(new Error('safe'), { code: 'ADMIN_ORDER_TRANSPORT_ERROR' })
  refresh.reject(failure)
  assert.equal(await pending, false)
  assert.deepEqual(controller.getState().orders, [order()])
  assert.equal(controller.getState().error, null)
  assert.equal(controller.getState().refreshError, failure)
})

test('refresh de resultado vazio também é não bloqueante', async () => {
  const refresh = deferred()
  let calls = 0
  const controller = controllerWith(() => (++calls === 1
    ? Promise.resolve({ orders: [], totalCount: 0 })
    : refresh.promise))
  await controller.load()
  const pending = controller.refresh()
  assert.equal(controller.getState().isLoading, false)
  assert.equal(controller.getState().isRefreshing, true)
  refresh.resolve({ orders: [], totalCount: 0 })
  await pending
})

test('erro inicial mostra erro bloqueante e retry pode recuperar', async () => {
  let calls = 0
  const failure = Object.assign(new Error('safe'), { code: 'ADMIN_ORDER_TRANSPORT_ERROR' })
  const controller = controllerWith(async () => {
    calls += 1
    if (calls === 1) throw failure
    return { orders: [order()], totalCount: 1 }
  })
  assert.equal(await controller.load(), false)
  assert.equal(controller.getState().error, failure)
  assert.deepEqual(controller.getState().orders, [])
  assert.equal(await controller.refresh(), true)
  assert.equal(controller.getState().error, null)
  assert.deepEqual(controller.getState().orders, [order()])
})

test('race A/B ignora resposta velha depois de troca rápida de filtro', async () => {
  const allRequest = deferred()
  const pendingRequest = deferred()
  const calls = []
  const controller = controllerWith((query) => {
    calls.push(query)
    return query.status === null ? allRequest.promise : pendingRequest.promise
  })
  const requestA = controller.load()
  const requestB = controller.setStatus('pending')
  pendingRequest.resolve({ orders: [order(2)], totalCount: 1 })
  assert.equal(await requestB, true)
  allRequest.resolve({ orders: [order(1)], totalCount: 1 })
  assert.equal(await requestA, false)
  assert.equal(controller.getState().status, 'pending')
  assert.deepEqual(controller.getState().orders, [order(2)])
  assert.deepEqual(calls.map((call) => call.status), [null, 'pending'])
})

test('dispose ignora resposta tardia', async () => {
  const request = deferred()
  const controller = controllerWith(() => request.promise)
  const pending = controller.load()
  controller.dispose()
  request.resolve({ orders: [order()], totalCount: 1 })
  assert.equal(await pending, false)
})

test('cancelPending ignora request antigo e permite novo load no replay de effect', async () => {
  const oldRequest = deferred()
  let calls = 0
  const controller = controllerWith(() => {
    calls += 1
    return calls === 1
      ? oldRequest.promise
      : Promise.resolve({ orders: [order(2)], totalCount: 1 })
  })
  const stale = controller.load()
  controller.cancelPending()
  assert.equal(await controller.load(), true)
  oldRequest.resolve({ orders: [order(1)], totalCount: 1 })
  assert.equal(await stale, false)
  assert.deepEqual(controller.getState().orders, [order(2)])
})
