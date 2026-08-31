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

test('contrato expõe reads, creates, update e lifecycle autorizados', () => {
  assert.deepEqual(
    ADMIN_CATALOG_REPOSITORY_METHODS,
    ['listCategories', 'listProducts', 'createCategory', 'createProduct', 'updateProduct', 'changeProductLifecycle', 'updateInventory'],
  )
  const { client } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  assert.equal(typeof repository.createCategory, 'function')
  assert.equal(typeof repository.createProduct, 'function')
  assert.equal(typeof repository.updateProduct, 'function')
  assert.equal(typeof repository.changeProductLifecycle, 'function')
  assert.equal(typeof repository.updateInventory, 'function')
  for (const method of ['updateCategory', 'deleteCategory', 'deleteProduct']) {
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

function productInput(priceCents = 12345) {
  return {
    name: 'Hibisco', slug: 'hibisco', categoryId: 'chas-e-ervas',
    saleType: 'bulk', pricePolicy: { priceCents },
    isAvailable: true, isFeatured: false, sortOrder: 10,
    imagePrimary: null, shortDescription: null, description: null,
    usageSuggestion: null, properties: [], cautions: null,
    ingredients: null, glutenStatement: null,
    id: 999, sku: 'LOCAL', status: 'active', inventory: {},
    bulkConfig: {}, unitConfig: {}, version: 9,
  }
}

function editorialProductInput() {
  return {
    ...productInput(),
    imagePrimary: '/images/products/sentinel.webp',
    shortDescription: 'Sentinela short',
    description: 'Sentinela description',
    usageSuggestion: 'Sentinela usage',
    properties: ['Propriedade sentinela A', 'Propriedade sentinela B'],
    cautions: ['Cuidado sentinela A'],
    ingredients: ['Ingrediente sentinela A', 'Ingrediente sentinela B'],
    glutenStatement: 'Declaração sentinela',
    sortOrder: 987,
  }
}

function createdProductResponse(overrides = {}) {
  return {
    product: {
      id: 1, sku: 'CS-00001', status: 'draft', saleType: 'bulk',
      pricePolicy: { mode: 'per_kg', priceCents: 12345, currency: 'BRL' },
      version: 1,
      ...overrides.product,
    },
    inventory: {
      productId: 1, trackingMode: 'untracked', availableQuantity: null,
      version: 1,
      ...overrides.inventory,
    },
  }
}

function updatedProductResponse(overrides = {}) {
  return {
    product: {
      id: 1, sku: 'CS-00001', slug: 'hibisco', name: 'Hibisco',
      categoryId: 'chas-e-ervas', status: 'draft', isAvailable: true,
      isFeatured: false, saleType: 'bulk',
      pricePolicy: { mode: 'per_kg', priceCents: 14000, currency: 'BRL' },
      imagePrimary: null, shortDescription: null, description: null,
      usageSuggestion: null, properties: [], cautions: null,
      ingredients: null, glutenStatement: null, sortOrder: 10, version: 2,
      ...overrides.product,
    },
    inventory: {
      productId: 1, trackingMode: 'untracked', availableQuantity: null,
      stockUnit: 'gram', version: 1, ...overrides.inventory,
    },
  }
}

test('updateProduct chama RPC com nomes exatos, versão preservada e patch mínimo', async () => {
  const { client, calls } = createClient({
    admin_update_product: { data: updatedProductResponse(), error: null },
  })
  const result = await new SupabaseAdminCatalogRepository(client)
    .updateProduct(1, 1, { shortDescription: 'Nova descrição' })
  assert.deepEqual(calls, [
    ['schema', 'api'],
    ['rpc', 'admin_update_product', {
      product_id: 1, expected_version: 1,
      patch: { shortDescription: 'Nova descrição' },
    }],
  ])
  assert.equal(result.product.version, 2)
  assert.equal(result.inventory.version, 1)
})

test('updateProduct envia slug-only intacto para admin_update_product', async () => {
  const { client, calls } = createClient({
    admin_update_product: {
      data: updatedProductResponse({
        product: { id: 2, slug: 'chia', version: 3 },
        inventory: { productId: 2 },
      }),
      error: null,
    },
  })
  await new SupabaseAdminCatalogRepository(client).updateProduct(2, 2, { slug: 'chia' })
  assert.deepEqual(calls, [
    ['schema', 'api'],
    ['rpc', 'admin_update_product', {
      product_id: 2,
      expected_version: 2,
      patch: { slug: 'chia' },
    }],
  ])
})

test('updateProduct rejeita patch vazio e campos proibidos antes do RPC', async () => {
  const { client, calls } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  await assert.rejects(repository.updateProduct(1, 1, {}), (error) => error.code === 'EMPTY_PATCH')
  for (const field of ['id', 'sku', 'status', 'version', 'inventory', 'currency', 'priceMode']) {
    await assert.rejects(repository.updateProduct(1, 1, { [field]: 1 }), (error) => error.code === 'INVALID_PRODUCT_INPUT')
  }
  assert.deepEqual(calls, [])
})

test('updateProduct normaliza stale, slug imutável, conflitos e constraints', async () => {
  const cases = [
    ['40001', 'STALE_PRODUCT_VERSION', 'STALE_PRODUCT_VERSION'],
    ['22023', 'SLUG_IMMUTABLE_AFTER_DRAFT', 'SLUG_IMMUTABLE_AFTER_DRAFT'],
    ['22023', 'EMPTY_PATCH', 'EMPTY_PATCH'],
    ['22023', 'INVALID_FIELD_TYPE', 'INVALID_PRODUCT_INPUT'],
    ['22023', 'INVALID_SALE_TYPE', 'INVALID_SALE_TYPE'],
    ['22023', 'ONLY_BRL_SUPPORTED', 'ONLY_BRL_SUPPORTED'],
    ['23503', 'foreign key', 'CATEGORY_NOT_FOUND'],
    ['23505', 'unique', 'PRODUCT_ALREADY_EXISTS'],
    ['23514', 'constraint', 'INVALID_PRODUCT_DATA'],
  ]
  for (const [code, message, expected] of cases) {
    const { client } = createClient({ admin_update_product: { data: null, error: { code, message } } })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).updateProduct(1, 2, { name: 'Hibisco' }),
      (error) => error.code === expected,
    )
  }
})

test('updateProduct rejeita resposta malformada', async () => {
  const { client } = createClient({
    admin_update_product: { data: updatedProductResponse({ product: { version: 0 } }), error: null },
  })
  await assert.rejects(
    new SupabaseAdminCatalogRepository(client).updateProduct(1, 1, { sortOrder: 10 }),
    (error) => error.code === 'MALFORMED_RESPONSE',
  )
})

test('updateProduct preserva fail-closed para acesso, transporte e erro backend', async () => {
  for (const [response, expected] of [
    [{ data: null, error: { code: 'P0001', message: 'ACTIVE_ADMIN_REQUIRED' } }, 'ACTIVE_ADMIN_REQUIRED'],
    [{ data: null, error: { code: 'XX000', message: 'internal secret' } }, 'ADMIN_CATALOG_BACKEND_ERROR'],
  ]) {
    const { client } = createClient({ admin_update_product: response })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).updateProduct(1, 2, { name: 'Hibisco' }),
      (error) => error.code === expected && !JSON.stringify(error).includes('secret'),
    )
  }
  const repository = new SupabaseAdminCatalogRepository({
    schema() { return { rpc: async () => { throw new TypeError('network secret') } } },
  })
  await assert.rejects(
    repository.updateProduct(1, 2, { name: 'Hibisco' }),
    (error) => error.code === 'ADMIN_CATALOG_TRANSPORT_ERROR' && !JSON.stringify(error).includes('secret'),
  )
})

