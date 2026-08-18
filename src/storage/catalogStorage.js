import { CATEGORY_DEFS } from '../data/categories.js'
import { PRODUCTS } from '../data/products.js'
import { validateCatalogData } from '../domain/productValidation.js'

export const CATALOG_STORAGE_KEY = 'capimSantoCatalog'
export const CATALOG_SCHEMA_VERSION = 1
export const CATALOG_SEED_VERSION = 1

export class CatalogStorageError extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.name = 'CatalogStorageError'
    this.code = code
    this.details = details
  }
}

function cloneProducts(products) {
  return JSON.parse(JSON.stringify(products))
}

function getStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }

  return window.localStorage
}

function validateProducts(products) {
  const result = validateCatalogData({
    products,
    categories: CATEGORY_DEFS,
  })

  if (!result.isValid) {
    throw new CatalogStorageError(
      'INVALID_CATALOG',
      'O catálogo armazenado possui dados inválidos.',
      result.errors,
    )
  }
}

function createEnvelope(products) {
  return {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    seedVersion: CATALOG_SEED_VERSION,
    products: cloneProducts(products),
  }
}

function persistEnvelope(storage, envelope) {
  try {
    storage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(envelope))
  } catch (error) {
    throw new CatalogStorageError(
      'CATALOG_WRITE_FAILED',
      'Não foi possível salvar o catálogo local.',
      [error],
    )
  }
}

export function loadCatalog() {
  const storage = getStorage()

  if (!storage) {
    return cloneProducts(PRODUCTS)
  }

  const storedValue = storage.getItem(CATALOG_STORAGE_KEY)

  if (storedValue === null) {
    const envelope = createEnvelope(PRODUCTS)
    persistEnvelope(storage, envelope)
    return cloneProducts(envelope.products)
  }

  let envelope

  try {
    envelope = JSON.parse(storedValue)
  } catch (error) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_JSON',
      'O catálogo local não contém JSON válido.',
      [error],
    )
  }

  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_ENVELOPE',
      'O formato do catálogo local é inválido.',
    )
  }

  if (envelope.schemaVersion !== CATALOG_SCHEMA_VERSION) {
    throw new CatalogStorageError(
      'UNSUPPORTED_CATALOG_SCHEMA',
      `A versão ${String(envelope.schemaVersion)} do catálogo local não é suportada.`,
    )
  }

  if (!Number.isSafeInteger(envelope.seedVersion) || envelope.seedVersion < 1) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_SEED_VERSION',
      'A versão do seed do catálogo local é inválida.',
    )
  }

  if (!Array.isArray(envelope.products)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_PRODUCTS',
      'A lista de produtos do catálogo local é inválida.',
    )
  }

  validateProducts(envelope.products)

  return cloneProducts(envelope.products)
}

export function saveCatalog(products) {
  if (!Array.isArray(products)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_PRODUCTS',
      'A lista de produtos do catálogo deve ser um array.',
    )
  }

  validateProducts(products)

  const storedProducts = cloneProducts(products)
  const storage = getStorage()

  if (storage) {
    persistEnvelope(storage, createEnvelope(storedProducts))
  }

  return cloneProducts(storedProducts)
}

export function resetCatalog() {
  return saveCatalog(PRODUCTS)
}
