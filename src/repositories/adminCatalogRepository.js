/**
 * @typedef {Object} AdminCatalogRepository
 * @property {() => Promise<Array<object>>} listCategories
 * @property {() => Promise<Array<{product: object, inventory: object}>>} listProducts
 * @property {(name: string) => Promise<{id: string, name: string, sortOrder: number, version: number}>} createCategory
 * @property {(productInput: object) => Promise<{product: object, inventory: object}>} createProduct
 * @property {(productId: number|string, expectedVersion: number, changes: object) => Promise<{product: object, inventory: object}>} updateProduct
 * @property {(productId: number|string, expectedVersion: number, action: string) => Promise<{product: object, inventory: object}>} changeProductLifecycle
 * @property {(productId: number|string, expectedVersion: number, trackingMode: string, availableQuantity: number|null) => Promise<object>} updateInventory
 */

export const ADMIN_CATALOG_REPOSITORY_METHODS = Object.freeze([
  'listCategories',
  'listProducts',
  'createCategory',
  'createProduct',
  'updateProduct',
  'changeProductLifecycle',
  'updateInventory',
])
