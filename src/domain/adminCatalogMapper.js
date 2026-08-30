const PRODUCT_STATUSES = new Set(['draft', 'active', 'inactive', 'archived'])
const SALE_TYPES = new Set(['bulk', 'unit'])
const TRACKING_MODES = new Set(['tracked', 'untracked'])

export class AdminCatalogMappingError extends Error {
  constructor(path) {
    super('A resposta do catálogo administrativo é inválida.')
    this.name = 'AdminCatalogMappingError'
    this.code = 'MALFORMED_RESPONSE'
    this.path = path
  }
}

function invalid(path) {
  throw new AdminCatalogMappingError(path)
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function requireObject(value, path) {
  if (!isObject(value)) invalid(path)
  return value
}

function requireString(value, path, { nonEmpty = true } = {}) {
  if (typeof value !== 'string' || (nonEmpty && value.trim().length === 0)) invalid(path)
  return value
}

function requireId(value, path) {
  if (
    (typeof value !== 'string' || value.trim().length === 0) &&
    (!Number.isSafeInteger(value) || value < 1)
  ) {
    invalid(path)
  }
  return value
}

function requireNullableString(value, path) {
  if (value !== null && typeof value !== 'string') invalid(path)
  return value
}

function requireInteger(value, path, minimum) {
  if (!Number.isSafeInteger(value) || value < minimum) invalid(path)
  return value
}

function requireTimestamp(value, path) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T/.test(value) ||
    !Number.isFinite(Date.parse(value))
  ) {
    invalid(path)
  }
  return value
}

function requireStringArray(value, path) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) invalid(path)
  return [...value]
}

function requireNullableStringArray(value, path) {
  if (value === null) return null
  return requireStringArray(value, path)
}

function mapCategory(value, path) {
  const category = requireObject(value, path)
  return {
    id: requireString(category.id, `${path}.id`),
    name: requireString(category.name, `${path}.name`),
    sortOrder: requireInteger(category.sortOrder, `${path}.sortOrder`, 0),
    version: requireInteger(category.version, `${path}.version`, 1),
    createdAt: requireTimestamp(category.createdAt, `${path}.createdAt`),
    updatedAt: requireTimestamp(category.updatedAt, `${path}.updatedAt`),
  }
}

function mapPricePolicy(value, saleType, path) {
  const policy = requireObject(value, path)
  const expectedMode = saleType === 'bulk' ? 'per_kg' : 'per_unit'
  if (policy.mode !== expectedMode) invalid(`${path}.mode`)

  const currency = requireString(policy.currency, `${path}.currency`)
  if (!/^[A-Z]{3}$/.test(currency)) invalid(`${path}.currency`)

  return {
    mode: policy.mode,
    priceCents: requireInteger(policy.priceCents, `${path}.priceCents`, 0),
    currency,
  }
}

function mapProduct(value, path) {
  const product = requireObject(value, path)
  if (!PRODUCT_STATUSES.has(product.status)) invalid(`${path}.status`)
  if (!SALE_TYPES.has(product.saleType)) invalid(`${path}.saleType`)
  if (typeof product.isAvailable !== 'boolean') invalid(`${path}.isAvailable`)
  if (typeof product.isFeatured !== 'boolean') invalid(`${path}.isFeatured`)
  if (product.bulkConfig !== null) invalid(`${path}.bulkConfig`)
  if (product.unitConfig !== null) invalid(`${path}.unitConfig`)
  if (product.sortOrder !== null) requireInteger(product.sortOrder, `${path}.sortOrder`, 0)

  return {
    id: requireId(product.id, `${path}.id`),
    sku: requireString(product.sku, `${path}.sku`),
    slug: requireString(product.slug, `${path}.slug`),
    name: requireString(product.name, `${path}.name`),
    categoryId: requireString(product.categoryId, `${path}.categoryId`),
    status: product.status,
    isAvailable: product.isAvailable,
    isFeatured: product.isFeatured,
    saleType: product.saleType,
    pricePolicy: mapPricePolicy(product.pricePolicy, product.saleType, `${path}.pricePolicy`),
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: requireNullableString(product.imagePrimary, `${path}.imagePrimary`),
    shortDescription: requireNullableString(product.shortDescription, `${path}.shortDescription`),
    description: requireNullableString(product.description, `${path}.description`),
    usageSuggestion: requireNullableString(product.usageSuggestion, `${path}.usageSuggestion`),
    properties: requireStringArray(product.properties, `${path}.properties`),
    cautions: requireNullableStringArray(product.cautions, `${path}.cautions`),
    ingredients: requireNullableStringArray(product.ingredients, `${path}.ingredients`),
    glutenStatement: requireNullableString(product.glutenStatement, `${path}.glutenStatement`),
    sortOrder: product.sortOrder,
    version: requireInteger(product.version, `${path}.version`, 1),
    createdAt: requireTimestamp(product.createdAt, `${path}.createdAt`),
    updatedAt: requireTimestamp(product.updatedAt, `${path}.updatedAt`),
  }
}

