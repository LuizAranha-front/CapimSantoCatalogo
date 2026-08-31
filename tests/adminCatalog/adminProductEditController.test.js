import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { buildAdminProductPatch, createAdminProductEditForm } from '../../src/domain/adminProductEditInput.js'
import { createAdminProductEditController } from '../../src/services/adminProductEditController.js'

const category = { id: 'chas-e-ervas', name: 'Chás e Ervas' }
function entry(version = 2, overrides = {}) {
  return {
    product: {
      id: 1, sku: 'CS-00001', slug: 'hibisco', name: 'Hibisco',
      categoryId: category.id, status: 'draft', isAvailable: true,
      isFeatured: false, saleType: 'bulk',
      pricePolicy: { mode: 'per_kg', priceCents: 14000, currency: 'BRL' },
      imagePrimary: null, shortDescription: 'Original', description: null,
      usageSuggestion: null, properties: ['Natural'], cautions: null,
      ingredients: [], glutenStatement: null, sortOrder: 10, version,
      ...overrides,
    },
    inventory: { productId: 1, trackingMode: 'untracked', stockUnit: 'gram', version: 1 },
  }
}
const controller = (repository, navigate = () => {}) => createAdminProductEditController({
  productId: '1', loadRepository: async () => repository, navigate,
})

test('form inicial reflete DTO Cloud e preserva null/arrays', () => {
  const form = createAdminProductEditForm(entry().product)
  assert.equal(form.shortDescription, 'Original')
  assert.equal(form.ingredients, '')
  assert.equal(form.cautions, '')
  assert.equal(form.sortOrder, '10')
})

test('patch mínimo omite inalterados e inclui somente mudanças', () => {
  const product = entry().product
  const initial = createAdminProductEditForm(product)
  assert.deepEqual(buildAdminProductPatch(product, initial, { ...initial }, [category]).patch, {})
  assert.deepEqual(buildAdminProductPatch(product, initial, { ...initial, name: 'Hibisco Premium' }, [category]).patch, { name: 'Hibisco Premium' })
  assert.deepEqual(buildAdminProductPatch(product, initial, { ...initial, sortOrder: '20', isFeatured: true }, [category]).patch, { isFeatured: true, sortOrder: 20 })
})

test('draft preserva slug explícito em patches slug-only e slug com sortOrder', () => {
  const product = entry(2, { slug: 'semente-de-chia', sortOrder: 16, status: 'draft' }).product
  const initial = createAdminProductEditForm(product)
  assert.deepEqual(
    buildAdminProductPatch(product, initial, { ...initial, slug: 'chia' }, [category]).patch,
    { slug: 'chia' },
  )
  assert.deepEqual(
    buildAdminProductPatch(product, initial, { ...initial, slug: 'chia', sortOrder: '20' }, [category]).patch,
    { slug: 'chia', sortOrder: 20 },
  )
  assert.deepEqual(buildAdminProductPatch(product, initial, initial, [category]).patch, {})
})

test('nullable alterado para vazio vira null sem converter array inalterado', () => {
  const product = entry().product
  const initial = createAdminProductEditForm(product)
  const { patch } = buildAdminProductPatch(product, initial, { ...initial, shortDescription: '' }, [category])
  assert.deepEqual(patch, { shortDescription: null })
  assert.equal(Object.hasOwn(patch, 'ingredients'), false)
})

test('controller usa produto, categoria e version vindos do backend', async () => {
  const calls = []
  let reads = 0
  const value = controller({
    listCategories: async () => [category],
    listProducts: async () => { reads += 1; return [entry(reads === 1 ? 2 : 3)] },
    updateProduct: async (...args) => { calls.push(args); return entry(3) },
  })
  await value.reload()
  assert.equal(value.getState().entry.product.version, 2)
  await value.submit({ slug: 'chia', sortOrder: 20 })
  assert.deepEqual(calls[0], [1, 2, { slug: 'chia', sortOrder: 20 }])
})

test('categoria atual ausente falha fechado antes de editar', async () => {
  const value = controller({
    listCategories: async () => [], listProducts: async () => [entry()],
  })
  assert.equal(await value.reload(), false)
  assert.equal(value.getState().loadError.code, 'MALFORMED_RESPONSE')
  assert.equal(value.getState().entry, null)
})

test('nenhuma alteração não chama repository', async () => {
  let calls = 0
  const value = controller({ updateProduct: async () => { calls += 1 } })
  assert.equal(await value.submit({}), false)
  assert.equal(calls, 0)
})

test('duplo submit bloqueia segunda mutation', async () => {
  let resolveUpdate
  let calls = 0
  let reads = 0
  const value = controller({
    listCategories: async () => [category],
    listProducts: async () => { reads += 1; return [entry(reads === 1 ? 2 : 3)] },
    updateProduct: () => { calls += 1; return new Promise((resolve) => { resolveUpdate = resolve }) },
  })
  await value.reload()
  const first = value.submit({ name: 'Novo' })
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(await value.submit({ name: 'Outro' }), false)
  assert.equal(calls, 1)
  resolveUpdate(entry(3))
  await first
})

