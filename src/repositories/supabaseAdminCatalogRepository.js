import {
  AdminCatalogMappingError,
  mapAdminCategories,
  mapAdminProducts,
  mapCreatedAdminCategory,
  mapCreatedAdminProduct,
  mapUpdatedAdminInventory,
  mapUpdatedAdminProduct,
} from '../domain/adminCatalogMapper.js'
import {
  AdminInventoryInputError,
  validateInventoryUpdateInput,
} from '../domain/adminInventoryInput.js'

const POSTGRES_INTEGER_MAX = 2147483647
const LIFECYCLE_ACTIONS = new Set(['publish', 'deactivate', 'reactivate', 'archive'])
const UPDATE_FIELDS = new Set([
  'slug', 'name', 'categoryId', 'isAvailable', 'isFeatured', 'saleType',
  'priceCents', 'imagePrimary', 'shortDescription', 'description',
  'usageSuggestion', 'properties', 'cautions', 'ingredients',
  'glutenStatement', 'sortOrder',
])

function createProductPayload(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new AdminCatalogRepositoryError('INVALID_PRODUCT_INPUT', 'Revise os dados do produto.')
  }
  if (!Number.isSafeInteger(input.pricePolicy?.priceCents) ||
      input.pricePolicy.priceCents < 0 ||
      input.pricePolicy.priceCents > POSTGRES_INTEGER_MAX) {
    throw new AdminCatalogRepositoryError('INVALID_PRICE_CENTS', 'Informe um preço válido.')
  }
  const payload = {
    slug: input.slug,
    name: input.name,
    categoryId: input.categoryId,
    isAvailable: input.isAvailable,
    isFeatured: input.isFeatured,
    saleType: input.saleType,
    priceCents: input.pricePolicy.priceCents,
    imagePrimary: input.imagePrimary,
    shortDescription: input.shortDescription,
    description: input.description,
    usageSuggestion: input.usageSuggestion,
    properties: input.properties,
    cautions: input.cautions,
    ingredients: input.ingredients,
    glutenStatement: input.glutenStatement,
  }
  if (input.sortOrder !== undefined) payload.sortOrder = input.sortOrder
  return payload
}

function createProductPatch(changes) {
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) {
    throw new AdminCatalogRepositoryError('INVALID_PRODUCT_INPUT', 'Revise os dados do produto.')
  }
  const entries = Object.entries(changes)
  if (entries.length === 0) {
    throw new AdminCatalogRepositoryError('EMPTY_PATCH', 'Nenhuma alteração foi informada.')
  }
  if (entries.some(([field]) => !UPDATE_FIELDS.has(field))) {
    throw new AdminCatalogRepositoryError('INVALID_PRODUCT_INPUT', 'Revise os dados do produto.')
  }
  if ('priceCents' in changes && (!Number.isSafeInteger(changes.priceCents) ||
      changes.priceCents < 0 || changes.priceCents > POSTGRES_INTEGER_MAX)) {
    throw new AdminCatalogRepositoryError('INVALID_PRICE_CENTS', 'Informe um preço válido.')
  }
  return Object.fromEntries(entries)
}

