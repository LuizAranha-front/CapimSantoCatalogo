import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createAdminCatalogListController } from '../../src/services/adminCatalogListController.js'
import { getProductLifecycleActions } from '../../src/domain/adminProductLifecycle.js'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

function category(id = 'category-cloud') {
  return { id, name: 'Categoria Cloud' }
}

function entry(id = 101, categoryId = 'category-cloud', quantity) {
  const inventory = {
    productId: id,
    trackingMode: quantity === undefined ? 'untracked' : 'tracked',
    stockUnit: 'gram',
  }
  if (quantity !== undefined) inventory.availableQuantity = quantity
  return {
    product: {
      id,
      name: `Produto Cloud ${id}`,
      categoryId,
      sortOrder: 1,
    },
    inventory,
  }
}

function createController(repository) {
  return createAdminCatalogListController({ loadRepository: async () => repository })
}

function lifecycleEntry(status = 'draft', version = 2, inventoryVersion = 1) {
  return {
    product: {
      id: 1, name: 'Hibisco', categoryId: 'category-cloud', sortOrder: 10,
      status, version, sku: 'CS-00001', saleType: 'bulk',
      pricePolicy: { priceCents: 14000 },
    },
    inventory: {
      productId: 1, trackingMode: 'untracked', stockUnit: 'gram',
      version: inventoryVersion,
    },
  }
}

function inventoryEntry({
  status = 'active',
  productVersion = 3,
  inventoryVersion = 1,
  trackingMode = 'untracked',
  availableQuantity,
  saleType = 'bulk',
} = {}) {
  const value = lifecycleEntry(status, productVersion, inventoryVersion)
  value.product.saleType = saleType
  value.inventory.stockUnit = saleType === 'bulk' ? 'gram' : 'unit'
  value.inventory.trackingMode = trackingMode
  if (trackingMode === 'tracked') value.inventory.availableQuantity = availableQuantity
  return value
}

test('estado inicial é loading fail-closed sem catálogo local', () => {
  const controller = createController({})
  assert.deepEqual(controller.getState(), {
    categories: [], productEntries: [], isLoading: true, error: null,
    isCategoryFormOpen: false, categoryName: '', isCreatingCategory: false,
    categoryMutationError: null, categorySuccess: null,
    lifecycleProductId: null, lifecycleError: null, lifecycleSuccess: null,
    lifecycleStaleProductIds: [], lifecycleConfirmationPending: false,
    inventoryProductId: null, inventoryQuantity: '', isUpdatingInventory: false,
    inventoryError: null, inventorySuccess: null, inventoryStaleProductId: null,
    inventoryConfirmationPending: false,
  })
})

test('sucesso vazio representa zero produtos sem seeds', async () => {
  const controller = createController({
    listCategories: async () => [],
    listProducts: async () => [],
  })
  await controller.reload()
  assert.deepEqual(controller.getState(), {
    categories: [], productEntries: [], isLoading: false, error: null,
    isCategoryFormOpen: false, categoryName: '', isCreatingCategory: false,
    categoryMutationError: null, categorySuccess: null,
    lifecycleProductId: null, lifecycleError: null, lifecycleSuccess: null,
    lifecycleStaleProductIds: [], lifecycleConfirmationPending: false,
    inventoryProductId: null, inventoryQuantity: '', isUpdatingInventory: false,
    inventoryError: null, inventorySuccess: null, inventoryStaleProductId: null,
    inventoryConfirmationPending: false,
  })
})

test('categorias e inventory são preservados somente do repository', async () => {
  const cloudCategory = category()
  const zeroStockEntry = entry(101, cloudCategory.id, 0)
  const controller = createController({
    listCategories: async () => [cloudCategory],
    listProducts: async () => [zeroStockEntry],
  })
  await controller.reload()
  assert.deepEqual(controller.getState().categories, [cloudCategory])
  assert.deepEqual(controller.getState().productEntries, [zeroStockEntry])
  assert.equal(controller.getState().productEntries[0].inventory.availableQuantity, 0)
})

