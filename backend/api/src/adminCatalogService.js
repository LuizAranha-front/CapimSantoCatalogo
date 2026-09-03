import { ApiError } from './errors.js'

const BUSINESS = new Map([
  ['INVALID_CATEGORY_NAME', [400, 'INVALID_CATEGORY_NAME']],
  ['INVALID_CATEGORY_ID', [400, 'INVALID_CATEGORY_ID']],
  ['PAYLOAD_MUST_BE_OBJECT', [400, 'INVALID_PRODUCT_INPUT']],
  ['UNKNOWN_FIELDS', [400, 'INVALID_PRODUCT_INPUT']],
  ['MISSING_REQUIRED_FIELDS', [400, 'INVALID_PRODUCT_INPUT']],
  ['INVALID_FIELD_TYPE', [400, 'INVALID_PRODUCT_INPUT']],
  ['INVALID_SALE_TYPE', [400, 'INVALID_SALE_TYPE']],
  ['ONLY_BRL_SUPPORTED', [400, 'ONLY_BRL_SUPPORTED']],
  ['EMPTY_PATCH', [400, 'EMPTY_PATCH']],
  ['SLUG_IMMUTABLE_AFTER_DRAFT', [400, 'SLUG_IMMUTABLE_AFTER_DRAFT']],
  ['INVALID_LIFECYCLE_TRANSITION', [400, 'INVALID_LIFECYCLE_TRANSITION']],
  ['PUBLICATION_PRICE_REQUIRED', [400, 'PUBLICATION_PRICE_REQUIRED']],
  ['STALE_PRODUCT_VERSION', [409, 'STALE_PRODUCT_VERSION']],
  ['STALE_INVENTORY_VERSION', [409, 'STALE_INVENTORY_VERSION']],
  ['PRODUCT_NOT_FOUND', [404, 'PRODUCT_NOT_FOUND']],
])

function normalizeDatabaseError(error, operation) {
  if (error?.code === '23505') return new ApiError(operation === 'category' ? 'CATEGORY_ALREADY_EXISTS' : 'PRODUCT_ALREADY_EXISTS', 'business', 409, 'Resource already exists.')
  if (error?.code === '23503') return new ApiError(operation === 'inventory' ? 'PRODUCT_NOT_FOUND' : 'CATEGORY_NOT_FOUND', 'business', 404, 'Referenced resource was not found.')
  if (error?.code === '23514') return new ApiError(operation === 'inventory' ? 'INVALID_INVENTORY_DATA' : 'INVALID_PRODUCT_DATA', 'business', 400, 'Invalid domain data.')
  const known = BUSINESS.get(error?.message)
  if (known) return new ApiError(known[1], 'business', known[0], 'The administrative catalog operation was rejected.')
  return new ApiError('ADMIN_CATALOG_BACKEND_ERROR', 'unexpected', 500, 'The administrative catalog operation failed.')
}

async function query(database, sql, values, operation) {
  try { return (await database.query(sql, values)).rows?.[0]?.result }
  catch (error) { throw normalizeDatabaseError(error, operation) }
}

export function createAdminCatalogService(database) {
  return {
    read(actorId) {
      return query(database, 'select api.local4_admin_catalog($1::uuid) as result', [actorId], 'read')
    },
    createCategory(actorId, name) {
      return query(database, 'select api.local4_admin_create_category($1::uuid,$2::text) as result', [actorId, name], 'category')
    },
    createProduct(actorId, payload) {
      return query(database, 'select api.local4_admin_create_product($1::uuid,$2::jsonb) as result', [actorId, payload], 'product')
    },
    updateProduct(actorId, id, expectedVersion, patch) {
      return query(database, 'select api.local4_admin_update_product($1::uuid,$2::integer,$3::bigint,$4::jsonb) as result', [actorId, id, expectedVersion, patch], 'product')
    },
    lifecycle(actorId, id, expectedVersion, action) {
      return query(database, 'select api.local4_admin_change_product_lifecycle($1::uuid,$2::integer,$3::bigint,$4::text) as result', [actorId, id, expectedVersion, action], 'product')
    },
    inventory(actorId, id, expectedVersion, trackingMode, availableQuantity) {
      return query(database, 'select api.local4_admin_update_inventory($1::uuid,$2::integer,$3::bigint,$4::text,$5::integer) as result', [actorId, id, expectedVersion, trackingMode, availableQuantity], 'inventory')
    },
  }
}