test('changeProductLifecycle chama RPC exato para todas as ações e preserva version', async () => {
  for (const action of ['publish', 'deactivate', 'reactivate', 'archive']) {
    const { client, calls } = createClient({
      admin_change_product_lifecycle: { data: updatedProductResponse(), error: null },
    })
    const result = await new SupabaseAdminCatalogRepository(client)
      .changeProductLifecycle(1, 2, action)
    assert.deepEqual(calls, [
      ['schema', 'api'],
      ['rpc', 'admin_change_product_lifecycle', {
        product_id: 1, expected_version: 2, action,
      }],
    ])
    assert.equal(result.product.version, 2)
    assert.equal(result.inventory.version, 1)
  }
})

test('changeProductLifecycle rejeita ação inventada antes do RPC', async () => {
  const { client, calls } = createClient({})
  await assert.rejects(
    new SupabaseAdminCatalogRepository(client).changeProductLifecycle(1, 2, 'unarchive'),
    (error) => error.code === 'INVALID_LIFECYCLE_ACTION',
  )
  assert.deepEqual(calls, [])
})

test('changeProductLifecycle normaliza stale, transição e preço de publicação', async () => {
  for (const [code, message, expected] of [
    ['40001', 'STALE_PRODUCT_VERSION', 'STALE_PRODUCT_VERSION'],
    ['22023', 'INVALID_LIFECYCLE_TRANSITION', 'INVALID_LIFECYCLE_TRANSITION'],
    ['22023', 'PUBLICATION_PRICE_REQUIRED', 'PUBLICATION_PRICE_REQUIRED'],
    ['P0001', 'ACTIVE_ADMIN_REQUIRED', 'ACTIVE_ADMIN_REQUIRED'],
  ]) {
    const { client } = createClient({
      admin_change_product_lifecycle: { data: null, error: { code, message } },
    })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).changeProductLifecycle(1, 2, 'publish'),
      (error) => error.code === expected,
    )
  }
})

