import assert from 'node:assert/strict'
import test from 'node:test'
import { SupabaseAdminOrderRepository } from '../../src/repositories/supabaseAdminOrderRepository.js'
import { createAdminOrderDetailController } from '../../src/services/adminOrderDetailController.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function detail(overrides = {}) {
  return {
    id: 7,
    orderCode: 'CS-7',
    status: 'pending',
    version: 3,
    totalCents: 2500,
    customer: { name: 'Cliente', phone: '85999999999' },
    fulfillment: { type: 'pickup' },
    notes: null,
    items: [],
    createdAt: '2026-09-01T10:00:00.000Z',
    updatedAt: '2026-09-01T10:00:00.000Z',
    ...overrides,
  }
}

const failure = (code) => Object.assign(new Error('safe'), { code })

function controllerWith(repository) {
  return createAdminOrderDetailController({
    orderId: 7,
    loadRepository: async () => repository,
  })
}

test('load cobre sucesso, not found, transporte e retry', async () => {
  const transport = failure('ADMIN_ORDER_TRANSPORT_ERROR')
  let calls = 0
  const controller = controllerWith({
    getOrder: async () => {
      calls += 1
      if (calls === 1) throw transport
      return detail()
    },
  })
  assert.equal(await controller.load(), false)
  assert.equal(controller.getState().error, transport)
  assert.equal(await controller.reload(), true)
  assert.deepEqual(controller.getState().order, detail())

  const missing = controllerWith({ getOrder: async () => { throw failure('ORDER_NOT_FOUND') } })
  assert.equal(await missing.load(), false)
  assert.equal(missing.getState().error.code, 'ORDER_NOT_FOUND')
})

test('resposta tardia de load anterior é ignorada', async () => {
  const first = deferred()
  let calls = 0
  const controller = controllerWith({
    getOrder: () => (++calls === 1 ? first.promise : Promise.resolve(detail({ version: 4 }))),
  })
  const oldLoad = controller.load()
  assert.equal(await controller.load(), true)
  first.resolve(detail({ version: 2 }))
  assert.equal(await oldLoad, false)
  assert.equal(controller.getState().order.version, 4)
})

test('confirmation intent permite somente ações do status e primeiro clique não muta', async () => {
  for (const [status, allowed] of [
    ['pending', ['confirm', 'cancel']],
    ['confirmed', ['complete', 'cancel']],
    ['cancelled', []],
    ['completed', []],
  ]) {
    let mutations = 0
    const controller = controllerWith({
      getOrder: async () => detail({ status }),
      changeLifecycle: async () => { mutations += 1 },
    })
    await controller.load()
    for (const action of ['confirm', 'cancel', 'complete']) {
      const accepted = controller.startConfirmation(action)
      assert.equal(accepted, allowed.includes(action), `${status}:${action}`)
      assert.equal(mutations, 0)
      if (accepted) controller.cancelConfirmation()
    }
  }
})

for (const [action, initialStatus, finalStatus, successMessage] of [
  ['confirm', 'pending', 'confirmed', 'Pedido confirmado.'],
  ['cancel', 'pending', 'cancelled', 'Pedido cancelado.'],
  ['complete', 'confirmed', 'completed', 'Pedido concluído.'],
]) {
  test(`${action} envia id/version atuais e publica sucesso apenas após revalidation`, async () => {
    const revalidation = deferred()
    const calls = []
    let reads = 0
    const controller = controllerWith({
      getOrder: () => (++reads === 1
        ? Promise.resolve(detail({ status: initialStatus }))
        : revalidation.promise),
      changeLifecycle: async (...args) => { calls.push(args); return detail({ status: finalStatus, version: 4 }) },
    })
    await controller.load()
    assert.equal(controller.startConfirmation(action), true)
    const mutation = controller.executeLifecycle(action)
    await Promise.resolve()
    await Promise.resolve()
    assert.deepEqual(calls, [[7, 3, action]])
    assert.equal(controller.getState().order.status, initialStatus)
    assert.equal(controller.getState().successMessage, null)
    revalidation.resolve(detail({ status: finalStatus, version: 4 }))
    assert.equal(await mutation, true)
    assert.equal(controller.getState().successMessage, successMessage)
  })
}

