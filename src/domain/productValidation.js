export const PRODUCT_STATUSES = Object.freeze([
  'active',
  'draft',
  'inactive',
  'archived',
])

export const PRODUCT_SALE_TYPES = Object.freeze(['bulk', 'unit'])

const OPTIONAL_TEXT_FIELDS = [
  'shortDescription',
  'description',
  'usageSuggestion',
  'imagePrimary',
]

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function isValidProductId(value) {
  return isNonEmptyString(value) || Number.isSafeInteger(value)
}

function normalizedText(value) {
  return value.trim().toLocaleLowerCase('pt-BR')
}

function addProblem(collection, code, path, message) {
  collection.push({ code, path, message })
}

function validateCategories(categories, errors) {
  const validCategoryIds = new Set()

  if (!Array.isArray(categories)) {
    addProblem(
      errors,
      'INVALID_CATEGORIES',
      'categories',
      'categories deve ser um array.',
    )
    return validCategoryIds
  }

  const seenIds = new Set()
  const seenNames = new Set()

  categories.forEach((category, index) => {
    const path = `categories[${index}]`

    if (!isObject(category)) {
      addProblem(
        errors,
        'INVALID_CATEGORY',
        path,
        'Cada categoria deve ser um objeto não nulo.',
      )
      return
    }

    if (!isNonEmptyString(category.id)) {
      addProblem(
        errors,
        'INVALID_CATEGORY_ID',
        `${path}.id`,
        'O id da categoria deve ser uma string não vazia.',
      )
    } else {
      if (seenIds.has(category.id)) {
        addProblem(
          errors,
          'DUPLICATE_CATEGORY_ID',
          `${path}.id`,
          `ID de categoria duplicado: ${category.id}`,
        )
      } else {
        seenIds.add(category.id)
        validCategoryIds.add(category.id)
      }
    }

    if (!isNonEmptyString(category.name)) {
      addProblem(
        errors,
        'INVALID_CATEGORY_NAME',
        `${path}.name`,
        'O nome da categoria deve ser uma string não vazia.',
      )
    } else {
      const normalizedName = normalizedText(category.name)

      if (seenNames.has(normalizedName)) {
        addProblem(
          errors,
          'DUPLICATE_CATEGORY_NAME',
          `${path}.name`,
          `Nome de categoria duplicado: ${category.name}`,
        )
      } else {
        seenNames.add(normalizedName)
      }
    }
  })

  return validCategoryIds
}

function validatePricePolicy(product, path, errors) {
  if (!isObject(product.pricePolicy)) {
    addProblem(
      errors,
      'INVALID_PRICE_POLICY',
      `${path}.pricePolicy`,
      'pricePolicy deve ser um objeto não nulo.',
    )
    return
  }

  const expectedMode = product.saleType === 'bulk' ? 'per_kg' : 'per_unit'

  if (product.pricePolicy.mode !== expectedMode) {
    addProblem(
      errors,
      'INVALID_PRICE_MODE',
      `${path}.pricePolicy.mode`,
      `Produtos ${product.saleType} devem usar pricePolicy.mode ${expectedMode}.`,
    )
  }

  if (
    !Number.isSafeInteger(product.pricePolicy.priceCents) ||
    product.pricePolicy.priceCents < 0
  ) {
    addProblem(
      errors,
      'INVALID_PRICE_CENTS',
      `${path}.pricePolicy.priceCents`,
      'priceCents deve ser um número inteiro seguro maior ou igual a zero.',
    )
  }

  if (!isNonEmptyString(product.pricePolicy.currency)) {
    addProblem(
      errors,
      'INVALID_CURRENCY',
      `${path}.pricePolicy.currency`,
      'currency deve ser uma string não vazia.',
    )
  }
}

function validateStringArray(value, field, path, errors, optional = false) {
  if (optional && value == null) {
    return
  }

  if (!Array.isArray(value)) {
    addProblem(
      errors,
      `INVALID_${field.toUpperCase()}`,
      `${path}.${field}`,
      `${field} deve ser um array de strings.`,
    )
    return
  }

  value.forEach((entry, index) => {
    const isInvalidEntry =
      field === 'ingredients'
        ? !isNonEmptyString(entry)
        : typeof entry !== 'string'

    if (isInvalidEntry) {
      const itemCode =
        field === 'properties'
          ? 'INVALID_PROPERTY'
          : field === 'ingredients'
            ? 'INVALID_INGREDIENT'
            : 'INVALID_CAUTION'

      addProblem(
        errors,
        itemCode,
        `${path}.${field}[${index}]`,
        field === 'ingredients'
          ? `Cada item de ${field} deve ser uma string não vazia.`
          : `Cada item de ${field} deve ser uma string.`,
      )
    }
  })
}

function validateGlutenStatement(value, path, errors) {
  if (value == null) {
    return
  }

  if (!isNonEmptyString(value)) {
    addProblem(
      errors,
      'INVALID_GLUTEN_STATEMENT',
      `${path}.glutenStatement`,
      'glutenStatement deve ser uma string não vazia quando informado.',
    )
  }
}

function validateOptionalTextFields(product, path, errors, warnings) {
  OPTIONAL_TEXT_FIELDS.forEach((field) => {
    const value = product[field]

    if (value != null && typeof value !== 'string') {
      addProblem(
        errors,
        'INVALID_OPTIONAL_TEXT',
        `${path}.${field}`,
        `${field} deve ser uma string quando informado.`,
      )
      return
    }

    if (typeof value === 'string' && value.trim()) {
      return
    }

    const warningByField = {
      imagePrimary: [
        'MISSING_IMAGE_PRIMARY',
        'O produto não possui imagem principal.',
      ],
      shortDescription: [
        'MISSING_SHORT_DESCRIPTION',
        'O produto não possui resumo.',
      ],
      description: [
        'MISSING_DESCRIPTION',
        'O produto não possui descrição.',
      ],
    }

    const warning = warningByField[field]

    if (warning) {
      addProblem(warnings, warning[0], `${path}.${field}`, warning[1])
    }
  })
}

