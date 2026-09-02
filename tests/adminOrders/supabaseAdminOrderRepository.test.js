import assert from 'node:assert/strict'
import test from 'node:test'
import {
  AdminOrderRepositoryError,
  SupabaseAdminOrderRepository,
  createSupabaseAdminOrderRepository,
} from '../../src/repositories/supabaseAdminOrderRepository.js'

const timestamp = '2026-09-01T12:00:00.000Z'

function listResponse() {
  return {
    orders: [{
      id: 1, orderCode: 'code', status: 'pending', version: 1,
      customerName: 'Cliente', fulfillmentType: 'pickup', totalCents: 1000,
      itemCount: 1, createdAt: timestamp, updatedAt: timestamp,
    }],
    totalCount: 1,
    counts: null,
  }
}

function detailResponse(overrides = {}) {
  return {
    id: 1, orderCode: 'code', status: 'pending', version: 1, totalCents: 1000,
    customer: { name: 'Cliente', phone: '85984198855' },
    fulfillment: { type: 'pickup' }, notes: null,
    items: [{
      id: 1, productId: 2, productName: 'Produto', productSku: 'CS-00002',
      saleType: 'unit', quantity: 2, selectionPriceCents: 500,
      lineTotalCents: 1000, inventoryQuantity: 2,
    }],
    createdAt: timestamp, updatedAt: timestamp,
    ...overrides,
  }
}

function clientWith(response) {
  const calls = []
  return {
    calls,
    schema(schema) {
      assert.equal(schema, 'api')
      return {
        async rpc(name, args) {
          calls.push({ name, args })
          return typeof response === 'function' ? response(name, args) : response
        },
      }
    },
  }
}

test('list chama exatamente um RPC com filtro e paginação e mapeia', async () => {
  const client = clientWith({ data: listResponse(), error: null })
  const result = await new SupabaseAdminOrderRepository(client)
    .listOrders({ status: 'cancelled', limit: 25, offset: 50, view: 'history', dateFrom: '2026-09-01', dateTo: '2026-09-30' })
  assert.equal(result.totalCount, 1)
  assert.deepEqual(client.calls, [{
    name: 'admin_list_orders',
    args: {
      status_filter: 'cancelled', limit_count: 25, offset_count: 50,
      view_filter: 'history', date_from: '2026-09-01', date_to: '2026-09-30',
    },
  }])
})

test('list usa defaults locais e rejeita filtros sem chamar backend', async () => {
  const client = clientWith({ data: listResponse(), error: null })
  await new SupabaseAdminOrderRepository(client).listOrders()
  assert.deepEqual(client.calls[0].args, {
    status_filter: null, limit_count: 25, offset_count: 0,
    view_filter: 'all', date_from: null, date_to: null,
  })
  for (const options of [
    { status: 'other' }, { view: 'other' }, { status: 'cancelled', view: 'active' },
    { status: 'pending', view: 'history' }, { dateFrom: '01/09/2026' },
    { dateFrom: '2026-09-02', dateTo: '2026-09-01' },
    { limit: 0 }, { limit: 101 }, { offset: -1 },
  ]) {
    await assert.rejects(
      new SupabaseAdminOrderRepository(client).listOrders(options),
      (error) => error.code === 'INVALID_ORDER_INPUT',
    )
  }
  assert.equal(client.calls.length, 1)
})

test('get e lifecycle fazem uma única chamada com payload exato', async () => {
  const client = clientWith((name) => ({
    data: detailResponse(name === 'admin_change_order_lifecycle'
      ? { status: 'confirmed', version: 2 }
      : {}),
    error: null,
  }))
  const repository = new SupabaseAdminOrderRepository(client)
  assert.equal((await repository.getOrder(1)).id, 1)
  assert.equal((await repository.changeLifecycle(1, 1, 'confirm')).status, 'confirmed')
  assert.deepEqual(client.calls, [
    { name: 'admin_get_order', args: { order_id: 1 } },
    {
      name: 'admin_change_order_lifecycle',
      args: { order_id: 1, expected_version: 1, action: 'confirm' },
    },
  ])
})

test('inputs get/lifecycle inválidos não chamam RPC', async () => {
  const client = clientWith({ data: detailResponse(), error: null })
  const repository = new SupabaseAdminOrderRepository(client)
  await assert.rejects(repository.getOrder(0), (error) => error.code === 'INVALID_ORDER_INPUT')
  await assert.rejects(
    repository.changeLifecycle(1, 0, 'confirm'),
    (error) => error.code === 'INVALID_ORDER_INPUT',
  )
  await assert.rejects(
    repository.changeLifecycle(1, 1, 'publish'),
    (error) => error.code === 'INVALID_ORDER_INPUT',
  )
  assert.equal(client.calls.length, 0)
})

