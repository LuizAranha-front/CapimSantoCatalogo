/**
 * @typedef {Object} AdminCatalogRepository
 * @property {() => Promise<Array<object>>} listCategories
 * @property {() => Promise<Array<{product: object, inventory: object}>>} listProducts
 * @property {(name: string) => Promise<{id: string, name: string, sortOrder: number, version: number}>} createCategory
 */

export const ADMIN_CATALOG_REPOSITORY_METHODS = Object.freeze([
  'listCategories',
  'listProducts',
  'createCategory',
])
