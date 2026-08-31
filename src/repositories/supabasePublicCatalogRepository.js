import {
  PublicCatalogMappingError,
  mapPublicCategoryDtos,
  mapPublicProductDtos,
} from '../domain/publicCatalogMapper.js'

export class PublicCatalogRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'PublicCatalogRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function normalizeError(error) {
  if (error instanceof PublicCatalogRepositoryError) return error
  if (error instanceof PublicCatalogMappingError) {
    return new PublicCatalogRepositoryError(
      'MALFORMED_PUBLIC_CATALOG_RESPONSE',
      'O catálogo público retornou dados incompatíveis.',
      { path: error.path },
    )
  }

  const isTransport =
    error instanceof TypeError ||
    error?.status === 0 ||
    ['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003'].includes(error?.code)

  return new PublicCatalogRepositoryError(
    isTransport ? 'PUBLIC_CATALOG_TRANSPORT_ERROR' : 'PUBLIC_CATALOG_BACKEND_ERROR',
    isTransport
      ? 'Não foi possível acessar o catálogo público.'
      : 'Não foi possível carregar o catálogo público.',
    {
      code: typeof error?.code === 'string' ? error.code : null,
      status: Number.isInteger(error?.status) ? error.status : null,
    },
  )
}

export class SupabasePublicCatalogRepository {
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
    return this.#list('list_public_categories', mapPublicCategoryDtos)
  }

  listProducts() {
    return this.#list('list_public_products', mapPublicProductDtos)
  }
}

export async function createSupabasePublicCatalogRepository(options = {}) {
  const { getClient, clientOptions } = options
  const getClientImpl = getClient ??
    (await import('../infra/supabaseClient.js')).getSupabaseClient

  return new SupabasePublicCatalogRepository(getClientImpl(clientOptions))
}
