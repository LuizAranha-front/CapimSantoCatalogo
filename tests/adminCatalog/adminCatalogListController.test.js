import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { createAdminCatalogListController } from '../../src/services/adminCatalogListController.js'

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

test('estado inicial é loading fail-closed sem catálogo local', () => {
  const controller = createController({})
  assert.deepEqual(controller.getState(), {
    categories: [], productEntries: [], isLoading: true, error: null,
    isCategoryFormOpen: false, categoryName: '', isCreatingCategory: false,
    categoryMutationError: null, categorySuccess: null,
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

test('UI oferece create de categoria e link de edição, sem lifecycle', async () => {
  const source = await readFile(
    new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url),
    'utf8',
  )
  assert.match(source, /Nova categoria/)
  assert.match(source, /Criar categoria/)
  assert.match(source, /Categorias cadastradas: \{categories\.length\}/)
  assert.match(source, />Editar<\/Link>/)
  for (const action of [
    'Editar categoria', 'Excluir categoria',
    'Publicar', 'Inativar', 'Reativar', 'Arquivar',
  ]) {
    assert.doesNotMatch(source, new RegExp(action))
  }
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
