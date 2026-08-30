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

test('ProductListPage não usa providers, seeds ou operações locais', async () => {
  const source = await readFile(
    new URL('../../src/pages/admin/ProductListPage.jsx', import.meta.url),
    'utf8',
  )
  for (const forbidden of [
    'useCatalog', 'useInventory', 'CatalogProvider', 'InventoryProvider',
    'localStorage', 'administrativeBackup', 'createBackupData', 'downloadJson',
    'publishProduct', 'deactivateProduct', 'reactivateProduct', 'archiveProduct',
    'restoreDefaultCatalog', 'restoreDefaultInventory', 'Novo produto', 'Editar',
    'Exportar backup', 'Importar backup', 'Restaurar catálogo padrão',
  ]) {
    assert.doesNotMatch(source, new RegExp(forbidden))
  }
  assert.match(source, /useAdminCatalogList\(\)/)
  assert.match(source, /Produtos cadastrados: <strong>\{products\.length\}<\/strong>/)
})

test('rotas new/edit redirecionam e camada nova não chama RPCs de escrita', async () => {
  const [app, controller, hook] = await Promise.all([
    readFile(new URL('../../src/App.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../../src/services/adminCatalogListController.js', import.meta.url), 'utf8'),
    readFile(new URL('../../src/hooks/useAdminCatalogList.js', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(app, /import ProductFormPage/)
  assert.match(app, /path="\/admin\/products\/new" element=\{<Navigate to="\/admin\/products" replace \/>\}/)
  assert.match(app, /path="\/admin\/products\/:id" element=\{<Navigate to="\/admin\/products" replace \/>\}/)
  const newLayer = `${controller}\n${hook}`
  for (const rpc of [
    'admin_create_category', 'admin_create_product', 'admin_update_product',
    'admin_set_inventory', 'admin_transition_product_status',
  ]) {
    assert.doesNotMatch(newLayer, new RegExp(rpc))
  }
})