test('erro limpa dados e nunca faz fallback local', async () => {
  const failure = Object.assign(new Error('safe'), { code: 'ADMIN_CATALOG_BACKEND_ERROR' })
  const controller = createController({
    listCategories: async () => { throw failure },
    listProducts: async () => [],
  })
  await controller.reload()
  assert.equal(controller.getState().error, failure)
  assert.deepEqual(controller.getState().categories, [])
  assert.deepEqual(controller.getState().productEntries, [])
})

test('reload bem-sucedido limpa erro anterior', async () => {
  let attempt = 0
  const controller = createController({
    listCategories: async () => {
      attempt += 1
      if (attempt === 1) throw Object.assign(new Error('safe'), { code: 'X' })
      return []
    },
    listProducts: async () => [],
  })
  await controller.reload()
  assert.ok(controller.getState().error)
  await controller.reload()
  assert.equal(controller.getState().error, null)
  assert.equal(controller.getState().isLoading, false)
})

test('resposta stale não sobrescreve reload mais novo', async () => {
  const firstCategories = deferred()
  const firstProducts = deferred()
  const secondCategories = deferred()
  const secondProducts = deferred()
  const categoryCalls = [firstCategories, secondCategories]
  const productCalls = [firstProducts, secondProducts]
  const controller = createController({
    listCategories: () => categoryCalls.shift().promise,
    listProducts: () => productCalls.shift().promise,
  })

  const firstReload = controller.reload()
  await Promise.resolve()
  const secondReload = controller.reload()
  secondCategories.resolve([category('new-category')])
  secondProducts.resolve([entry(202, 'new-category')])
  await secondReload
  firstCategories.resolve([category('old-category')])
  firstProducts.resolve([entry(101, 'old-category')])
  await firstReload

  assert.equal(controller.getState().categories[0].id, 'new-category')
  assert.equal(controller.getState().productEntries[0].product.id, 202)
})

test('dispose ignora resposta tardia e atualizações de state', async () => {
  const pendingCategories = deferred()
  const pendingProducts = deferred()
  const controller = createController({
    listCategories: () => pendingCategories.promise,
    listProducts: () => pendingProducts.promise,
  })
  let publications = 0
  controller.subscribe(() => { publications += 1 })
  const loading = controller.reload()
  await Promise.resolve()
  const publicationsBeforeDispose = publications
  controller.dispose()
  pendingCategories.resolve([])
  pendingProducts.resolve([])
  await loading
  assert.equal(publications, publicationsBeforeDispose)
})

test('cleanup cancela request e permite novo effect no replay do StrictMode', async () => {
  const firstCategories = deferred()
  const firstProducts = deferred()
  let attempt = 0
  const controller = createController({
    listCategories: () => {
      attempt += 1
      return attempt === 1 ? firstCategories.promise : Promise.resolve([])
    },
    listProducts: () => attempt === 1 ? firstProducts.promise : Promise.resolve([]),
  })

  const unsubscribe = controller.subscribe(() => {})
  const firstLoad = controller.reload()
  await Promise.resolve()
  unsubscribe()
  controller.cancelPending()

  let finalState
  controller.subscribe((state) => { finalState = state })
  await controller.reload()
  assert.equal(finalState.isLoading, false)
  assert.deepEqual(finalState.productEntries, [])

  firstCategories.resolve([category('stale')])
  firstProducts.resolve([entry(1, 'stale')])
  await firstLoad
  assert.deepEqual(controller.getState().categories, [])
})

test('categoria ausente é inconsistência explícita', async () => {
  const controller = createController({
    listCategories: async () => [],
    listProducts: async () => [entry(101, 'missing')],
  })
  await controller.reload()
  assert.equal(controller.getState().error.code, 'MALFORMED_RESPONSE')
  assert.deepEqual(controller.getState().productEntries, [])
})

