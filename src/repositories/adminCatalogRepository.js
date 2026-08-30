/**
 * @typedef {Object} AdminCatalogRepository
 * @property {() => Promise<Array<object>>} listCategories
 * @property {() => Promise<Array<{product: object, inventory: object}>>} listProducts
 */

export const ADMIN_CATALOG_REPOSITORY_METHODS = Object.freeze([
  'listCategories',
  'listProducts',
])