test('changeProductLifecycle rejeita retorno malformado e distingue transporte', async () => {
  const { client } = createClient({
    admin_change_product_lifecycle: {
      data: updatedProductResponse({ inventory: { version: 0 } }), error: null,
    },
  })
  await assert.rejects(
    new SupabaseAdminCatalogRepository(client).changeProductLifecycle(1, 2, 'publish'),
    (error) => error.code === 'MALFORMED_RESPONSE',
  )
  const transport = new SupabaseAdminCatalogRepository({
    schema() { return { rpc: async () => { throw new TypeError('network secret') } } },
  })
  await assert.rejects(
    transport.changeProductLifecycle(1, 2, 'archive'),
    (error) => error.code === 'ADMIN_CATALOG_TRANSPORT_ERROR',
  )
})

test('createProduct envia somente payload allowlisted e normaliza draft/untracked', async () => {
  const { client, calls } = createClient({
    admin_create_product: { data: createdProductResponse(), error: null },
  })
  const result = await new SupabaseAdminCatalogRepository(client).createProduct(productInput())
  assert.equal(calls[1][1], 'admin_create_product')
  const payload = calls[1][2].payload
  assert.deepEqual(Object.keys(payload).sort(), [
    'categoryId', 'cautions', 'description', 'glutenStatement', 'imagePrimary',
    'ingredients', 'isAvailable', 'isFeatured', 'name', 'priceCents',
    'properties', 'saleType', 'shortDescription', 'slug', 'sortOrder',
    'usageSuggestion',
  ].sort())
  for (const forbidden of ['id', 'sku', 'status', 'inventory', 'priceMode', 'bulkConfig', 'unitConfig', 'version']) {
    assert.equal(Object.hasOwn(payload, forbidden), false)
  }
  assert.equal(payload.priceCents, 12345)
  assert.deepEqual(result, {
    product: {
      id: 1, sku: 'CS-00001', status: 'draft', saleType: 'bulk',
      pricePolicy: { mode: 'per_kg', priceCents: 12345, currency: 'BRL' }, version: 1,
    },
    inventory: {
      productId: 1, trackingMode: 'untracked', stockUnit: 'gram', version: 1,
    },
  })
})