test('createCategory bloqueia nome vazio ou maior que 160 antes do repository', async () => {
  let calls = 0
  const controller = createController({
    createCategory: async () => { calls += 1 },
  })
  controller.openCategoryForm()
  controller.setCategoryName('   ')
  assert.equal(await controller.createCategory(), false)
  assert.equal(controller.getState().categoryMutationError.code, 'INVALID_CATEGORY_NAME')
  controller.setCategoryName('x'.repeat(161))
  assert.equal(await controller.createCategory(), false)
  assert.equal(calls, 0)
})

test('nome válido chama create uma vez e sucesso depende do refresh', async () => {
  const names = []
  let listCalls = 0
  const cloudCategory = category()
  const controller = createController({
    async createCategory(name) { names.push(name) },
    async listCategories() { listCalls += 1; return [cloudCategory] },
    async listProducts() { return [] },
  })
  controller.openCategoryForm()
  controller.setCategoryName('  Categoria Cloud  ')
  assert.equal(await controller.createCategory(), true)
  assert.deepEqual(names, ['  Categoria Cloud  '])
  assert.equal(listCalls, 1)
  assert.deepEqual(controller.getState().categories, [cloudCategory])
  assert.equal(controller.getState().categoryName, '')
  assert.equal(controller.getState().isCategoryFormOpen, false)
  assert.equal(controller.getState().categorySuccess, 'Categoria criada com sucesso.')
})

test('duplo submit durante create gera uma única chamada', async () => {
  const pendingCreate = deferred()
  let calls = 0
  const controller = createController({
    createCategory() { calls += 1; return pendingCreate.promise },
    listCategories: async () => [category()],
    listProducts: async () => [],
  })
  controller.openCategoryForm()
  controller.setCategoryName('Categoria Cloud')
  const first = controller.createCategory()
  await new Promise((resolve) => setTimeout(resolve, 0))
  const second = controller.createCategory()
  assert.equal(await second, false)
  assert.equal(calls, 1)
  pendingCreate.resolve({ id: 'category-cloud' })
  assert.equal(await first, true)
})

test('erro de create mantém formulário e não cria categoria local', async () => {
  const failure = Object.assign(new Error('safe'), { code: 'CATEGORY_ALREADY_EXISTS' })
  let listCalls = 0
  const controller = createController({
    createCategory: async () => { throw failure },
    listCategories: async () => { listCalls += 1; return [] },
    listProducts: async () => [],
  })
  controller.openCategoryForm()
  controller.setCategoryName('Categoria Cloud')
  assert.equal(await controller.createCategory(), false)
  assert.equal(controller.getState().isCategoryFormOpen, true)
  assert.equal(controller.getState().categoryName, 'Categoria Cloud')
  assert.equal(controller.getState().categoryMutationError, failure)
  assert.deepEqual(controller.getState().categories, [])
  assert.equal(listCalls, 0)
})

test('write concluído com refresh falho não repete create', async () => {
  let createCalls = 0
  let shouldFailRefresh = true
  const controller = createController({
    createCategory: async () => { createCalls += 1 },
    listCategories: async () => {
      if (shouldFailRefresh) throw Object.assign(new Error('safe'), { code: 'X' })
      return [category()]
    },
    listProducts: async () => [],
  })
  controller.openCategoryForm()
  controller.setCategoryName('Categoria Cloud')
  assert.equal(await controller.createCategory(), false)
  assert.ok(controller.getState().error)
  assert.equal(createCalls, 1)
  assert.equal(await controller.createCategory(), false)
  assert.equal(createCalls, 1)

  shouldFailRefresh = false
  assert.equal(await controller.reload(), true)
  assert.equal(createCalls, 1)
  assert.equal(controller.getState().categorySuccess, 'Categoria criada com sucesso.')
})

