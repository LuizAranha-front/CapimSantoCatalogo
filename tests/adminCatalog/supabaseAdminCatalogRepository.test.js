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
          async rpc(...args) {
            const [rpcName] = args
            calls.push(['rpc', ...args])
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

test('contrato expõe os dois reads e somente createCategory como write', () => {
  assert.deepEqual(
    ADMIN_CATALOG_REPOSITORY_METHODS,
    ['listCategories', 'listProducts', 'createCategory'],
  )
  const { client } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  assert.equal(typeof repository.createCategory, 'function')
  for (const method of ['updateCategory', 'deleteCategory', 'createProduct', 'updateProduct', 'deleteProduct']) {
    assert.equal(typeof repository[method], 'undefined')
  }
})

test('createCategory chama RPC exato, envia name e retorna allowlist sem normalizedName', async () => {
  const { client, calls } = createClient({
    admin_create_category: {
      data: {
        id: 'cha-verde', name: 'Chá Verde', normalizedName: 'cha-verde',
        sortOrder: 0, version: 1, ignored: 'value',
      },
      error: null,
    },
  })
  const repository = new SupabaseAdminCatalogRepository(client)
  const result = await repository.createCategory('  Chá Verde  ')
  assert.deepEqual(calls, [
    ['schema', 'api'],
    ['rpc', 'admin_create_category', { name: '  Chá Verde  ' }],
  ])
  assert.deepEqual(result, {
    id: 'cha-verde', name: 'Chá Verde', sortOrder: 0, version: 1,
  })
  assert.equal(Object.hasOwn(result, 'normalizedName'), false)
})

test('createCategory normaliza erros conhecidos sem detalhes sensíveis', async () => {
  const cases = [
    ['22023', 'INVALID_CATEGORY_NAME', 'INVALID_CATEGORY_NAME'],
    ['22023', 'INVALID_CATEGORY_ID', 'INVALID_CATEGORY_ID'],
    ['23505', 'native duplicate detail secret', 'CATEGORY_ALREADY_EXISTS'],
    ['42501', 'ACTIVE_ADMIN_REQUIRED', 'ACTIVE_ADMIN_REQUIRED'],
  ]
  for (const [code, message, expectedCode] of cases) {
    const { client } = createClient({
      admin_create_category: {
        data: null,
        error: { code, message, status: 400, details: 'token=secret' },
      },
    })
    const repository = new SupabaseAdminCatalogRepository(client)
    await assert.rejects(repository.createCategory('Categoria'), (error) => (
      error.code === expectedCode && !JSON.stringify(error).includes('secret')
    ))
  }
})

test('createCategory distingue transporte, backend e resposta malformada', async () => {
  const transportRepository = new SupabaseAdminCatalogRepository({
    schema() {
      return { rpc: async () => { throw new TypeError('network secret') } }
    },
  })
  await assert.rejects(
    transportRepository.createCategory('Categoria'),
    (error) => error.code === 'ADMIN_CATALOG_TRANSPORT_ERROR',
  )

  for (const [response, expectedCode] of [
    [{ data: null, error: { code: 'XX000', message: 'internal' } }, 'ADMIN_CATALOG_BACKEND_ERROR'],
    [{ data: { id: 'x' }, error: null }, 'MALFORMED_RESPONSE'],
  ]) {
    const { client } = createClient({ admin_create_category: response })
    const repository = new SupabaseAdminCatalogRepository(client)
    await assert.rejects(
      repository.createCategory('Categoria'),
      (error) => error.code === expectedCode,
    )
  }
})

test('repository administrativo não acessa private ou localStorage', async () => {
  const source = await import('node:fs/promises').then(({ readFile }) => readFile(
    new URL('../../src/repositories/supabaseAdminCatalogRepository.js', import.meta.url),
    'utf8',
  ))
  assert.doesNotMatch(source, /private\.|localStorage/)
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
