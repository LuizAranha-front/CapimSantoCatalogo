import {
  AdminCatalogMappingError,
  mapAdminCategories,
  mapAdminProducts,
  mapCreatedAdminCategory,
  mapCreatedAdminProduct,
  mapUpdatedAdminInventory,
  mapUpdatedAdminProduct,
} from '../domain/adminCatalogMapper.js'
import { validateInventoryUpdateInput } from '../domain/adminInventoryInput.js'

const ACTIONS = new Set(['publish', 'deactivate', 'reactivate', 'archive'])
const UPDATE_FIELDS = new Set(['slug','name','categoryId','isAvailable','isFeatured','saleType','priceCents','imagePrimary','shortDescription','description','usageSuggestion','properties','cautions','ingredients','glutenStatement','sortOrder'])

export class HttpAdminCatalogRepositoryError extends Error {
  constructor(code, status = null) {
    super('NÃ£o foi possÃƒÂ­vel concluir a operaÃƒÂ§ÃƒÂ£o no catÃƒÂ¡logo administrativo.')
    this.name = 'AdminCatalogRepositoryError'
    this.code = code
    this.technical = { status }
  }
}

function defaultFetch(...args) { return globalThis.fetch(...args) }
function csrfCookie() {
  if (typeof document === 'undefined') return null
  return document.cookie.split('; ').find((part) => part.startsWith('capim_admin_csrf='))?.slice(17) ?? null
}
function productPayload(input) {
  if (!input || !Number.isSafeInteger(input.pricePolicy?.priceCents)) throw new HttpAdminCatalogRepositoryError('INVALID_PRODUCT_INPUT')
  const result = {
    slug:input.slug,name:input.name,categoryId:input.categoryId,isAvailable:input.isAvailable,
    isFeatured:input.isFeatured,saleType:input.saleType,priceCents:input.pricePolicy.priceCents,
    imagePrimary:input.imagePrimary,shortDescription:input.shortDescription,
    description:input.description,usageSuggestion:input.usageSuggestion,properties:input.properties,
    cautions:input.cautions,ingredients:input.ingredients,glutenStatement:input.glutenStatement,
  }
  if (input.sortOrder !== undefined) result.sortOrder=input.sortOrder
  return result
}

export class HttpAdminCatalogRepository {
  constructor({ apiBaseUrl, fetchImpl = defaultFetch, readCsrfToken = csrfCookie }) {
    this.baseUrl = `${apiBaseUrl}/api/admin`
    this.fetchImpl = fetchImpl
    this.readCsrfToken = readCsrfToken
    this.snapshotPromise = null
  }
  async request(path, { method = 'GET', body } = {}) {
    const headers = { Accept: 'application/json' }
    if (body !== undefined) headers['Content-Type'] = 'application/json'
    if (method !== 'GET') {
      const csrf = this.readCsrfToken()
      if (csrf) headers['X-CSRF-Token'] = csrf
    }
    let response
    try { response = await this.fetchImpl(`${this.baseUrl}${path}`, { method, credentials: 'include', headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }) }
    catch { throw new HttpAdminCatalogRepositoryError('ADMIN_CATALOG_TRANSPORT_ERROR', 0) }
    let payload
    try { payload = await response.json() } catch { throw new HttpAdminCatalogRepositoryError('MALFORMED_RESPONSE', response.status) }
    if (!response.ok) throw new HttpAdminCatalogRepositoryError(payload?.error?.code ?? 'ADMIN_CATALOG_BACKEND_ERROR', response.status)
    return payload
  }
  snapshot() {
    if (!this.snapshotPromise) this.snapshotPromise = this.request('/catalog').finally(() => { this.snapshotPromise = null })
    return this.snapshotPromise
  }
  async listCategories() { try { return mapAdminCategories((await this.snapshot()).categories) } catch (error) { throw error instanceof AdminCatalogMappingError ? new HttpAdminCatalogRepositoryError('MALFORMED_RESPONSE') : error } }
  async listProducts() { try { return mapAdminProducts((await this.snapshot()).products) } catch (error) { throw error instanceof AdminCatalogMappingError ? new HttpAdminCatalogRepositoryError('MALFORMED_RESPONSE') : error } }
  async createCategory(name) { return mapCreatedAdminCategory(await this.request('/categories', { method: 'POST', body: { name } })) }
  async createProduct(input) { return mapCreatedAdminProduct(await this.request('/products', { method: 'POST', body: productPayload(input) })) }
  async updateProduct(id, expectedVersion, patch) {
    if (!Number.isSafeInteger(expectedVersion) || !patch || !Object.keys(patch).length || Object.keys(patch).some((key) => !UPDATE_FIELDS.has(key))) throw new HttpAdminCatalogRepositoryError('INVALID_PRODUCT_INPUT')
    return mapUpdatedAdminProduct(await this.request(`/products/${id}`, { method: 'PATCH', body: { expectedVersion, patch } }))
  }
  async changeProductLifecycle(id, expectedVersion, action) {
    if (!ACTIONS.has(action)) throw new HttpAdminCatalogRepositoryError('INVALID_LIFECYCLE_ACTION')
    return mapUpdatedAdminProduct(await this.request(`/products/${id}/lifecycle`, { method: 'POST', body: { expectedVersion, action } }))
  }
  async updateInventory(id, expectedVersion, trackingMode, availableQuantity) {
    const input = validateInventoryUpdateInput(trackingMode, availableQuantity)
    return mapUpdatedAdminInventory(await this.request(`/products/${id}/inventory`, { method: 'PATCH', body: { expectedVersion, trackingMode: input.trackingMode, availableQuantity: input.availableQuantity } }))
  }
}

export function createHttpAdminCatalogRepository(options) { return new HttpAdminCatalogRepository(options) }