test('perda de acesso administrativo bloqueia novas tentativas até refresh', async () => {
  const denied = Object.assign(new Error('safe'), { code: 'ACTIVE_ADMIN_REQUIRED' })
  let calls = 0
  const controller = createController({
    createCategory: async () => { calls += 1; throw denied },
  })
  controller.openCategoryForm()
  controller.setCategoryName('Categoria Cloud')
  await controller.createCategory()
  await controller.createCategory()
  assert.equal(calls, 1)
})

test('ProductListPage não usa providers, seeds ou operações locais', async () => {
  const source = await readFile(
    new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url),
    'utf8',
  )
  for (const forbidden of [
    'useCatalog', 'useInventory', 'CatalogProvider', 'InventoryProvider',
    'localStorage', 'administrativeBackup', 'createBackupData', 'downloadJson',
    'publishProduct', 'deactivateProduct', 'reactivateProduct', 'archiveProduct',
    'restoreDefaultCatalog', 'restoreDefaultInventory',
    'Exportar backup', 'Importar backup', 'Restaurar catálogo padrão',
  ]) {
    assert.doesNotMatch(source, new RegExp(forbidden))
  }
  assert.match(source, /useAdminCatalogList\(\)/)
  assert.match(source, /Produtos cadastrados: <strong>\{products\.length\}<\/strong>/)
})

