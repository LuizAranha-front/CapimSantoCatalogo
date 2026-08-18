import { CATEGORY_DEFS } from '../data/categories.js'
import { PRODUCTS } from '../data/products.js'
import { validateCatalogData } from '../domain/productValidation.js'

export const CATALOG_STORAGE_KEY = 'capimSantoCatalog'
export const CATALOG_SCHEMA_VERSION = 2
export const CATALOG_SEED_VERSION = 1

export class CatalogStorageError extends Error {
  constructor(code, message, details = []) {
    super(message)
    this.name = 'CatalogStorageError'
    this.code = code
    this.details = details
  }
}

function cloneValue(value) {
  return JSON.parse(JSON.stringify(value))
}

function getStorage() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return null
  }

  return window.localStorage
}

function validateCatalog(catalog) {
  const result = validateCatalogData({
    products: catalog.products,
    categories: catalog.categories,
  })

  if (!result.isValid) {
    throw new CatalogStorageError(
      'INVALID_CATALOG',
      'O catálogo armazenado possui dados inválidos.',
      result.errors,
    )
  }
}

function createEnvelope(catalog, seedVersion = CATALOG_SEED_VERSION) {
  return {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    seedVersion,
    products: cloneValue(catalog.products),
    categories: cloneValue(catalog.categories),
  }
}

function createSeedCatalog() {
  return {
    products: cloneValue(PRODUCTS),
    categories: cloneValue(CATEGORY_DEFS),
  }
}

function validateEnvelopeSeedVersion(envelope) {
  if (!Number.isSafeInteger(envelope.seedVersion) || envelope.seedVersion < 1) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_SEED_VERSION',
      'A versão do seed do catálogo local é inválida.',
    )
  }
}

function getCatalogFromEnvelope(envelope) {
  if (!Array.isArray(envelope.products)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_PRODUCTS',
      'A lista de produtos do catálogo local é inválida.',
    )
  }

  if (!Array.isArray(envelope.categories)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG_CATEGORIES',
      'A lista de categorias do catálogo local é inválida.',
    )
  }

  const catalog = {
    products: envelope.products,
    categories: envelope.categories,
  }

  validateCatalog(catalog)
  return cloneValue(catalog)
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
    return createSeedCatalog()
  }

  const storedValue = storage.getItem(CATALOG_STORAGE_KEY)

  if (storedValue === null) {
    const envelope = createEnvelope(createSeedCatalog())
    persistEnvelope(storage, envelope)
    return getCatalogFromEnvelope(envelope)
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

  if (![1, CATALOG_SCHEMA_VERSION].includes(envelope.schemaVersion)) {
    throw new CatalogStorageError(
      'UNSUPPORTED_CATALOG_SCHEMA',
      `A versão ${String(envelope.schemaVersion)} do catálogo local não é suportada.`,
    )
  }

  validateEnvelopeSeedVersion(envelope)

  if (envelope.schemaVersion === 1) {
    if (!Array.isArray(envelope.products)) {
      throw new CatalogStorageError(
        'INVALID_CATALOG_PRODUCTS',
        'A lista de produtos do catálogo local é inválida.',
      )
    }

    const migratedEnvelope = createEnvelope(
      {
        products: envelope.products,
        categories: CATEGORY_DEFS,
      },
      envelope.seedVersion,
    )
    const migratedCatalog = getCatalogFromEnvelope(migratedEnvelope)

    persistEnvelope(storage, migratedEnvelope)
    return migratedCatalog
  }

  return getCatalogFromEnvelope(envelope)
}

export function saveCatalog(catalog) {
  if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
    throw new CatalogStorageError(
      'INVALID_CATALOG',
      'O catálogo deve ser um objeto não nulo.',
    )
  }

  validateCatalog(catalog)
  const storedCatalog = cloneValue(catalog)
  const storage = getStorage()

  if (storage) {
    persistEnvelope(storage, createEnvelope(storedCatalog))
  }

  return cloneValue(storedCatalog)
}

export function resetCatalog() {
  return saveCatalog(createSeedCatalog())
}