export class AdminCatalogRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'AdminCatalogRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function normalizeError(error, operation) {
  if (error instanceof AdminCatalogRepositoryError) return error

  if (error instanceof AdminInventoryInputError) {
    return new AdminCatalogRepositoryError(error.code, error.message)
  }

  if (error instanceof AdminCatalogMappingError) {
    return new AdminCatalogRepositoryError(
      'MALFORMED_RESPONSE',
      'O catálogo administrativo retornou dados inválidos.',
      { path: error.path },
    )
  }

  const backendCode = typeof error?.code === 'string' ? error.code : null
  const status = Number.isInteger(error?.status) ? error.status : null
  const isUnauthorized =
    backendCode === '42501' ||
    backendCode === 'ACTIVE_ADMIN_REQUIRED' ||
    error?.message === 'ACTIVE_ADMIN_REQUIRED'
  const isTransport =
    error instanceof TypeError ||
    status === 0 ||
    backendCode === 'PGRST000' ||
    backendCode === 'PGRST001' ||
    backendCode === 'PGRST002' ||
    backendCode === 'PGRST003'

  if (isUnauthorized) {
    return new AdminCatalogRepositoryError(
      'ACTIVE_ADMIN_REQUIRED',
      'Administrador ativo obrigatório.',
      { code: backendCode, status },
    )
  }


  if (backendCode === '22023' && error?.message === 'INVALID_CATEGORY_NAME') {
    return new AdminCatalogRepositoryError(
      'INVALID_CATEGORY_NAME',
      'Informe um nome de categoria válido.',
      { code: backendCode, status },
    )
  }

  if (backendCode === '22023' && error?.message === 'INVALID_CATEGORY_ID') {
    return new AdminCatalogRepositoryError(
      'INVALID_CATEGORY_ID',
      'O nome informado não pode gerar um identificador válido.',
      { code: backendCode, status },
    )
  }

  if (backendCode === '23505') {
    return new AdminCatalogRepositoryError(
      operation === 'product' ? 'PRODUCT_ALREADY_EXISTS' : 'CATEGORY_ALREADY_EXISTS',
      operation === 'product'
        ? 'Já existe um produto com esse slug ou identificador.'
        : 'Já existe uma categoria com esse nome.',
      { code: backendCode, status },
    )
  }

  const productErrorCodes = {
    PAYLOAD_MUST_BE_OBJECT: 'INVALID_PRODUCT_INPUT',
    UNKNOWN_FIELDS: 'INVALID_PRODUCT_INPUT',
    MISSING_REQUIRED_FIELDS: 'INVALID_PRODUCT_INPUT',
    INVALID_FIELD_TYPE: 'INVALID_PRODUCT_INPUT',
    INVALID_SALE_TYPE: 'INVALID_SALE_TYPE',
    ONLY_BRL_SUPPORTED: 'ONLY_BRL_SUPPORTED',
    EMPTY_PATCH: 'EMPTY_PATCH',
    STALE_PRODUCT_VERSION: 'STALE_PRODUCT_VERSION',
    SLUG_IMMUTABLE_AFTER_DRAFT: 'SLUG_IMMUTABLE_AFTER_DRAFT',
    INVALID_LIFECYCLE_TRANSITION: 'INVALID_LIFECYCLE_TRANSITION',
    PUBLICATION_PRICE_REQUIRED: 'PUBLICATION_PRICE_REQUIRED',
  }
  if ((backendCode === '22023' || backendCode === '40001') && productErrorCodes[error?.message]) {
    return new AdminCatalogRepositoryError(
      productErrorCodes[error.message],
      'Revise os dados informados para o produto.',
      { code: backendCode, status },
    )
  }
  if (backendCode === '40001' && error?.message === 'STALE_INVENTORY_VERSION') {
    return new AdminCatalogRepositoryError(
      'STALE_INVENTORY_VERSION',
      'O estoque foi alterado desde a última leitura.',
      { code: backendCode, status },
    )
  }
  if (backendCode === '23503' && error?.message === 'PRODUCT_NOT_FOUND') {
    return new AdminCatalogRepositoryError(
      'PRODUCT_NOT_FOUND',
      'O produto informado não foi encontrado.',
      { code: backendCode, status },
    )
  }
  if (backendCode === '23503') {
    return new AdminCatalogRepositoryError('CATEGORY_NOT_FOUND', 'Selecione uma categoria válida.', { code: backendCode, status })
  }
  if (backendCode === '23514') {
    return new AdminCatalogRepositoryError(
      operation === 'inventory' ? 'INVALID_INVENTORY_DATA' : 'INVALID_PRODUCT_DATA',
      operation === 'inventory'
        ? 'Revise o modo de controle e a quantidade do estoque.'
        : 'Revise os dados informados para o produto.',
      { code: backendCode, status },
    )
  }

  return new AdminCatalogRepositoryError(
    isTransport ? 'ADMIN_CATALOG_TRANSPORT_ERROR' : 'ADMIN_CATALOG_BACKEND_ERROR',
    isTransport
      ? 'Não foi possível acessar o catálogo administrativo.'
      : 'Não foi possível carregar o catálogo administrativo.',
    { code: backendCode, status },
  )
}

