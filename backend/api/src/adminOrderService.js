import { ApiError } from './errors.js'

const DOMAIN = new Map([
  ['ORDER_NOT_FOUND', [404, 'ORDER_NOT_FOUND']], ['ORDER_STALE', [409, 'ORDER_STALE']],
  ['INVALID_ORDER_TRANSITION', [409, 'INVALID_ORDER_TRANSITION']], ['INVALID_ORDER_FILTER', [400, 'INVALID_ORDER_INPUT']],
  ['INSUFFICIENT_STOCK', [409, 'INSUFFICIENT_STOCK']], ['INVALID_INVENTORY', [409, 'INVALID_INVENTORY']],
  ['PRODUCT_UNAVAILABLE', [409, 'PRODUCT_UNAVAILABLE']], ['PRODUCT_NOT_PUBLIC', [409, 'PRODUCT_NOT_PUBLIC']],
  ['PRODUCT_NOT_FOUND', [409, 'PRODUCT_NOT_FOUND']], ['SALE_TYPE_MISMATCH', [409, 'SALE_TYPE_MISMATCH']],
  ['INVENTORY_OVERFLOW', [409, 'INVENTORY_OVERFLOW']],
])

function failure(error) {
  const known = DOMAIN.get(error?.message)
  if (known) return new ApiError(known[1], 'business', known[0], 'A operação administrativa do pedido foi rejeitada.')
  return new ApiError('ADMIN_ORDER_BACKEND_ERROR', 'unexpected', 500, 'Não foi possível processar o pedido administrativo.')
}

async function query(database, sql, values) {
  try { return (await database.query(sql, values)).rows?.[0]?.result }
  catch (error) { throw failure(error) }
}

export function createAdminOrderService(database) {
  return {
    list(actorId, input) { return query(database, 'select api.local6_admin_orders_list($1::uuid,$2::text,$3::integer,$4::integer,$5::text,$6::date,$7::date) as result', [actorId,input.status,input.limit,input.offset,input.view,input.dateFrom,input.dateTo]) },
    detail(actorId, id) { return query(database, 'select api.local6_admin_order_detail($1::uuid,$2::bigint) as result', [actorId,id]) },
    transition(actorId, id, expectedVersion, action) { return query(database, 'select api.local6_admin_order_transition($1::uuid,$2::bigint,$3::bigint,$4::text) as result', [actorId,id,expectedVersion,action]) },
  }
}