test('createProduct envia valores editoriais sentinela intactos ao RPC', async () => {
  const { client, calls } = createClient({
    admin_create_product: { data: createdProductResponse(), error: null },
  })
  await new SupabaseAdminCatalogRepository(client).createProduct(editorialProductInput())
  assert.deepEqual(calls[1], [
    'rpc',
    'admin_create_product',
    {
      payload: {
        slug: 'hibisco',
        name: 'Hibisco',
        categoryId: 'chas-e-ervas',
        isAvailable: true,
        isFeatured: false,
        saleType: 'bulk',
        priceCents: 12345,
        imagePrimary: '/images/products/sentinel.webp',
        shortDescription: 'Sentinela short',
        description: 'Sentinela description',
        usageSuggestion: 'Sentinela usage',
        properties: ['Propriedade sentinela A', 'Propriedade sentinela B'],
        cautions: ['Cuidado sentinela A'],
        ingredients: ['Ingrediente sentinela A', 'Ingrediente sentinela B'],
        glutenStatement: 'Declaração sentinela',
        sortOrder: 987,
      },
    },
  ])
  for (const forbidden of [
    'id', 'sku', 'status', 'inventory', 'version', 'image_primary',
    'short_description', 'usage_suggestion', 'gluten_statement', 'sort_order',
  ]) {
    assert.equal(Object.hasOwn(calls[1][2].payload, forbidden), false)
  }
})

test('createProduct bloqueia cents fora de integer antes do RPC', async () => {
  const { client, calls } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  for (const value of [1.5, -1, 2147483648]) {
    await assert.rejects(repository.createProduct(productInput(value)), (error) => error.code === 'INVALID_PRICE_CENTS')
  }
  assert.deepEqual(calls, [])
})

test('createProduct rejeita resposta inconsistente', async () => {
  for (const data of [
    createdProductResponse({ product: { status: 'active' } }),
    createdProductResponse({ inventory: { productId: 2 } }),
    createdProductResponse({ inventory: { trackingMode: 'tracked', availableQuantity: 0 } }),
  ]) {
    const { client } = createClient({ admin_create_product: { data, error: null } })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).createProduct(productInput()),
      (error) => error.code === 'MALFORMED_RESPONSE',
    )
  }
})

test('createProduct normaliza erros backend relevantes', async () => {
  const cases = [
    ['22023', 'MISSING_REQUIRED_FIELDS', 'INVALID_PRODUCT_INPUT'],
    ['22023', 'INVALID_FIELD_TYPE', 'INVALID_PRODUCT_INPUT'],
    ['22023', 'INVALID_SALE_TYPE', 'INVALID_SALE_TYPE'],
    ['22023', 'ONLY_BRL_SUPPORTED', 'ONLY_BRL_SUPPORTED'],
    ['23503', 'foreign key', 'CATEGORY_NOT_FOUND'],
    ['23505', 'unique', 'PRODUCT_ALREADY_EXISTS'],
    ['23514', 'check', 'INVALID_PRODUCT_DATA'],
    ['42501', 'ACTIVE_ADMIN_REQUIRED', 'ACTIVE_ADMIN_REQUIRED'],
  ]
  for (const [code, message, expected] of cases) {
    const { client } = createClient({ admin_create_product: { data: null, error: { code, message } } })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).createProduct(productInput()),
      (error) => error.code === expected,
    )
  }
})

function inventoryResponse(overrides = {}) {
  return {
    productId: 1,
    trackingMode: 'tracked',
    availableQuantity: 0,
    stockUnit: 'gram',
    version: 2,
    ...overrides,
  }
}

test('updateInventory chama RPC exato e usa inventory.version com zero e positivo', async () => {
  for (const availableQuantity of [0, 2500]) {
    const { client, calls } = createClient({
      admin_update_inventory: {
        data: inventoryResponse({ availableQuantity }), error: null,
      },
    })
    const result = await new SupabaseAdminCatalogRepository(client)
      .updateInventory(1, 1, 'tracked', availableQuantity)
    assert.deepEqual(calls, [
      ['schema', 'api'],
      ['rpc', 'admin_update_inventory', {
        product_id: 1,
        expected_version: 1,
        tracking_mode: 'tracked',
        available_quantity: availableQuantity,
      }],
    ])
    assert.deepEqual(result, inventoryResponse({ availableQuantity }))
  }
})