export class SupabaseAdminCatalogRepository {
  constructor(client) {
    if (!client || typeof client.schema !== 'function') {
      throw new TypeError('Um client Supabase válido é obrigatório.')
    }
    this.client = client
  }

  async #list(rpcName, mapper) {
    try {
      const result = await this.client.schema('api').rpc(rpcName)
      if (result?.error) throw result.error
      return mapper(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }

  listCategories() {
    return this.#list('admin_list_categories', mapAdminCategories)
  }

  listProducts() {
    return this.#list('admin_list_products', mapAdminProducts)
  }


  async createCategory(name) {
    try {
      const result = await this.client
        .schema('api')
        .rpc('admin_create_category', { name })
      if (result?.error) throw result.error
      return mapCreatedAdminCategory(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }

  async createProduct(productInput) {
    try {
      const payload = createProductPayload(productInput)
      const result = await this.client.schema('api').rpc('admin_create_product', { payload })
      if (result?.error) throw result.error
      return mapCreatedAdminProduct(result?.data)
    } catch (error) {
      throw normalizeError(error, 'product')
    }
  }

  async updateProduct(productId, expectedVersion, changes) {
    try {
      if ((!Number.isSafeInteger(productId) && typeof productId !== 'string') ||
          !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new AdminCatalogRepositoryError('INVALID_PRODUCT_INPUT', 'Revise os dados do produto.')
      }
      const patch = createProductPatch(changes)
      const result = await this.client.schema('api').rpc('admin_update_product', {
        product_id: productId,
        expected_version: expectedVersion,
        patch,
      })
      if (result?.error) throw result.error
      return mapUpdatedAdminProduct(result?.data)
    } catch (error) {
      throw normalizeError(error, 'product')
    }
  }

  async changeProductLifecycle(productId, expectedVersion, action) {
    try {
      if ((!Number.isSafeInteger(productId) && typeof productId !== 'string') ||
          !Number.isSafeInteger(expectedVersion) || expectedVersion < 1 ||
          !LIFECYCLE_ACTIONS.has(action)) {
        throw new AdminCatalogRepositoryError('INVALID_LIFECYCLE_ACTION', 'Ação de produto inválida.')
      }
      const result = await this.client.schema('api').rpc('admin_change_product_lifecycle', {
        product_id: productId,
        expected_version: expectedVersion,
        action,
      })
      if (result?.error) throw result.error
      return mapUpdatedAdminProduct(result?.data)
    } catch (error) {
      throw normalizeError(error, 'product')
    }
  }

  async updateInventory(productId, expectedVersion, trackingMode, availableQuantity) {
    try {
      if ((!Number.isSafeInteger(productId) && typeof productId !== 'string') ||
          !Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
        throw new AdminCatalogRepositoryError(
          'INVALID_INVENTORY_INPUT',
          'Revise os dados do estoque.',
        )
      }
      const input = validateInventoryUpdateInput(trackingMode, availableQuantity)
      const result = await this.client.schema('api').rpc('admin_update_inventory', {
        product_id: productId,
        expected_version: expectedVersion,
        tracking_mode: input.trackingMode,
        available_quantity: input.availableQuantity,
      })
      if (result?.error) throw result.error
      const inventory = mapUpdatedAdminInventory(result?.data)
      if (String(inventory.productId) !== String(productId)) {
        throw new AdminCatalogMappingError('inventory.productId')
      }
      return inventory
    } catch (error) {
      throw normalizeError(error, 'inventory')
    }
  }
}

/**
 * Factory lazy para a futura composição. Não é conectada ao App nesta fase.
 */
export async function createSupabaseAdminCatalogRepository(options = {}) {
  const {
    getClient,
    clientOptions,
  } = options
  const getClientImpl = getClient ??
    (await import('../infra/supabaseClient.js')).getSupabaseClient

  return new SupabaseAdminCatalogRepository(getClientImpl(clientOptions))
}