function mapInventory(value, product, path) {
  const inventory = requireObject(value, path)
  const productId = requireId(inventory.productId, `${path}.productId`)
  if (productId !== product.id) invalid(`${path}.productId`)
  if (!TRACKING_MODES.has(inventory.trackingMode)) invalid(`${path}.trackingMode`)

  const expectedStockUnit = product.saleType === 'bulk' ? 'gram' : 'unit'
  if (inventory.stockUnit !== expectedStockUnit) invalid(`${path}.stockUnit`)

  const mapped = {
    productId,
    trackingMode: inventory.trackingMode,
    stockUnit: inventory.stockUnit,
    version: requireInteger(inventory.version, `${path}.version`, 1),
    updatedAt: requireTimestamp(inventory.updatedAt, `${path}.updatedAt`),
  }

  if (inventory.trackingMode === 'untracked') {
    if (inventory.availableQuantity !== null) invalid(`${path}.availableQuantity`)
  } else {
    mapped.availableQuantity = requireInteger(
      inventory.availableQuantity,
      `${path}.availableQuantity`,
      0,
    )
  }

  return mapped
}

export function mapAdminCategories(value) {
  if (!Array.isArray(value)) invalid('categories')
  return value.map((category, index) => mapCategory(category, `categories[${index}]`))
}

export function mapCreatedAdminCategory(value) {
  const category = requireObject(value, 'category')
  return {
    id: requireString(category.id, 'category.id'),
    name: requireString(category.name, 'category.name'),
    sortOrder: requireInteger(category.sortOrder, 'category.sortOrder', 0),
    version: requireInteger(category.version, 'category.version', 1),
  }
}

export function mapCreatedAdminProduct(value) {
  const result = requireObject(value, 'result')
  const product = requireObject(result.product, 'result.product')
  const inventory = requireObject(result.inventory, 'result.inventory')
  const id = requireId(product.id, 'result.product.id')
  if (product.status !== 'draft') invalid('result.product.status')
  if (!SALE_TYPES.has(product.saleType)) invalid('result.product.saleType')
  if (inventory.productId !== id) invalid('result.inventory.productId')
  if (inventory.trackingMode !== 'untracked') invalid('result.inventory.trackingMode')
  if (inventory.availableQuantity !== null) invalid('result.inventory.availableQuantity')

  return {
    product: {
      id,
      sku: requireString(product.sku, 'result.product.sku'),
      status: 'draft',
      saleType: product.saleType,
      pricePolicy: mapPricePolicy(
        product.pricePolicy,
        product.saleType,
        'result.product.pricePolicy',
      ),
      version: requireInteger(product.version, 'result.product.version', 1),
    },
    inventory: {
      productId: id,
      trackingMode: 'untracked',
      stockUnit: product.saleType === 'bulk' ? 'gram' : 'unit',
      version: requireInteger(inventory.version, 'result.inventory.version', 1),
    },
  }
}

export function mapAdminProducts(value) {
  if (!Array.isArray(value)) invalid('products')
  return value.map((entry, index) => {
    const path = `products[${index}]`
    const item = requireObject(entry, path)
    const product = mapProduct(item.product, `${path}.product`)
    return {
      product,
      inventory: mapInventory(item.inventory, product, `${path}.inventory`),
    }
  })
}