test('updateInventory envia untracked/null e normaliza retorno sem quantidade', async () => {
  const response = inventoryResponse({
    trackingMode: 'untracked', availableQuantity: null, version: 3,
  })
  const { client, calls } = createClient({
    admin_update_inventory: { data: response, error: null },
  })
  const result = await new SupabaseAdminCatalogRepository(client)
    .updateInventory(1, 2, 'untracked', null)
  assert.deepEqual(calls.at(-1), ['rpc', 'admin_update_inventory', {
    product_id: 1,
    expected_version: 2,
    tracking_mode: 'untracked',
    available_quantity: null,
  }])
  assert.equal(Object.hasOwn(result, 'availableQuantity'), false)
  assert.equal(result.version, 3)
})

test('updateInventory bloqueia combinações inválidas antes do RPC', async () => {
  const { client, calls } = createClient({})
  const repository = new SupabaseAdminCatalogRepository(client)
  for (const args of [
    [1, 1, 'untracked', 0],
    [1, 1, 'tracked', -1],
    [1, 1, 'tracked', 1.5],
    [1, 1, 'tracked', 2147483648],
    [1, 1, 'unknown', null],
    [1, 0, 'tracked', 0],
  ]) {
    await assert.rejects(
      repository.updateInventory(...args),
      (error) => ['INVALID_INVENTORY_QUANTITY', 'INVALID_TRACKING_MODE', 'INVALID_INVENTORY_INPUT'].includes(error.code),
    )
  }
  assert.deepEqual(calls, [])
})

test('updateInventory normaliza stale, produto ausente e constraint', async () => {
  const cases = [
    ['40001', 'STALE_INVENTORY_VERSION', 'STALE_INVENTORY_VERSION'],
    ['23503', 'PRODUCT_NOT_FOUND', 'PRODUCT_NOT_FOUND'],
    ['23514', 'inventory constraint detail', 'INVALID_INVENTORY_DATA'],
  ]
  for (const [code, message, expected] of cases) {
    const { client } = createClient({
      admin_update_inventory: { data: null, error: { code, message, details: 'secret' } },
    })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).updateInventory(1, 1, 'tracked', 0),
      (error) => error.code === expected && !JSON.stringify(error).includes('secret'),
    )
  }
})

test('updateInventory rejeita malformed e preserva auth/transport', async () => {
  for (const data of [
    null,
    inventoryResponse({ productId: 2 }),
    inventoryResponse({ trackingMode: 'tracked', availableQuantity: null }),
    inventoryResponse({ trackingMode: 'untracked', availableQuantity: 10 }),
    inventoryResponse({ stockUnit: 'box' }),
    inventoryResponse({ availableQuantity: 2147483648 }),
  ]) {
    const { client } = createClient({ admin_update_inventory: { data, error: null } })
    await assert.rejects(
      new SupabaseAdminCatalogRepository(client).updateInventory(1, 1, 'tracked', 0),
      (error) => error.code === 'MALFORMED_RESPONSE',
    )
  }

  const { client } = createClient({
    admin_update_inventory: {
      data: null, error: { code: '42501', message: 'ACTIVE_ADMIN_REQUIRED' },
    },
  })
  await assert.rejects(
    new SupabaseAdminCatalogRepository(client).updateInventory(1, 1, 'tracked', 0),
    (error) => error.code === 'ACTIVE_ADMIN_REQUIRED',
  )
  const transportRepository = new SupabaseAdminCatalogRepository({
    schema() { return { rpc: async () => { throw new TypeError('network secret') } } },
  })
  await assert.rejects(
    transportRepository.updateInventory(1, 1, 'tracked', 0),
    (error) => error.code === 'ADMIN_CATALOG_TRANSPORT_ERROR',
  )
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
