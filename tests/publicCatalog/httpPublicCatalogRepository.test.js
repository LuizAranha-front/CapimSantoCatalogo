import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { getBackendConfig, BackendConfigError } from '../../src/config/backendConfig.js'
import {
  HttpPublicCatalogRepository,
  HttpPublicCatalogRepositoryError,
} from '../../src/repositories/httpPublicCatalogRepository.js'
import { createPublicCatalogRepositoryLoader } from '../../src/repositories/index.js'
import { loadPublicCatalogSnapshot } from '../../src/services/publicCatalogSnapshot.js'

function dto() {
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

function response(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

test('backend driver defaults to official Supabase mode', () => {
  assert.deepEqual(getBackendConfig({}), { driver: 'supabase', apiBaseUrl: null, turnstileSiteKey: null })
})

test('backend driver accepts explicit HTTP and validates base URL', () => {
  assert.deepEqual(getBackendConfig({
    VITE_BACKEND_DRIVER: 'http',
    VITE_API_BASE_URL: 'http://127.0.0.1:3100/',
    VITE_TURNSTILE_SITE_KEY: 'test-site-key',
  }), { driver: 'http', apiBaseUrl: 'http://127.0.0.1:3100', turnstileSiteKey: 'test-site-key' })
})

test('invalid driver and missing HTTP URL fail closed', () => {
  assert.throws(() => getBackendConfig({ VITE_BACKEND_DRIVER: 'seed' }), BackendConfigError)
  assert.throws(() => getBackendConfig({ VITE_BACKEND_DRIVER: 'http' }), BackendConfigError)
})

test('HTTP repository maps the aggregated DTO through existing domain mapper', async () => {
  const calls = []
  const repository = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://127.0.0.1:3100',
    fetchImpl: async (...args) => {
      calls.push(args)
      return response({ categories: [{ id: 'categoria', name: 'Categoria' }], products: [dto()] })
    },
  })
  const snapshot = await repository.loadSnapshot()
  assert.equal(calls.length, 1)
  assert.equal(calls[0][0], 'http://127.0.0.1:3100/api/catalog')
  assert.deepEqual(snapshot.categories, [{ id: 'categoria', name: 'Categoria' }])
  assert.equal(snapshot.products[0].id, 7)
  assert.deepEqual(snapshot.inventory[0], {
    productId: 7, trackingMode: 'tracked', stockUnit: 'gram', availableQuantity: 12,
  })
})

test('default fetch preserves the native global receiver', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async function receiverSensitiveFetch() {
    if (this !== globalThis) throw new TypeError('Illegal invocation')
    return response({ categories: [], products: [] })
  }
  try {
    const repository = new HttpPublicCatalogRepository({ apiBaseUrl: 'http://127.0.0.1:3100' })
    assert.deepEqual(await repository.loadSnapshot(), {
      categories: [], products: [], inventory: [],
    })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('provider coordinator uses one aggregated HTTP request', async () => {
  let calls = 0
  const repository = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://127.0.0.1:3100',
    fetchImpl: async () => {
      calls += 1
      return response({ categories: [], products: [] })
    },
  })
  assert.deepEqual(await loadPublicCatalogSnapshot(repository), {
    categories: [], products: [], inventory: [],
  })
  assert.equal(calls, 1)
})

test('HTTP empty is real empty and malformed success fails explicitly', async () => {
  const empty = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://local',
    fetchImpl: async () => response({ categories: [], products: [] }),
  })
  assert.deepEqual(await empty.loadSnapshot(), { categories: [], products: [], inventory: [] })
  const malformed = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://local',
    fetchImpl: async () => response({ categories: [], products: [{}] }),
  })
  await assert.rejects(malformed.loadSnapshot(), (error) =>
    error.code === 'MALFORMED_PUBLIC_CATALOG_RESPONSE' &&
    error.technical.path === 'products[0].id',
  )
})

test('HTTP backend and transport errors never become empty or Supabase fallback', async () => {
  const backend = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://local',
    fetchImpl: async () => response({
      error: { code: 'DATABASE_UNAVAILABLE', kind: 'transport', message: 'safe' },
    }, 503),
  })
  await assert.rejects(backend.loadSnapshot(), (error) =>
    error instanceof HttpPublicCatalogRepositoryError &&
    error.code === 'DATABASE_UNAVAILABLE' &&
    error.technical.status === 503,
  )
  const transport = new HttpPublicCatalogRepository({
    apiBaseUrl: 'http://local',
    fetchImpl: async () => { throw new TypeError('network secret') },
  })
  await assert.rejects(transport.loadSnapshot(), (error) =>
    error.code === 'PUBLIC_CATALOG_TRANSPORT_ERROR' &&
    !JSON.stringify(error).includes('secret'),
  )
})

test('composition creates HTTP only when explicitly selected', async () => {
  const previous = globalThis.fetch
  globalThis.fetch = async () => response({ categories: [], products: [] })
  try {
    const load = createPublicCatalogRepositoryLoader({
      VITE_BACKEND_DRIVER: 'http',
      VITE_API_BASE_URL: 'http://127.0.0.1:3100',
      VITE_TURNSTILE_SITE_KEY: 'test-site-key',
    })
    const repository = await load()
    assert.ok(repository instanceof HttpPublicCatalogRepository)
    assert.strictEqual(await load(), repository)
  } finally {
    globalThis.fetch = previous
  }
})

test('HTTP adapter has no Supabase, seed, storage, or UI dependency', async () => {
  const [adapter, config] = await Promise.all([
    readFile(new URL('../../src/repositories/httpPublicCatalogRepository.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/config/backendConfig.js', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(adapter, /supabase|data\/products|data\/categories|localStorage|react/i)
  assert.doesNotMatch(config, /DATABASE_URL|service_role/i)
})