test('rotas new e edit usam páginas Cloud e listagem não escreve produto', async () => {
  const [app, controller, hook] = await Promise.all([
    readFile(new URL('../../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/services/adminCatalogListController.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/hooks/useAdminCatalogList.js', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(app, /import ProductFormPage/)
  assert.match(app, /path="\/admin\/products\/new" element=\{<CloudProductCreatePage \/>\}/)
  assert.match(app, /path="\/admin\/products\/:id" element=\{<CloudProductEditPage \/>\}/)
  const newLayer = `${controller}\n${hook}`
  for (const rpc of [
    'admin_create_category', 'admin_create_product', 'admin_update_product',
    'admin_set_inventory', 'admin_transition_product_status',
  ]) {
    assert.doesNotMatch(newLayer, new RegExp(rpc))
  }
})

test('UI oferece create, edição, lifecycle e estoque apenas para não arquivado', async () => {
  const source = await readFile(
    new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /Nova categoria/)
  assert.match(source, /Criar categoria/)
  assert.match(source, /Categorias cadastradas: \{categories\.length\}/)
  assert.match(source, />Editar<\/Link>/)
  for (const action of ['Publicar', 'Inativar', 'Reativar', 'Arquivar']) {
    assert.match(source, new RegExp(action))
  }
  assert.match(source, />\s*Estoque\s*<\/button>/)
  assert.match(source, /product\.status !== 'archived'/)
  for (const action of [
    'Editar categoria', 'Excluir categoria',
    'Atualizar estoque', 'Controlar estoque',
  ]) {
    assert.doesNotMatch(source, new RegExp(action))
  }
})

test('categorias iniciam recolhidas com controle acessível e grid responsivo', async () => {
  const [source, css] = await Promise.all([
    readFile(new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/App.css', import.meta.url), 'utf8'),
  ])
  assert.match(source, /useState\(false\)/)
  assert.match(source, /aria-expanded=\{areCategoriesExpanded\}/)
  assert.match(source, /aria-controls="admin-categories-region"/)
  assert.match(source, /hidden=\{!areCategoriesExpanded\}/)
  assert.match(source, /Mostrar categorias/)
  assert.match(source, /Ocultar categorias/)
  assert.match(source, /Categorias cadastradas: \{categories\.length\}/)
  assert.match(source, /className="admin-categories-grid"/)
  assert.doesNotMatch(source, /localStorage|sessionStorage/)
  assert.match(css, /\.admin-categories-grid\s*\{[\s\S]*grid-template-columns: repeat\(2,/)
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.admin-categories-grid\s*\{[\s\S]*grid-template-columns: 1fr;/)
})

test('tabela usa badges textuais e mantém ações administrativas visíveis', async () => {
  const [source, css] = await Promise.all([
    readFile(new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/App.css', import.meta.url), 'utf8'),
  ])
  assert.match(source, /admin-status-badge admin-status-\$\{product\.status\}/)
  assert.match(source, /admin-availability-badge/)
  assert.match(source, />Editar<\/Link>/)
  assert.match(source, />\s*Estoque\s*<\/button>/)
  for (const action of ['Publicar', 'Inativar', 'Reativar', 'Arquivar']) {
    assert.match(source, new RegExp(action))
  }
  assert.match(css, /\.admin-row-actions\s*\{[\s\S]*flex-wrap: wrap;/)
  assert.match(css, /\.admin-products-table td:nth-child\(4\)[\s\S]*white-space: normal;/)
  assert.match(css, /\.admin-products-table td:nth-child\(5\)[\s\S]*white-space: normal;/)
  assert.match(css, /\.admin-products-table td:nth-child\(3\)[\s\S]*white-space: nowrap;/)
})

test('ProductListPage consome flash transitório e limpa navigation state', async () => {
  const source = await readFile(
    new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /location\.state\?\.adminFlash/)
  assert.match(source, /<AdminToast toast=\{toast\}/)
  assert.match(source, /navigate\(location\.pathname, \{ replace: true, state: null \}\)/)
  assert.doesNotMatch(source, /localStorage|sessionStorage/)
})

test('painel inventory confirma desativação e não usa persistência local', async () => {
  const source = await readFile(
    new URL('../../src/components/AdminInventoryPanel.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /window\.confirm\(/)
  assert.match(source, /Desativar controle de estoque/)
  assert.match(source, /A quantidade atual deixará de ser persistida/)
  assert.match(source, /Atualizando estoque\.\.\./)
  assert.match(source, /O estoque foi alterado desde que você abriu esta tela\./)
  assert.match(source, /Recarregar estoque/)
  assert.match(source, /isDirty && !window\.confirm/)
  assert.doesNotMatch(source, /localStorage|sessionStorage/)
})

test('ações lifecycle são exatas por status e archived é terminal', () => {
  assert.deepEqual(getProductLifecycleActions('draft'), ['publish', 'archive'])
  assert.deepEqual(getProductLifecycleActions('active'), ['deactivate', 'archive'])
  assert.deepEqual(getProductLifecycleActions('inactive'), ['reactivate', 'archive'])
  assert.deepEqual(getProductLifecycleActions('archived'), [])
  assert.deepEqual(getProductLifecycleActions('unknown'), [])
})

test('lifecycle usa version Cloud, preserva inventory e só confirma sucesso após refresh', async () => {
  let reads = 0
  const calls = []
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => {
      reads += 1
      return [reads === 1 ? lifecycleEntry('draft', 2) : lifecycleEntry('active', 3)]
    },
    changeProductLifecycle: async (...args) => {
      calls.push(args)
      return lifecycleEntry('active', 3)
    },
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), true)
  assert.deepEqual(calls, [[1, 2, 'publish']])
  assert.equal(reads, 2)
  assert.equal(controller.getState().lifecycleSuccess, 'Produto publicado com sucesso.')
  assert.equal(controller.getState().productEntries[0].product.version, 3)
  assert.equal(controller.getState().productEntries[0].inventory.version, 1)
})

test('toast de lifecycle não é liberado antes do refresh remoto', async () => {
  const categoriesRefresh = deferred()
  const productsRefresh = deferred()
  let categoryReads = 0
  let productReads = 0
  const controller = createController({
    listCategories: () => {
      categoryReads += 1
      return categoryReads === 1 ? Promise.resolve([category()]) : categoriesRefresh.promise
    },
    listProducts: () => {
      productReads += 1
      return productReads === 1
        ? Promise.resolve([lifecycleEntry('draft', 2)])
        : productsRefresh.promise
    },
    changeProductLifecycle: async () => lifecycleEntry('active', 3),
  })
  await controller.reload()
  const mutation = controller.changeProductLifecycle(1, 'publish')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().lifecycleSuccess, null)
  assert.equal(controller.getState().lifecycleConfirmationPending, true)
  categoriesRefresh.resolve([category()])
  productsRefresh.resolve([lifecycleEntry('active', 3)])
  assert.equal(await mutation, true)
  assert.equal(controller.getState().lifecycleSuccess, 'Produto publicado com sucesso.')
})

test('lifecycle falha fechado se inventory version mudar', async () => {
  let reads = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => {
      reads += 1
      return [reads === 1
        ? lifecycleEntry('draft', 2, 1)
        : lifecycleEntry('active', 3, 2)]
    },
    changeProductLifecycle: async () => lifecycleEntry('active', 3, 2),
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(controller.getState().lifecycleSuccess, null)
  assert.equal(controller.getState().lifecycleConfirmationPending, true)
})

test('lifecycle bloqueia duplo clique e ação impossível', async () => {
  const pending = deferred()
  let calls = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [lifecycleEntry('draft', 2)],
    changeProductLifecycle: () => { calls += 1; return pending.promise },
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'reactivate'), false)
  const first = controller.changeProductLifecycle(1, 'publish')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(calls, 1)
  pending.resolve(lifecycleEntry('active', 3))
  await first
})

test('stale lifecycle não faz retry e exige reload', async () => {
  let calls = 0
  const failure = Object.assign(new Error('safe'), { code: 'STALE_PRODUCT_VERSION' })
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [lifecycleEntry('draft', 2)],
    changeProductLifecycle: async () => { calls += 1; throw failure },
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.deepEqual(controller.getState().lifecycleStaleProductIds, [1])
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(calls, 1)
})

test('stale lifecycle não bloqueia outro produto', async () => {
  let calls = 0
  const otherEntry = lifecycleEntry('draft', 2)
  otherEntry.product.id = 2
  otherEntry.product.sku = 'CS-00002'
  otherEntry.inventory.productId = 2
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [lifecycleEntry('draft', 2), otherEntry],
    changeProductLifecycle: async (productId) => {
      calls += 1
      throw Object.assign(new Error('safe'), {
        code: productId === 1 ? 'STALE_PRODUCT_VERSION' : 'ADMIN_CATALOG_BACKEND_ERROR',
      })
    },
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(await controller.changeProductLifecycle(2, 'publish'), false)
  assert.equal(calls, 2)
  assert.deepEqual(controller.getState().lifecycleStaleProductIds, [1])
})

test('write lifecycle com refresh falho não repete mutation nem mostra sucesso', async () => {
  let reads = 0
  let calls = 0
  const controller = createController({
    listCategories: async () => {
      reads += 1
      if (reads > 1) throw new Error('safe')
      return [category()]
    },
    listProducts: async () => [lifecycleEntry('draft', 2)],
    changeProductLifecycle: async () => { calls += 1; return lifecycleEntry('active', 3) },
  })
  await controller.reload()
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(controller.getState().lifecycleConfirmationPending, true)
  assert.equal(controller.getState().lifecycleSuccess, null)
  assert.equal(await controller.changeProductLifecycle(1, 'publish'), false)
  assert.equal(calls, 1)
})

test('inventory Cloud abre com unidade derivada e untracked exige quantidade inicial', async () => {
  let calls = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [inventoryEntry()],
    updateInventory: async () => { calls += 1 },
  })
  await controller.reload()
  assert.equal(controller.openInventory(1), true)
  assert.equal(controller.getState().inventoryProductId, 1)
  assert.equal(controller.getState().productEntries[0].inventory.stockUnit, 'gram')
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(controller.getState().inventoryError.code, 'INVALID_INVENTORY_QUANTITY')
  assert.equal(calls, 0)
})

test('inputs numéricos administrativos usam proteção de wheel consistente', async () => {
  const [createPage, editPage, inventoryPanel, legacyForm] = await Promise.all([
    readFile(new URL('../../src/pages/admin/CloudProductCreatePage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/pages/admin/CloudProductEditPage.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/components/AdminInventoryPanel.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/pages/admin/ProductFormPage.jsx', import.meta.url), 'utf8'),
  ])
  for (const source of [createPage, editPage, inventoryPanel, legacyForm]) {
    assert.match(source, /onWheel=\{blurNumberInputOnWheel\}/)
  }
  assert.doesNotMatch(createPage, /onKeyDown=/)
  assert.doesNotMatch(editPage, /onKeyDown=/)
  assert.match(inventoryPanel, /step="1"/)
  assert.match(inventoryPanel, /max="2147483647"/)
  assert.match(createPage, /inputMode="numeric"[\s\S]*formatCurrencyInput/)
})

test('inventory usa inventory.version, aceita zero e preserva product.version', async () => {
  const calls = []
  let reads = 0
  const before = inventoryEntry({ productVersion: 3, inventoryVersion: 7 })
  const after = inventoryEntry({
    productVersion: 3, inventoryVersion: 8, trackingMode: 'tracked', availableQuantity: 0,
  })
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => (++reads === 1 ? [before] : [after]),
    updateInventory: async (...args) => {
      calls.push(args)
      return after.inventory
    },
  })
  await controller.reload()
  controller.openInventory(1)
  controller.setInventoryQuantity('0')
  assert.equal(await controller.updateInventory(1, 'tracked'), true)
  assert.deepEqual(calls, [[1, 7, 'tracked', 0]])
  assert.equal(controller.getState().productEntries[0].product.version, 3)
  assert.equal(controller.getState().productEntries[0].inventory.version, 8)
  assert.equal(controller.getState().inventorySuccess, 'Estoque atualizado com sucesso.')
})

test('inventory aceita quantidade positiva e rejeita negativo, fração e acima de int32', async () => {
  let calls = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [inventoryEntry()],
    updateInventory: async () => { calls += 1 },
  })
  await controller.reload()
  controller.openInventory(1)
  for (const invalid of ['-1', '1.5', '2147483648']) {
    controller.setInventoryQuantity(invalid)
    assert.equal(await controller.updateInventory(1, 'tracked'), false)
  }
  controller.setInventoryQuantity('1250')
  const pending = controller.updateInventory(1, 'tracked')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(calls, 1)
  void pending
})

