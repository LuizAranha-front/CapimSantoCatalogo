import {
  PublicCatalogMappingError,
  mapPublicCategoryDtos,
  mapPublicProductDtos,
} from '../domain/publicCatalogMapper.js'

export class HttpPublicCatalogRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'HttpPublicCatalogRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function malformed(error) {
  const path = error instanceof PublicCatalogMappingError ? error.path : 'root'
  return new HttpPublicCatalogRepositoryError(
    'MALFORMED_PUBLIC_CATALOG_RESPONSE',
    'O catálogo público retornou dados incompatíveis.',
    { path },
  )
}

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

export class HttpPublicCatalogRepository {
  constructor({ apiBaseUrl, fetchImpl = defaultFetch }) {
    if (typeof apiBaseUrl !== 'string' || typeof fetchImpl !== 'function') {
      throw new TypeError('Configuração HTTP pública válida é obrigatória.')
    }
    this.url = `${apiBaseUrl}/api/catalog`
    this.fetchImpl = fetchImpl
  }

  async loadSnapshot() {
    let response
    try {
      response = await this.fetchImpl(this.url, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      })
    } catch {
      throw new HttpPublicCatalogRepositoryError(
        'PUBLIC_CATALOG_TRANSPORT_ERROR',
        'Não foi possível acessar o catálogo público.',
      )
    }

    let body
    try { body = await response.json() } catch { throw malformed() }

    if (!response.ok) {
      throw new HttpPublicCatalogRepositoryError(
        typeof body?.error?.code === 'string' ? body.error.code : 'PUBLIC_CATALOG_BACKEND_ERROR',
        'Não foi possível carregar o catálogo público.',
        { status: response.status },
      )
    }

    try {
      return {
        categories: mapPublicCategoryDtos(body?.categories),
        ...mapPublicProductDtos(body?.products),
      }
    } catch (error) {
      throw malformed(error)
    }
  }

  async listCategories() {
    return (await this.loadSnapshot()).categories
  }

  async listProducts() {
    const { products, inventory } = await this.loadSnapshot()
    return { products, inventory }
  }
}

export function createHttpPublicCatalogRepository(options) {
  return new HttpPublicCatalogRepository(options)
}
