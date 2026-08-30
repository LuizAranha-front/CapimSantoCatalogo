import {
  AdminCatalogMappingError,
  mapAdminCategories,
  mapAdminProducts,
  mapCreatedAdminCategory,
} from '../domain/adminCatalogMapper.js'

export class AdminCatalogRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'AdminCatalogRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function normalizeError(error) {
  if (error instanceof AdminCatalogRepositoryError) return error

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
      'CATEGORY_ALREADY_EXISTS',
      'Já existe uma categoria com esse nome.',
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
