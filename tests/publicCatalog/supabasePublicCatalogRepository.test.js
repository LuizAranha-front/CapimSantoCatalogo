import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  PublicCatalogRepositoryError,
  SupabasePublicCatalogRepository,
  createSupabasePublicCatalogRepository,
} from '../../src/repositories/supabasePublicCatalogRepository.js'

function productDto() {
  return {
    id: 7, slug: 'produto', name: 'Produto',
    category: { id: 'categoria', name: 'Categoria' },
    isAvailable: true, isFeatured: false, saleType: 'bulk',
    pricePolicy: { mode: 'per_kg', priceCents: 1000, currency: 'BRL' },
    imagePrimary: null, shortDescription: null, description: null,
    usageSuggestion: null, properties: [], cautions: null,
    ingredients: null, glutenStatement: null, sortOrder: 10,
    availabilityStatus: 'available',
    inventory: { trackingMode: 'tracked', availableQuantity: 12 },
  }
}

function createClient(results) {
  const calls = []
  return {
    calls,
    client: {
      schema(schemaName) {
        calls.push(['schema', schemaName])
        return {
          async rpc(...args) {
            calls.push(['rpc', ...args])
            return results[args[0]]
          },
        }
      },
    },
  }
}

test('chama RPCs públicos exatos sem argumentos inventados', async () => {
  const { client, calls } = createClient({
    list_public_categories: { data: [{ id: 'categoria', name: 'Categoria' }], error: null },
    list_public_products: { data: [productDto()], error: null },
  })
  const repository = new SupabasePublicCatalogRepository(client)
  assert.deepEqual(await repository.listCategories(), [{ id: 'categoria', name: 'Categoria' }])
  const result = await repository.listProducts()
  assert.equal(result.products.length, 1)
  assert.equal(result.inventory.length, 1)
  assert.deepEqual(calls, [
    ['schema', 'api'], ['rpc', 'list_public_categories'],
    ['schema', 'api'], ['rpc', 'list_public_products'],
  ])
})

test('um único retorno de produtos gera Product e Inventory', async () => {
  const { client } = createClient({ list_public_products: { data: [productDto()], error: null } })
  const result = await new SupabasePublicCatalogRepository(client).listProducts()
  assert.equal(result.products[0].id, 7)
  assert.equal(result.products[0].status, 'active')
  assert.deepEqual(result.inventory[0], {
    productId: 7, trackingMode: 'tracked', stockUnit: 'gram', availableQuantity: 12,
  })
})

test('success vazio permanece vazio sem fallback', async () => {
  const { client } = createClient({
    list_public_categories: { data: [], error: null },
    list_public_products: { data: [], error: null },
  })
  const repository = new SupabasePublicCatalogRepository(client)
  assert.deepEqual(await repository.listCategories(), [])
  assert.deepEqual(await repository.listProducts(), { products: [], inventory: [] })
})

for (const [method, rpcName] of [
  ['listCategories', 'list_public_categories'],
  ['listProducts', 'list_public_products'],
]) {
  test(`erro de ${rpcName} é propagado como erro público`, async () => {
    const { client } = createClient({
      [rpcName]: { data: null, error: { code: 'XX000', status: 500, message: 'secret detail' } },
    })
    const repository = new SupabasePublicCatalogRepository(client)
    await assert.rejects(repository[method](), (error) =>
      error instanceof PublicCatalogRepositoryError &&
      error.code === 'PUBLIC_CATALOG_BACKEND_ERROR' &&
      !JSON.stringify(error).includes('secret'),
    )
  })
}

test('falha de transporte não vira lista vazia', async () => {
  const repository = new SupabasePublicCatalogRepository({
    schema() { return { rpc: async () => { throw new TypeError('network secret') } } },
  })
  await assert.rejects(repository.listProducts(), (error) =>
    error.code === 'PUBLIC_CATALOG_TRANSPORT_ERROR' &&
    !JSON.stringify(error).includes('secret'),
  )
})

test('DTO incompatível vira erro explícito com path', async () => {
  const malformed = productDto()
  delete malformed.inventory
  const { client } = createClient({ list_public_products: { data: [malformed], error: null } })
  await assert.rejects(
    new SupabasePublicCatalogRepository(client).listProducts(),
    (error) => error.code === 'MALFORMED_PUBLIC_CATALOG_RESPONSE' &&
      error.technical.path === 'products[0].inventory',
  )
})

test('factory lazy aceita client injetado sem exigir sessão admin', async () => {
  const { client } = createClient({})
  const repository = await createSupabasePublicCatalogRepository({ getClient: () => client })
  assert.ok(repository instanceof SupabasePublicCatalogRepository)
})

test('nova camada não importa seeds, storage, providers ou React', async () => {
  const sources = await Promise.all([
    readFile(new URL('../../src/domain/publicCatalogMapper.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/repositories/supabasePublicCatalogRepository.js', import.meta.url), 'utf8'),
  ])
  for (const source of sources) {
    assert.doesNotMatch(source, /data\/products|data\/categories|localStorage|catalogStorage|inventoryStorage|Provider|react/i)
  }
})
