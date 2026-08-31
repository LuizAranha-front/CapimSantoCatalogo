import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createAdminProductCreateController } from '../../src/services/adminProductCreateController.js'
import { validateAndMapAdminProductCreateInput } from '../../src/domain/adminProductCreateInput.js'
import { blurNumberInputOnWheel } from '../../src/utils/blurNumberInputOnWheel.js'

const category = { id: 'chas-e-ervas', name: 'Chás e Ervas' }
const input = { categoryId: category.id, name: 'Hibisco', pricePolicy: { priceCents: 100 } }
const result = { product: { id: 1 }, inventory: { productId: 1 } }
const entry = { product: { id: 1 }, inventory: { productId: 1 } }
const editorialInput = {
  name: 'Produto Sentinela',
  slug: 'produto-sentinela',
  categoryId: category.id,
  saleType: 'bulk',
  pricePolicy: { priceCents: 12345 },
  isAvailable: true,
  isFeatured: false,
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

function controller(repository, navigate = () => {}) {
  return createAdminProductCreateController({ loadRepository: async () => repository, navigate })
}

test('carrega categorias exclusivamente do repository Cloud', async () => {
  const value = controller({ listCategories: async () => [category], listProducts: async () => [] })
  await value.reload()
  assert.deepEqual(value.getState().categories, [category])
})

test('categoria inexistente bloqueia submit antes do RPC', async () => {
  let calls = 0
  const value = controller({ createProduct: async () => { calls += 1 } })
  assert.equal(await value.submit({ ...input, categoryId: 'local' }), false)
  assert.equal(calls, 0)
})

test('submit válido chama uma vez, confirma refresh e navega', async () => {
  let creates = 0
  const navigations = []
  const value = controller({
    listCategories: async () => [category], listProducts: async () => [entry],
    createProduct: async () => { creates += 1; return result },
  }, (...args) => navigations.push(args))
  await value.reload()
  assert.equal(await value.submit(input), true)
  assert.equal(creates, 1)
  assert.deepEqual(navigations, [[
    '/admin/products',
    { state: { adminFlash: { type: 'success', message: 'Produto criado com sucesso.' } } },
  ]])
})

test('controller entrega input editorial completo ao repository sem reconstruir', async () => {
  const received = []
  const value = controller({
    listCategories: async () => [category],
    listProducts: async () => [entry],
    createProduct: async (productInput) => {
      received.push(productInput)
      return result
    },
  })
  await value.reload()
  assert.equal(await value.submit(editorialInput), true)
  assert.deepEqual(received, [editorialInput])
})

test('duplo submit é bloqueado', async () => {
  let resolveCreate
  let calls = 0
  const pending = new Promise((resolve) => { resolveCreate = resolve })
  const value = controller({
    listCategories: async () => [category], listProducts: async () => [entry],
    createProduct: () => { calls += 1; return pending },
  })
  await value.reload()
  const first = value.submit(input)
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(await value.submit(input), false)
  assert.equal(calls, 1)
  resolveCreate(result)
  await first
})

test('write com refresh falho bloqueia reenvio e não navega', async () => {
  let creates = 0
  let reads = 0
  const navigations = []
  const value = controller({
    listCategories: async () => { reads += 1; if (reads > 1) throw new Error('safe'); return [category] },
    listProducts: async () => [],
    createProduct: async () => { creates += 1; return result },
  }, (path) => navigations.push(path))
  await value.reload()
  assert.equal(await value.submit(input), false)
  assert.equal(value.getState().confirmationPending, true)
  assert.equal(await value.submit(input), false)
  assert.equal(creates, 1)
  assert.deepEqual(navigations, [])
})

test('form Cloud não usa providers/localStorage nem oferece status ou estoque editável', async () => {
  const source = await readFile(new URL('../../src/pages/admin/CloudProductCreatePage.jsx', import.meta.url), 'utf8')
  for (const forbidden of ['useCatalog', 'useInventory', 'localStorage', 'stockQuantity', 'stockTrackingEnabled', 'updateProduct', 'setTrackedInventory']) {
    assert.doesNotMatch(source, new RegExp(forbidden))
  }
  assert.doesNotMatch(source, /name="(?:id|sku|status|inventory)"/)
  assert.match(source, /Gerados pelo backend/)
  assert.match(source, /criado como rascunho/)
})

test('create e edit compartilham labels editoriais acessíveis em português', async () => {
  const [createPage, editPage, fields] = await Promise.all([
    readFile(new URL('../../src/pages/admin/CloudProductCreatePage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/pages/admin/CloudProductEditPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/components/AdminEditorialFields.jsx', import.meta.url), 'utf8'),
  ])
  assert.match(createPage, /<AdminEditorialFields form=\{form\}/)
  assert.match(editPage, /<AdminEditorialFields form=\{form\}/)
  for (const label of [
    'Imagem principal', 'Descrição curta', 'Sugestão de uso',
    'Cuidados e advertências', 'Declaração sobre glúten',
  ]) {
    assert.match(fields, new RegExp(`label: '${label}'`))
  }
  for (const technicalLabel of [
    'imagePrimary', 'shortDescription', 'usageSuggestion', 'glutenStatement',
  ]) {
    assert.doesNotMatch(fields, new RegExp(`<span>${technicalLabel}</span>`))
  }
  assert.match(fields, /htmlFor=\{inputId\}/)
  assert.match(fields, /id=\{inputId\}/)
  assert.match(fields, /aria-describedby=\{helperId\}/)
  assert.match(fields, /Digite um item por linha\./)
  assert.match(fields, /Caminho ou URL da imagem principal do produto\./)
})

test('create distingue slug automático do manual e orienta a ordem sem definir default', async () => {
  const source = await readFile(new URL('../../src/pages/admin/CloudProductCreatePage.jsx', import.meta.url), 'utf8')
  assert.match(source, /sortOrder: ''/)
  assert.match(source, /setSlugManual\(true\)/)
  assert.match(source, /Gerado automaticamente a partir do nome\. Você pode editar este valor\./)
  assert.match(source, /Slug definido manualmente\./)
  assert.match(source, /Define a posição relativa do produto no catálogo\. Números menores aparecem primeiro\. Ex\.: 10, 20, 30\.\.\./)
  assert.match(source, /onWheel=\{blurNumberInputOnWheel\}/)
})

test('wheel desfoca input numérico sem alterar valor nem bloquear rolagem', () => {
  let blurCalls = 0
  let preventDefaultCalls = 0
  const input = { value: '40', blur: () => { blurCalls += 1 } }
  blurNumberInputOnWheel({
    currentTarget: input,
    preventDefault: () => { preventDefaultCalls += 1 },
  })
  assert.equal(input.value, '40')
  assert.equal(blurCalls, 1)
  assert.equal(preventDefaultCalls, 0)
})

test('mapper preserva Ordem 40 sem cálculo ou normalização', () => {
  const form = {
    name: 'Milho', slug: 'milho', categoryId: category.id, saleType: 'bulk',
    priceCents: 12000, sortOrder: '40', isAvailable: true, isFeatured: false,
    imagePrimary: '', shortDescription: '', description: '', usageSuggestion: '',
    properties: '', cautions: '', ingredients: '', glutenStatement: '',
  }
  assert.equal(validateAndMapAdminProductCreateInput(form, [category]).input.sortOrder, 40)
})

test('validação pura bloqueia vazio, categoria local e integer excedido', () => {
  const base = {
    name: '', slug: '', categoryId: 'local', saleType: 'bulk',
    priceCents: 2147483648, sortOrder: '', isAvailable: true, isFeatured: false,
    imagePrimary: '', shortDescription: '', description: '', usageSuggestion: '',
    properties: '', cautions: '', ingredients: '', glutenStatement: '',
  }
  const result = validateAndMapAdminProductCreateInput(base, [category])
  assert.equal(result.input, null)
  assert.deepEqual(Object.keys(result.errors).sort(), ['categoryId', 'name', 'price', 'slug'])
})

test('input mapeado não gera id/sku/status/inventory nem configs', () => {
  const form = {
    name: ' Hibisco ', slug: 'hibisco', categoryId: category.id, saleType: 'bulk',
    priceCents: 14000, sortOrder: '10', isAvailable: true, isFeatured: false,
    imagePrimary: '', shortDescription: '', description: '', usageSuggestion: '',
    properties: 'Natural', cautions: '', ingredients: '', glutenStatement: '',
  }
  const { input: mapped } = validateAndMapAdminProductCreateInput(form, [category])
  assert.equal(mapped.name, 'Hibisco')
  assert.equal(mapped.pricePolicy.priceCents, 14000)
  for (const field of ['id', 'sku', 'status', 'inventory', 'bulkConfig', 'unitConfig']) {
    assert.equal(Object.hasOwn(mapped, field), false)
  }
})

test('input mapper preserva todos os valores editoriais sentinela', () => {
  const form = {
    name: ' Produto Sentinela ', slug: 'produto-sentinela',
    categoryId: category.id, saleType: 'bulk', priceCents: 12345,
    sortOrder: '987', isAvailable: true, isFeatured: false,
    imagePrimary: ' /images/products/sentinel.webp ',
    shortDescription: ' Sentinela short ',
    description: ' Sentinela description ',
    usageSuggestion: ' Sentinela usage ',
    properties: 'Propriedade sentinela A\nPropriedade sentinela B',
    cautions: 'Cuidado sentinela A',
    ingredients: 'Ingrediente sentinela A\nIngrediente sentinela B',
    glutenStatement: ' Declaração sentinela ',
  }
  const { errors, input: mapped } = validateAndMapAdminProductCreateInput(form, [category])
  assert.deepEqual(errors, {})
  assert.deepEqual(mapped, editorialInput)
  for (const field of [
    'id', 'sku', 'status', 'inventory', 'version', 'createdAt', 'updatedAt',
  ]) {
    assert.equal(Object.hasOwn(mapped, field), false)
  }
})