test('normaliza auth, stale nos dois SQLSTATEs e erros de negócio', async () => {
  const errors = [
    [{ code: '42501', message: 'ACTIVE_ADMIN_REQUIRED' }, 'ACTIVE_ADMIN_REQUIRED'],
    [{ code: '40001', message: 'ORDER_STALE' }, 'ORDER_STALE'],
    [{ code: '22023', message: 'ORDER_STALE' }, 'ORDER_STALE'],
    [{ code: 'P0001', message: 'INSUFFICIENT_STOCK' }, 'INSUFFICIENT_STOCK'],
    [{ code: 'P0001', message: 'INVALID_INVENTORY' }, 'INVALID_INVENTORY'],
    [{ code: 'P0001', message: 'PRODUCT_UNAVAILABLE' }, 'PRODUCT_UNAVAILABLE'],
    [{ code: 'P0001', message: 'PRODUCT_NOT_PUBLIC' }, 'PRODUCT_NOT_PUBLIC'],
    [{ code: 'P0001', message: 'PRODUCT_NOT_FOUND' }, 'PRODUCT_NOT_FOUND'],
    [{ code: 'P0001', message: 'SALE_TYPE_MISMATCH' }, 'SALE_TYPE_MISMATCH'],
    [{ code: '22003', message: 'INVENTORY_OVERFLOW' }, 'INVENTORY_OVERFLOW'],
    [{ code: '22023', message: 'INVALID_ORDER_TRANSITION' }, 'INVALID_ORDER_TRANSITION'],
    [{ code: 'P0001', message: 'ORDER_NOT_FOUND' }, 'ORDER_NOT_FOUND'],
  ]
  for (const [backendError, expectedCode] of errors) {
    const client = clientWith({ data: null, error: backendError })
    await assert.rejects(
      new SupabaseAdminOrderRepository(client).getOrder(1),
      (error) => error instanceof AdminOrderRepositoryError && error.code === expectedCode,
    )
  }
})

test('normaliza shapes PostgREST completos de conflito sem misturar os códigos', async () => {
  const cases = [
    [{
      code: '40001',
      message: 'ORDER_STALE',
      details: null,
      hint: null,
    }, 'ORDER_STALE'],
    [{
      code: '22023',
      message: 'INVALID_ORDER_TRANSITION',
      details: null,
      hint: null,
    }, 'INVALID_ORDER_TRANSITION'],
  ]
  for (const [postgrestError, expectedCode] of cases) {
    const client = clientWith({ data: null, error: postgrestError, status: 400 })
    await assert.rejects(
      new SupabaseAdminOrderRepository(client).changeLifecycle(1, 1, 'confirm'),
      (error) => {
        assert.equal(error.code, expectedCode)
        assert.deepEqual(error.technical, { code: postgrestError.code, status: 400 })
        assert.doesNotMatch(error.message, /SQL|private\.|details|hint/i)
        return true
      },
    )
  }
})

test('lifecycle preserva 504 com body texto como erro de transporte', async () => {
  const client = clientWith({
    data: null,
    error: { message: 'upstream request timeout' },
    status: 504,
    statusText: 'Gateway Timeout',
  })
  await assert.rejects(
    new SupabaseAdminOrderRepository(client).changeLifecycle(1, 1, 'confirm'),
    (error) => {
      assert.equal(error.code, 'ADMIN_ORDER_TRANSPORT_ERROR')
      assert.deepEqual(error.technical, { code: null, status: 504 })
      assert.doesNotMatch(error.message, /upstream|timeout/i)
      return true
    },
  )
  assert.equal(client.calls.length, 1)
})

test('não converte 22023 genérico em stale e normaliza transporte', async () => {
  const generic = clientWith({ data: null, error: { code: '22023', message: 'OTHER' } })
  await assert.rejects(
    new SupabaseAdminOrderRepository(generic).getOrder(1),
    (error) => error.code === 'ADMIN_ORDER_BACKEND_ERROR',
  )
  const transport = clientWith({ data: null, error: { code: 'PGRST001', message: 'secret' } })
  await assert.rejects(
    new SupabaseAdminOrderRepository(transport).getOrder(1),
    (error) => error.code === 'ADMIN_ORDER_TRANSPORT_ERROR',
  )
})

test('normaliza resposta malformada sem incluir PII', async () => {
  const client = clientWith({ data: detailResponse({ customer: null }), error: null })
  await assert.rejects(new SupabaseAdminOrderRepository(client).getOrder(1), (error) => {
    assert.equal(error.code, 'MALFORMED_RESPONSE')
    assert.equal(error.technical.path, 'order.customer')
    assert.doesNotMatch(error.message, /phone|Cliente|859/)
    return true
  })
})

test('factory usa client central injetado e retorna repository', async () => {
  const client = clientWith({ data: listResponse(), error: null })
  let calls = 0
  const repository = await createSupabaseAdminOrderRepository({
    getClient: () => { calls += 1; return client },
  })
  assert.ok(repository instanceof SupabaseAdminOrderRepository)
  assert.equal(calls, 1)
})