test('produto archived não abre estoque e controller rejeita mutation direta', async () => {
  let calls = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [inventoryEntry({ status: 'archived' })],
    updateInventory: async () => { calls += 1 },
  })
  await controller.reload()
  assert.equal(controller.openInventory(1), false)
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(controller.getState().inventoryError.code, 'ARCHIVED_INVENTORY_READ_ONLY')
  assert.equal(calls, 0)
})

test('desativar controle envia untracked/null e refresh remove quantidade com version incrementada', async () => {
  const calls = []
  let reads = 0
  const before = inventoryEntry({
    inventoryVersion: 1, trackingMode: 'tracked', availableQuantity: 987,
  })
  const after = inventoryEntry({ inventoryVersion: 2, trackingMode: 'untracked' })
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => (++reads === 1 ? [before] : [after]),
    updateInventory: async (...args) => {
      calls.push(args)
      return after.inventory
    },
  })
  await controller.reload()
  controller.openInventory(1)
  assert.equal(await controller.updateInventory(1, 'untracked'), true)
  assert.deepEqual(calls, [[1, 1, 'untracked', null]])
  const inventory = controller.getState().productEntries[0].inventory
  assert.equal(inventory.version, 2)
  assert.equal(inventory.trackingMode, 'untracked')
  assert.equal(Object.hasOwn(inventory, 'availableQuantity'), false)
})

