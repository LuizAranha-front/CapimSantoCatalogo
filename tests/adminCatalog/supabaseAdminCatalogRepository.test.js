import assert from 'node:assert/strict'
import test from 'node:test'
import { ADMIN_CATALOG_REPOSITORY_METHODS } from '../../src/repositories/adminCatalogRepository.js'
import {
  AdminCatalogRepositoryError,
  SupabaseAdminCatalogRepository,
  createSupabaseAdminCatalogRepository,
} from '../../src/repositories/supabaseAdminCatalogRepository.js'

const timestamp = '2026-08-30T14:00:00Z'

function createClient(results) {
  const calls = []
  return {
    calls,
    client: {
      schema(schemaName) {
        calls.push(['schema', schemaName])
        return {
          async rpc(rpcName) {
            calls.push(['rpc', rpcName])
            return results[rpcName]
          },
        }
      },
    },
  }
}

function category() {
  return {
    id: 'category-1', name: 'Categoria', sortOrder: 1, version: 1,
    createdAt: timestamp, updatedAt: timestamp,
  }
}

test('lista categorias e produtos somente por RPCs do schema api', async () => {
  const { client, calls } = createClient({
    admin_list_categories: { data: [category()], error: null },
    admin_list_products: { data: [], error: null },
  })
  const repository = new SupabaseAdminCatalogRepository(client)

  assert.deepEqual(await repository.listCategories(), [category()])
  assert.deepEqual(await repository.listProducts(), [])
  assert.deepEqual(calls, [
    ['schema', 'api'], ['rpc', 'admin_list_categories'],
    ['schema', 'api'], ['rpc', 'admin_list_products'],
  ])
})

test('erro RPC não vira lista vazia nem expõe detalhes backend', async () => {
  const { client } = createClient({
    admin_list_categories: {
      data: null,
      error: { code: 'XX000', status: 500, message: 'token=secret internal detail' },
    },
  })
  const repository = new SupabaseAdminCatalogRepository(client)

  await assert.rejects(repository.listCategories(), (error) => {
    const serialized = JSON.stringify(error)
    return error instanceof AdminCatalogRepositoryError &&
      error.code === 'ADMIN_CATALOG_BACKEND_ERROR' &&
      !serialized.includes('secret')
  })
})

test('ACTIVE_ADMIN_REQUIRED é normalizado explicitamente', async () => {
  const { client } = createClient({
    admin_list_products: {
      data: null,
      error: { code: 'P0001', status: 400, message: 'ACTIVE_ADMIN_REQUIRED' },
    },
  })
  const repository = new SupabaseAdminCatalogRepository(client)
  await assert.rejects(
    repository.listProducts(),
    (error) => error.code === 'ACTIVE_ADMIN_REQUIRED',
  )
})

test('falha de transporte é distinguida', async () => {
  const repository = new SupabaseAdminCatalogRepository({
    schema() {
      return { rpc: async () => { throw new TypeError('Failed to fetch secret-url') } }
    },
  })
  await assert.rejects(
    repository.listCategories(),
    (error) => error.code === 'ADMIN_CATALOG_TRANSPORT_ERROR' &&
      !JSON.stringify(error).includes('secret-url'),
  )
})

test('resposta malformada é normalizada e não vira []', async () => {
  const { client } = createClient({
    admin_list_categories: { data: { categories: [] }, error: null },
  })
  const repository = new SupabaseAdminCatalogRepository(client)
  await assert.rejects(
    repository.listCategories(),
    (error) => error.code === 'MALFORMED_RESPONSE' && error.technical.path === 'categories',
  )
})

test('contrato e implementação expõem somente os dois reads', () => {
  assert.deepEqual(ADMIN_CATALOG_REPOSITORY_METHODS, ['listCategories', 'listProducts'])
  const { client } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  for (const method of ['createCategory', 'updateCategory', 'createProduct', 'updateProduct', 'deleteProduct']) {
    assert.equal(typeof repository[method], 'undefined')
  }
})

test('factory usa client existente por caminho lazy e continua injetável', async () => {
  const { client } = createClient({})
  const clientOptions = { env: 'test-env' }
  let receivedOptions
  const repository = await createSupabaseAdminCatalogRepository({
    clientOptions,
    getClient(options) {
      receivedOptions = options
      return client
    },
  })

  assert.equal(receivedOptions, clientOptions)
  assert.ok(repository instanceof SupabaseAdminCatalogRepository)
})
