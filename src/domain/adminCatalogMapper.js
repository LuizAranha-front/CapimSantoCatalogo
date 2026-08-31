const PRODUCT_STATUSES = new Set(['draft', 'active', 'inactive', 'archived'])
const SALE_TYPES = new Set(['bulk', 'unit'])
const TRACKING_MODES = new Set(['tracked', 'untracked'])
const POSTGRES_INTEGER_MAX = 2147483647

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
    if (mapped.availableQuantity > POSTGRES_INTEGER_MAX) invalid(`${path}.availableQuantity`)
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

export function mapUpdatedAdminProduct(value) {
  const result = requireObject(value, 'result')
  const rawProduct = requireObject(result.product, 'result.product')
  const rawInventory = requireObject(result.inventory, 'result.inventory')
  const saleType = rawProduct.saleType
  if (!PRODUCT_STATUSES.has(rawProduct.status)) invalid('result.product.status')
  if (!SALE_TYPES.has(saleType)) invalid('result.product.saleType')
  if (typeof rawProduct.isAvailable !== 'boolean') invalid('result.product.isAvailable')
  if (typeof rawProduct.isFeatured !== 'boolean') invalid('result.product.isFeatured')
  if (rawProduct.sortOrder !== null) requireInteger(rawProduct.sortOrder, 'result.product.sortOrder', 0)
  const product = {
    id: requireId(rawProduct.id, 'result.product.id'),
    sku: requireString(rawProduct.sku, 'result.product.sku'),
    slug: requireString(rawProduct.slug, 'result.product.slug'),
    name: requireString(rawProduct.name, 'result.product.name'),
    categoryId: requireString(rawProduct.categoryId, 'result.product.categoryId'),
    status: rawProduct.status,
    isAvailable: rawProduct.isAvailable,
    isFeatured: rawProduct.isFeatured,
    saleType,
    pricePolicy: mapPricePolicy(rawProduct.pricePolicy, saleType, 'result.product.pricePolicy'),
    bulkConfig: null,
    unitConfig: null,
    imagePrimary: requireNullableString(rawProduct.imagePrimary, 'result.product.imagePrimary'),
    shortDescription: requireNullableString(rawProduct.shortDescription, 'result.product.shortDescription'),
    description: requireNullableString(rawProduct.description, 'result.product.description'),
    usageSuggestion: requireNullableString(rawProduct.usageSuggestion, 'result.product.usageSuggestion'),
    properties: requireStringArray(rawProduct.properties, 'result.product.properties'),
    cautions: requireNullableStringArray(rawProduct.cautions, 'result.product.cautions'),
    ingredients: requireNullableStringArray(rawProduct.ingredients, 'result.product.ingredients'),
    glutenStatement: requireNullableString(rawProduct.glutenStatement, 'result.product.glutenStatement'),
    sortOrder: rawProduct.sortOrder,
    version: requireInteger(rawProduct.version, 'result.product.version', 1),
  }
  const productId = requireId(rawInventory.productId, 'result.inventory.productId')
  if (productId !== product.id) invalid('result.inventory.productId')
  if (!TRACKING_MODES.has(rawInventory.trackingMode)) invalid('result.inventory.trackingMode')
  const inventory = {
    productId,
    trackingMode: rawInventory.trackingMode,
    stockUnit: requireString(rawInventory.stockUnit, 'result.inventory.stockUnit'),
    version: requireInteger(rawInventory.version, 'result.inventory.version', 1),
  }
  if (inventory.stockUnit !== (saleType === 'bulk' ? 'gram' : 'unit')) invalid('result.inventory.stockUnit')
  if (inventory.trackingMode === 'tracked') {
    inventory.availableQuantity = requireInteger(rawInventory.availableQuantity, 'result.inventory.availableQuantity', 0)
  } else if (rawInventory.availableQuantity !== null) {
    invalid('result.inventory.availableQuantity')
  }
  return { product, inventory }
}

export function mapUpdatedAdminInventory(value) {
  const inventory = requireObject(value, 'inventory')
  const trackingMode = inventory.trackingMode
  if (!TRACKING_MODES.has(trackingMode)) invalid('inventory.trackingMode')
  const stockUnit = requireString(inventory.stockUnit, 'inventory.stockUnit')
  if (stockUnit !== 'gram' && stockUnit !== 'unit') invalid('inventory.stockUnit')
  const mapped = {
    productId: requireId(inventory.productId, 'inventory.productId'),
    trackingMode,
    stockUnit,
    version: requireInteger(inventory.version, 'inventory.version', 1),
  }
  if (trackingMode === 'tracked') {
    mapped.availableQuantity = requireInteger(
      inventory.availableQuantity,
      'inventory.availableQuantity',
      0,
    )
    if (mapped.availableQuantity > POSTGRES_INTEGER_MAX) invalid('inventory.availableQuantity')
  } else if (inventory.availableQuantity !== null) {
    invalid('inventory.availableQuantity')
  }
  return mapped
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