function validateProducts(products, validCategoryIds, errors, warnings) {
  if (!Array.isArray(products)) {
    addProblem(
      errors,
      'INVALID_PRODUCTS',
      'products',
      'products deve ser um array.',
    )
    return
  }

  const seenIds = new Set()
  const seenSkus = new Set()
  const seenSlugs = new Set()

  products.forEach((product, index) => {
    const path = `products[${index}]`

    if (!isObject(product)) {
      addProblem(
        errors,
        'INVALID_PRODUCT',
        path,
        'Cada produto deve ser um objeto não nulo.',
      )
      return
    }

    if (!isValidProductId(product.id)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_ID',
        `${path}.id`,
        'O id deve ser uma string não vazia ou um número inteiro seguro.',
      )
    } else if (seenIds.has(product.id)) {
      addProblem(
        errors,
        'DUPLICATE_PRODUCT_ID',
        `${path}.id`,
        `ID de produto duplicado: ${product.id}`,
      )
    } else {
      seenIds.add(product.id)
    }

    if (!isNonEmptyString(product.sku)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_SKU',
        `${path}.sku`,
        'sku deve ser uma string não vazia.',
      )
    } else {
      const normalizedSku = normalizedText(product.sku)

      if (seenSkus.has(normalizedSku)) {
        addProblem(
          errors,
          'DUPLICATE_PRODUCT_SKU',
          `${path}.sku`,
          `SKU de produto duplicado: ${product.sku}`,
        )
      } else {
        seenSkus.add(normalizedSku)
      }
    }

    if (!isNonEmptyString(product.slug)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_SLUG',
        `${path}.slug`,
        'slug deve ser uma string não vazia.',
      )
    } else {
      const normalizedSlug = normalizedText(product.slug)

      if (seenSlugs.has(normalizedSlug)) {
        addProblem(
          errors,
          'DUPLICATE_PRODUCT_SLUG',
          `${path}.slug`,
          `Slug de produto duplicado: ${product.slug}`,
        )
      } else {
        seenSlugs.add(normalizedSlug)
      }
    }

    if (!isNonEmptyString(product.name)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_NAME',
        `${path}.name`,
        'name deve ser uma string não vazia.',
      )
    }

    if (!isNonEmptyString(product.categoryId)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_CATEGORY_ID',
        `${path}.categoryId`,
        'categoryId deve ser uma string não vazia.',
      )
    } else if (!validCategoryIds.has(product.categoryId)) {
      addProblem(
        errors,
        'UNKNOWN_PRODUCT_CATEGORY',
        `${path}.categoryId`,
        `Categoria não encontrada: ${product.categoryId}`,
      )
    }

    if (!PRODUCT_STATUSES.includes(product.status)) {
      addProblem(
        errors,
        'INVALID_PRODUCT_STATUS',
        `${path}.status`,
        `Status de produto inválido: ${String(product.status)}`,
      )
    }

    const hasValidSaleType = PRODUCT_SALE_TYPES.includes(product.saleType)

    if (!hasValidSaleType) {
      addProblem(
        errors,
        'INVALID_PRODUCT_SALE_TYPE',
        `${path}.saleType`,
        `Tipo de venda inválido: ${String(product.saleType)}`,
      )
    } else {
      validatePricePolicy(product, path, errors)

      if (product.bulkConfig != null) {
        addProblem(
          errors,
          'INVALID_BULK_CONFIG',
          `${path}.bulkConfig`,
          'bulkConfig deve permanecer null ou ausente nesta fase.',
        )
      }

      if (product.unitConfig != null) {
        addProblem(
          errors,
          'INVALID_UNIT_CONFIG',
          `${path}.unitConfig`,
          'unitConfig deve permanecer null ou ausente nesta fase.',
        )
      }

      if (product.saleType === 'unit') {
        addProblem(
          warnings,
          'UNIT_SALE_NOT_SUPPORTED',
          `${path}.saleType`,
          'O tipo unit é válido, mas o fluxo de compra ainda não possui suporte completo.',
        )
      }
    }

    if (typeof product.isAvailable !== 'boolean') {
      addProblem(
        errors,
        'INVALID_IS_AVAILABLE',
        `${path}.isAvailable`,
        'isAvailable deve ser boolean.',
      )
    }

    if (typeof product.isFeatured !== 'boolean') {
      addProblem(
        errors,
        'INVALID_IS_FEATURED',
        `${path}.isFeatured`,
        'isFeatured deve ser boolean.',
      )
    }

    if (product.sortOrder != null && !Number.isFinite(product.sortOrder)) {
      addProblem(
        errors,
        'INVALID_SORT_ORDER',
        `${path}.sortOrder`,
        'sortOrder deve ser um número finito quando informado.',
      )
    }

    validateStringArray(product.properties, 'properties', path, errors)
    validateStringArray(product.cautions, 'cautions', path, errors, true)
    validateStringArray(product.ingredients, 'ingredients', path, errors, true)
    validateGlutenStatement(product.glutenStatement, path, errors)
    validateOptionalTextFields(product, path, errors, warnings)
  })
}

export function validateCatalogData({ products, categories } = {}) {
  const errors = []
  const warnings = []
  const validCategoryIds = validateCategories(categories, errors)

  validateProducts(products, validCategoryIds, errors, warnings)

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
  }
}