test('toast de inventory só é liberado depois do refresh remoto confirmado', async () => {
  const categoriesRefresh = deferred()
  const productsRefresh = deferred()
  let categoryReads = 0
  let productReads = 0
  const before = inventoryEntry()
  const after = inventoryEntry({
    inventoryVersion: 2, trackingMode: 'tracked', availableQuantity: 15,
  })
  const controller = createController({
    listCategories: () => (++categoryReads === 1
      ? Promise.resolve([category()])
      : categoriesRefresh.promise),
    listProducts: () => (++productReads === 1
      ? Promise.resolve([before])
      : productsRefresh.promise),
    updateInventory: async () => after.inventory,
  })
  await controller.reload()
  controller.openInventory(1)
  controller.setInventoryQuantity('15')
  const mutation = controller.updateInventory(1, 'tracked')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(controller.getState().inventorySuccess, null)
  assert.equal(controller.getState().inventoryConfirmationPending, true)
  categoriesRefresh.resolve([category()])
  productsRefresh.resolve([after])
  assert.equal(await mutation, true)
  assert.equal(controller.getState().inventorySuccess, 'Estoque atualizado com sucesso.')
})

test('inventory bloqueia duplo submit e stale não faz retry', async () => {
  const pending = deferred()
  let calls = 0
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => [inventoryEntry()],
    updateInventory: () => { calls += 1; return pending.promise },
  })
  await controller.reload()
  controller.openInventory(1)
  controller.setInventoryQuantity('10')
  const first = controller.updateInventory(1, 'tracked')
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(calls, 1)
  pending.reject(Object.assign(new Error('safe'), { code: 'STALE_INVENTORY_VERSION' }))
  assert.equal(await first, false)
  assert.equal(controller.getState().inventoryStaleProductId, 1)
  assert.equal(controller.getState().inventoryProductId, 1)
  assert.equal(controller.getState().inventoryQuantity, '10')
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(calls, 1)
})