test('mutex bloqueia double click e qualquer segunda action concorrente', async () => {
  const write = deferred()
  let mutations = 0
  let reads = 0
  const controller = controllerWith({
    getOrder: async () => detail({ status: reads++ === 0 ? 'pending' : 'confirmed', version: reads === 1 ? 3 : 4 }),
    changeLifecycle: () => { mutations += 1; return write.promise },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  const first = controller.executeLifecycle('confirm')
  const second = controller.executeLifecycle('confirm')
  assert.equal(await second, false)
  assert.equal(controller.startConfirmation('cancel'), false)
  assert.equal(mutations, 1)
  write.resolve(detail({ status: 'confirmed', version: 4 }))
  assert.equal(await first, true)
})

test('ORDER_STALE informa, recarrega nova version e nunca repete mutation', async () => {
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: async () => detail({ version: ++reads === 1 ? 3 : 8, status: reads === 1 ? 'pending' : 'confirmed' }),
    changeLifecycle: async () => { mutations += 1; throw failure('ORDER_STALE') },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(mutations, 1)
  assert.equal(reads, 2)
  assert.equal(controller.getState().order.version, 8)
  assert.equal(controller.getState().lifecycleConflict.code, 'ORDER_STALE')
  assert.equal(controller.getState().lifecycleConflict.reloadFailed, false)
  assert.equal(controller.getState().confirmationIntent, null)
  assert.equal(controller.getState().requiresReload, false)
})

test('PostgREST ORDER_STALE percorre repository, controller e subscriber sem perder conflito', async () => {
  const rpcCalls = []
  let reads = 0
  const client = {
    schema(schema) {
      assert.equal(schema, 'api')
      return {
        async rpc(name, args) {
          rpcCalls.push({ name, args })
          if (name === 'admin_change_order_lifecycle') {
            return {
              data: null,
              error: {
                code: '40001',
                message: 'ORDER_STALE',
                details: 'The row version no longer matches.',
                hint: 'Reload the order and retry explicitly.',
              },
            }
          }
          reads += 1
          return {
            data: detail({
              status: reads === 1 ? 'pending' : 'confirmed',
              version: reads === 1 ? 1 : 2,
            }),
            error: null,
          }
        },
      }
    },
  }
  const controller = createAdminOrderDetailController({
    orderId: 7,
    loadRepository: async () => new SupabaseAdminOrderRepository(client),
  })
  const snapshots = []
  const unsubscribe = controller.subscribe((snapshot) => snapshots.push(snapshot))

  assert.equal(await controller.load(), true)
  rpcCalls.length = 0
  assert.equal(controller.startConfirmation('confirm'), true)
  assert.equal(await controller.executeLifecycle('confirm'), false)
  unsubscribe()

  const submittingIndex = snapshots.findIndex((snapshot) =>
    snapshot.order?.status === 'pending' && snapshot.isMutating)
  const conflictIndex = snapshots.findIndex((snapshot) =>
    snapshot.lifecycleConflict?.code === 'ORDER_STALE' && !snapshot.isRefreshing)
  const reloadingIndex = snapshots.findIndex((snapshot) =>
    snapshot.lifecycleConflict?.code === 'ORDER_STALE' && snapshot.isRefreshing)
  const recoveredIndex = snapshots.findIndex((snapshot) =>
    snapshot.order?.status === 'confirmed' && snapshot.order.version === 2 &&
    snapshot.lifecycleConflict?.code === 'ORDER_STALE' && !snapshot.isRefreshing)

  assert.ok(submittingIndex >= 0)
  assert.ok(conflictIndex > submittingIndex)
  assert.ok(reloadingIndex > conflictIndex)
  assert.ok(recoveredIndex > reloadingIndex)
  assert.notEqual(snapshots[conflictIndex - 1], snapshots[conflictIndex])
  assert.notEqual(snapshots[conflictIndex], snapshots[reloadingIndex])
  assert.notEqual(snapshots[reloadingIndex], snapshots[recoveredIndex])
  assert.equal(snapshots[recoveredIndex].successMessage, null)
  assert.equal(rpcCalls.filter(({ name }) => name === 'admin_change_order_lifecycle').length, 1)
  assert.equal(rpcCalls.filter(({ name }) => name === 'admin_get_order').length, 1)
})

for (const [remoteStatus, remoteVersion] of [['confirmed', 2], ['pending', 1]]) {
  test(`504 revalida ${remoteStatus} v${remoteVersion} sem repetir lifecycle`, async () => {
    const recovery = deferred()
    const rpcCalls = []
    let reads = 0
    const client = {
      schema() {
        return {
          async rpc(name, args) {
            rpcCalls.push({ name, args })
            if (name === 'admin_change_order_lifecycle') {
              return {
                data: null,
                error: { message: 'upstream request timeout' },
                status: 504,
                statusText: 'Gateway Timeout',
              }
            }
            reads += 1
            if (reads === 1) return { data: detail({ version: 1 }), error: null, status: 200 }
            return recovery.promise
          },
        }
      },
    }
    const controller = createAdminOrderDetailController({
      orderId: 7,
      loadRepository: async () => new SupabaseAdminOrderRepository(client),
    })
    await controller.load()
    rpcCalls.length = 0
    let resolveUncertainty
    const uncertaintyPublished = new Promise((resolve) => { resolveUncertainty = resolve })
    const unsubscribe = controller.subscribe((snapshot) => {
      if (snapshot.remoteStateUncertain && snapshot.isRefreshing) resolveUncertainty()
    })
    controller.startConfirmation('confirm')
    const mutation = controller.executeLifecycle('confirm')
    await uncertaintyPublished

    assert.equal(controller.getState().remoteStateUncertain, true)
    assert.equal(controller.getState().isRefreshing, true)
    assert.equal(controller.getState().confirmationIntent, null)
    assert.equal(controller.startConfirmation('confirm'), false)
    assert.equal(await controller.executeLifecycle('confirm'), false)
    recovery.resolve({
      data: detail({ status: remoteStatus, version: remoteVersion }),
      error: null,
      status: 200,
    })
    assert.equal(await mutation, false)
    unsubscribe()

    assert.equal(controller.getState().order.status, remoteStatus)
    assert.equal(controller.getState().order.version, remoteVersion)
    assert.equal(controller.getState().remoteStateUncertain, false)
    assert.equal(controller.getState().requiresReload, false)
    assert.equal(rpcCalls.filter(({ name }) => name === 'admin_change_order_lifecycle').length, 1)
    assert.equal(rpcCalls.filter(({ name }) => name === 'admin_get_order').length, 1)
  })
}

test('504 seguido de GET falho mantém bloqueio até refresh manual confirmar estado', async () => {
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: async () => {
      reads += 1
      if (reads === 1) return detail({ version: 1 })
      if (reads === 2) throw failure('ADMIN_ORDER_TRANSPORT_ERROR')
      return detail({ status: 'confirmed', version: 2 })
    },
    changeLifecycle: async () => {
      mutations += 1
      throw failure('ADMIN_ORDER_TRANSPORT_ERROR')
    },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  assert.equal(await controller.executeLifecycle('confirm'), false)

  assert.equal(controller.getState().order.status, 'pending')
  assert.equal(controller.getState().remoteStateUncertain, true)
  assert.equal(controller.getState().requiresReload, true)
  assert.equal(controller.startConfirmation('confirm'), false)
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(mutations, 1)

  assert.equal(await controller.reload(), true)
  assert.equal(controller.getState().order.status, 'confirmed')
  assert.equal(controller.getState().order.version, 2)
  assert.equal(controller.getState().remoteStateUncertain, false)
  assert.equal(controller.getState().requiresReload, false)
  assert.equal(controller.startConfirmation('complete'), true)
  assert.equal(mutations, 1)
})

test('conflito com reload automático falho bloqueia até refresh manual bem-sucedido', async () => {
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: async () => {
      reads += 1
      if (reads === 1) return detail({ version: 1 })
      if (reads === 2) throw failure('ADMIN_ORDER_TRANSPORT_ERROR')
      return detail({ status: 'confirmed', version: 2 })
    },
    changeLifecycle: async () => { mutations += 1; throw failure('ORDER_STALE') },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(controller.getState().order.status, 'pending')
  assert.deepEqual(controller.getState().lifecycleConflict, {
    code: 'ORDER_STALE', reloadFailed: true,
  })
  assert.equal(controller.getState().requiresReload, true)
  assert.equal(controller.startConfirmation('confirm'), false)
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(mutations, 1)

  assert.equal(await controller.reload(), true)
  assert.equal(controller.getState().order.status, 'confirmed')
  assert.equal(controller.getState().order.version, 2)
  assert.equal(controller.getState().requiresReload, false)
  assert.equal(controller.getState().lifecycleConflict.reloadFailed, false)
  assert.equal(controller.startConfirmation('complete'), true)
})

test('reload manual mais novo vence reload automático de conflito', async () => {
  const automaticReload = deferred()
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: () => {
      reads += 1
      if (reads === 1) return Promise.resolve(detail({ version: 1 }))
      if (reads === 2) return automaticReload.promise
      return Promise.resolve(detail({ status: 'confirmed', version: 2 }))
    },
    changeLifecycle: async () => { mutations += 1; throw failure('ORDER_STALE') },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  const recovery = controller.executeLifecycle('confirm')
  await Promise.resolve()
  await Promise.resolve()
  assert.equal(controller.getState().isRefreshing, true)
  assert.equal(await controller.reload(), true)
  automaticReload.resolve(detail({ status: 'pending', version: 1 }))
  assert.equal(await recovery, false)
  assert.equal(controller.getState().order.status, 'confirmed')
  assert.equal(controller.getState().order.version, 2)
  assert.equal(mutations, 1)
})

test('falha de transporte pós-mutation bloqueia lifecycle até reload manual bem-sucedido', async () => {
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: async () => {
      reads += 1
      if (reads === 1) return detail()
      if (reads === 2) throw failure('ADMIN_ORDER_TRANSPORT_ERROR')
      return detail({ status: 'confirmed', version: 4 })
    },
    changeLifecycle: async () => { mutations += 1; return detail({ status: 'confirmed', version: 4 }) },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(controller.getState().remoteConfirmationFailed, true)
  assert.equal(controller.startConfirmation('confirm'), false)
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(mutations, 1)
  assert.equal(await controller.reload(), true)
  assert.equal(controller.getState().remoteConfirmationFailed, false)
  assert.equal(controller.getState().order.version, 4)
})

test('status errado ou version não maior na revalidation nunca publica sucesso', async () => {
  for (const revalidated of [detail({ status: 'pending', version: 4 }), detail({ status: 'confirmed', version: 3 })]) {
    let reads = 0
    const controller = controllerWith({
      getOrder: async () => (++reads === 1 ? detail() : revalidated),
      changeLifecycle: async () => detail({ status: 'confirmed', version: 4 }),
    })
    await controller.load()
    controller.startConfirmation('confirm')
    assert.equal(await controller.executeLifecycle('confirm'), false)
    assert.equal(controller.getState().remoteConfirmationFailed, true)
    assert.equal(controller.getState().successMessage, null)
  }
})

for (const code of ['INSUFFICIENT_STOCK', 'INVALID_INVENTORY', 'INVENTORY_OVERFLOW']) {
  test(`${code} não altera estado nem tenta mutation novamente`, async () => {
    let mutations = 0
    const controller = controllerWith({
      getOrder: async () => detail(),
      changeLifecycle: async () => { mutations += 1; throw failure(code) },
    })
    await controller.load()
    controller.startConfirmation('confirm')
    assert.equal(await controller.executeLifecycle('confirm'), false)
    assert.equal(controller.getState().order.status, 'pending')
    assert.equal(controller.getState().mutationError.code, code)
    assert.equal(mutations, 1)
  })
}

for (const code of ['PRODUCT_UNAVAILABLE', 'PRODUCT_NOT_PUBLIC', 'PRODUCT_NOT_FOUND', 'SALE_TYPE_MISMATCH']) {
  test(`${code} preserva snapshot e não faz retry automático`, async () => {
    let mutations = 0
    const controller = controllerWith({
      getOrder: async () => detail(),
      changeLifecycle: async () => { mutations += 1; throw failure(code) },
    })
    await controller.load()
    controller.startConfirmation('confirm')
    await controller.executeLifecycle('confirm')
    assert.equal(controller.getState().order.version, 3)
    assert.equal(controller.getState().mutationError.code, code)
    assert.equal(mutations, 1)
  })
}

test('INVALID_ORDER_TRANSITION recarrega sem retry da mutation', async () => {
  let reads = 0
  let mutations = 0
  const controller = controllerWith({
    getOrder: async () => detail({ status: ++reads === 1 ? 'pending' : 'cancelled', version: reads === 1 ? 3 : 4 }),
    changeLifecycle: async () => { mutations += 1; throw failure('INVALID_ORDER_TRANSITION') },
  })
  await controller.load()
  controller.startConfirmation('confirm')
  assert.equal(await controller.executeLifecycle('confirm'), false)
  assert.equal(mutations, 1)
  assert.equal(reads, 2)
  assert.equal(controller.getState().order.status, 'cancelled')
  assert.equal(controller.getState().lifecycleConflict.code, 'INVALID_ORDER_TRANSITION')
  assert.equal(controller.getState().lifecycleConflict.reloadFailed, false)
  assert.equal(controller.getState().confirmationIntent, null)
})