test('sucesso exige refresh antes da navegação', async () => {
  let reads = 0
  const navigations = []
  const value = controller({
    listCategories: async () => [category],
    listProducts: async () => { reads += 1; return [entry(reads === 1 ? 2 : 3)] },
    updateProduct: async () => entry(3),
  }, (...args) => navigations.push(args))
  await value.reload()
  assert.equal(await value.submit({ name: 'Novo' }), true)
  assert.equal(reads, 2)
  assert.deepEqual(navigations, [[
    '/admin/products',
    { state: { adminFlash: { type: 'success', message: 'Produto atualizado com sucesso.' } } },
  ]])
})

test('stale não repete update e exige reload explícito', async () => {
  let updates = 0
  const stale = Object.assign(new Error('safe'), { code: 'STALE_PRODUCT_VERSION' })
  const value = controller({
    listCategories: async () => [category], listProducts: async () => [entry()],
    updateProduct: async () => { updates += 1; throw stale },
  })
  await value.reload()
  assert.equal(await value.submit({ name: 'Novo' }), false)
  assert.equal(value.getState().stale, true)
  assert.equal(await value.submit({ name: 'Novo' }), false)
  assert.equal(updates, 1)
})

test('write com refresh falho bloqueia repetição', async () => {
  let reads = 0
  let updates = 0
  const value = controller({
    listCategories: async () => { reads += 1; if (reads > 1) throw new Error('safe'); return [category] },
    listProducts: async () => [entry()], updateProduct: async () => { updates += 1; return entry(3) },
  })
  await value.reload()
  assert.equal(await value.submit({ name: 'Novo' }), false)
  assert.equal(value.getState().confirmationPending, true)
  assert.equal(await value.submit({ name: 'Outro' }), false)
  assert.equal(updates, 1)
})

test('página é Cloud e identidade, status e inventory são read-only', async () => {
  const source = await readFile(new URL('../../src/pages/admin/CloudProductEditPage.jsx', import.meta.url), 'utf8')
  for (const forbidden of ['useCatalog', 'useInventory', 'localStorage', 'CatalogProvider', 'InventoryProvider', 'admin_change_product_lifecycle', 'admin_update_inventory']) {
    assert.doesNotMatch(source, new RegExp(forbidden))
  }
  assert.match(source, /value=\{product\.id\} readOnly/)
  assert.match(source, /value=\{product\.sku\} readOnly/)
  assert.match(source, /value=\{STATUS_LABELS\[product\.status\]\} readOnly/)
  assert.match(source, /value=\{inventoryLabel\} readOnly/)
  assert.match(source, /readOnly=\{product\.status !== 'draft'\}/)
  assert.match(source, /value=\{form\.slug\}/)
  assert.match(source, /onChange=\{\(e\)=>update\('slug',e\.target\.value\)\}/)
  assert.doesNotMatch(source, /createSlug|slugManual/)
  assert.match(source, /O slug só pode ser alterado enquanto o produto está em rascunho\./)
  assert.match(source, /Define a posição relativa do produto no catálogo\. Números menores aparecem primeiro\. Ex\.: 10, 20, 30\.\.\./)
  assert.match(source, /onWheel=\{blurNumberInputOnWheel\}/)
  assert.doesNotMatch(source, /onKeyDown=/)
})

test('no-op, saving, stale e action bar permanecem visíveis no contexto do formulário', async () => {
  const [page, actionBar, toast, css] = await Promise.all([
    readFile(new URL('../../src/pages/admin/CloudProductEditPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/components/AdminFormActionBar.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/components/AdminToast.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/App.css', import.meta.url), 'utf8'),
  ])
  assert.match(page, /Nenhuma alteração para salvar\./)
  assert.match(page, /Salvando alterações\.\.\./)
  assert.match(page, /Dados desatualizados; recarregue antes de salvar novamente\./)
  assert.match(page, /Este produto foi alterado desde que você abriu a página\./)
  assert.match(page, /Recarregar dados/)
  assert.match(page, /isDirty && !window\.confirm/)
  assert.match(page, /descartará as alterações não salvas/)
  assert.match(page, /estado remoto não foi revalidado/)
  assert.match(page, /<AdminFormActionBar/)
  assert.match(actionBar, /aria-live="polite"/)
  assert.match(toast, /duration = 4000/)
  assert.match(toast, /role: 'alert'/)
  assert.match(toast, /aria-label="Fechar notificação"/)
  assert.match(css, /\.admin-form-action-bar\s*\{[\s\S]*position: sticky;[\s\S]*bottom: 0;/)
  assert.match(css, /\.admin-toast\s*\{[\s\S]*position: fixed;[\s\S]*top: 20px;[\s\S]*right: 20px;/)
})