test('recarregar estoque substitui quantidade/version remotas e libera após refresh', async () => {
  let reads = 0
  let calls = 0
  const before = inventoryEntry({ inventoryVersion: 1 })
  const after = inventoryEntry({
    productVersion: 99,
    inventoryVersion: 2,
    trackingMode: 'tracked',
    availableQuantity: 25,
  })
  const controller = createController({
    listCategories: async () => [category()],
    listProducts: async () => (++reads === 1 ? [before] : [after]),
    updateInventory: async () => {
      calls += 1
      throw Object.assign(new Error('safe'), { code: 'STALE_INVENTORY_VERSION' })
    },
  })
  await controller.reload()
  controller.openInventory(1)
  controller.setInventoryQuantity('10')
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(controller.getState().inventoryQuantity, '10')
  assert.equal(await controller.refreshInventory(1), true)
  assert.equal(controller.getState().inventoryQuantity, '25')
  assert.equal(controller.getState().productEntries[0].inventory.version, 2)
  assert.equal(controller.getState().productEntries[0].product.version, 99)
  assert.equal(controller.getState().inventoryStaleProductId, null)
  assert.equal(calls, 1)
})

test('write inventory com refresh falho não repete mutation nem mostra sucesso', async () => {
  let categoryReads = 0
  let calls = 0
  const before = inventoryEntry()
  const result = inventoryEntry({
    inventoryVersion: 2, trackingMode: 'tracked', availableQuantity: 10,
  }).inventory
  const controller = createController({
    listCategories: async () => {
      categoryReads += 1
      if (categoryReads > 1) throw new Error('safe')
      return [category()]
    },
    listProducts: async () => [before],
    updateInventory: async () => { calls += 1; return result },
  })
  await controller.reload()
  controller.openInventory(1)
  controller.setInventoryQuantity('10')
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(controller.getState().inventoryConfirmationPending, true)
  assert.equal(controller.getState().inventorySuccess, null)
  assert.equal(await controller.updateInventory(1, 'tracked'), false)
  assert.equal(calls, 1)
})
