function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function assert(condition, path) {
  if (!condition) throw new PublicCatalogMappingError(path)
}

function assertNullableString(value, path) {
  assert(value === null || typeof value === 'string', path)
}

function assertNullableStringArray(value, path, nullable = true) {
  assert((nullable && value === null) || Array.isArray(value), path)
  if (Array.isArray(value)) {
    value.forEach((entry, index) => assert(typeof entry === 'string', `${path}[${index}]`))
  }
}

export class PublicCatalogMappingError extends Error {
  constructor(path) {
    super(`Invalid public catalog DTO at ${path}.`)
    this.name = 'PublicCatalogMappingError'
    this.code = 'MALFORMED_PUBLIC_CATALOG_RESPONSE'
    this.path = path
  }
}

export function mapPublicCategoryDtos(dtos) {
  assert(Array.isArray(dtos), 'categories')

  return dtos.map((dto, index) => {
    const path = `categories[${index}]`
    assert(isObject(dto), path)
    assert(isNonEmptyString(dto.id), `${path}.id`)
    assert(isNonEmptyString(dto.name), `${path}.name`)
    return { id: dto.id, name: dto.name }
  })
}

export function mapPublicProductDto(dto, index = 0) {
  const path = `products[${index}]`
  assert(isObject(dto), path)
  assert(Number.isSafeInteger(dto.id) && dto.id > 0, `${path}.id`)
  assert(isNonEmptyString(dto.slug), `${path}.slug`)
  assert(isNonEmptyString(dto.name), `${path}.name`)
  assert(isObject(dto.category), `${path}.category`)
  assert(isNonEmptyString(dto.category.id), `${path}.category.id`)
  assert(typeof dto.isAvailable === 'boolean', `${path}.isAvailable`)
  assert(typeof dto.isFeatured === 'boolean', `${path}.isFeatured`)
  assert(dto.saleType === 'bulk' || dto.saleType === 'unit', `${path}.saleType`)
  assert(isObject(dto.pricePolicy), `${path}.pricePolicy`)
  const expectedPriceMode = dto.saleType === 'bulk' ? 'per_kg' : 'per_unit'
  assert(dto.pricePolicy.mode === expectedPriceMode, `${path}.pricePolicy.mode`)
  assert(
    Number.isSafeInteger(dto.pricePolicy.priceCents) && dto.pricePolicy.priceCents >= 0,
    `${path}.pricePolicy.priceCents`,
  )
  assert(isNonEmptyString(dto.pricePolicy.currency), `${path}.pricePolicy.currency`)
  assertNullableString(dto.imagePrimary, `${path}.imagePrimary`)
  assertNullableString(dto.shortDescription, `${path}.shortDescription`)
  assertNullableString(dto.description, `${path}.description`)
  assertNullableString(dto.usageSuggestion, `${path}.usageSuggestion`)
  assertNullableStringArray(dto.properties, `${path}.properties`, false)
  assertNullableStringArray(dto.cautions, `${path}.cautions`)
  assertNullableStringArray(dto.ingredients, `${path}.ingredients`)
  assertNullableString(dto.glutenStatement, `${path}.glutenStatement`)
  assert(dto.sortOrder === null || Number.isFinite(dto.sortOrder), `${path}.sortOrder`)
  assert(isObject(dto.inventory), `${path}.inventory`)
  assert(
    dto.inventory.trackingMode === 'tracked' || dto.inventory.trackingMode === 'untracked',
    `${path}.inventory.trackingMode`,
  )

  if (dto.inventory.trackingMode === 'tracked') {
    assert(
      Number.isSafeInteger(dto.inventory.availableQuantity) &&
        dto.inventory.availableQuantity >= 0,
      `${path}.inventory.availableQuantity`,
    )
  } else {
    assert(dto.inventory.availableQuantity === null, `${path}.inventory.availableQuantity`)
  }

  const product = {
    id: dto.id,
    slug: dto.slug,
    name: dto.name,
    categoryId: dto.category.id,
    status: 'active',
    isAvailable: dto.isAvailable,
    isFeatured: dto.isFeatured,
    saleType: dto.saleType,
    pricePolicy: {
      mode: dto.pricePolicy.mode,
      priceCents: dto.pricePolicy.priceCents,
      currency: dto.pricePolicy.currency,
    },
    imagePrimary: dto.imagePrimary,
    shortDescription: dto.shortDescription,
    description: dto.description,
    usageSuggestion: dto.usageSuggestion,
    properties: [...dto.properties],
    cautions: dto.cautions === null ? null : [...dto.cautions],
    ingredients: dto.ingredients === null ? null : [...dto.ingredients],
    glutenStatement: dto.glutenStatement,
    sortOrder: dto.sortOrder,
  }

  const inventory = {
    productId: dto.id,
    trackingMode: dto.inventory.trackingMode,
    stockUnit: dto.saleType === 'bulk' ? 'gram' : 'unit',
    availableQuantity: dto.inventory.availableQuantity,
  }

  return { product, inventory }
}

export function mapPublicProductDtos(dtos) {
  assert(Array.isArray(dtos), 'products')
  const records = dtos.map((dto, index) => mapPublicProductDto(dto, index))
  return {
    products: records.map(({ product }) => product),
    inventory: records.map(({ inventory }) => inventory),
  }
}
