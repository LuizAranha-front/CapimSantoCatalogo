const ORDER_STATUSES = new Set(['pending', 'confirmed', 'cancelled', 'completed'])
const FULFILLMENT_TYPES = new Set(['pickup', 'delivery'])
const SALE_TYPES = new Set(['bulk', 'unit'])
const TRACKING_MODES = new Set(['tracked', 'untracked'])

export class AdminOrderMappingError extends Error {
  constructor(path) {
    super('A resposta administrativa de pedidos é inválida.')
    this.name = 'AdminOrderMappingError'
    this.code = 'MALFORMED_RESPONSE'
    this.path = path
  }
}

function invalid(path) {
  throw new AdminOrderMappingError(path)
}

function requireObject(value, path) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid(path)
  return value
}

function requireString(value, path) {
  if (typeof value !== 'string' || value.trim().length === 0) invalid(path)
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
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) invalid(path)
  return value
}

function requireStatus(value, path) {
  if (!ORDER_STATUSES.has(value)) invalid(path)
  return value
}

function mapListOrder(value, path) {
  const order = requireObject(value, path)
  if (!FULFILLMENT_TYPES.has(order.fulfillmentType)) invalid(`${path}.fulfillmentType`)
  return {
    id: requireInteger(order.id, `${path}.id`, 1),
    orderCode: requireString(order.orderCode, `${path}.orderCode`),
    status: requireStatus(order.status, `${path}.status`),
    version: requireInteger(order.version, `${path}.version`, 1),
    customerName: requireString(order.customerName, `${path}.customerName`),
    fulfillmentType: order.fulfillmentType,
    totalCents: requireInteger(order.totalCents, `${path}.totalCents`, 0),
    itemCount: requireInteger(order.itemCount, `${path}.itemCount`, 0),
    createdAt: requireTimestamp(order.createdAt, `${path}.createdAt`),
    updatedAt: requireTimestamp(order.updatedAt, `${path}.updatedAt`),
  }
}

function mapFulfillment(value) {
  const fulfillment = requireObject(value, 'order.fulfillment')
  if (!FULFILLMENT_TYPES.has(fulfillment.type)) invalid('order.fulfillment.type')
  if (fulfillment.type === 'pickup') return { type: 'pickup' }
  const mapped = {
    type: 'delivery',
    street: requireString(fulfillment.street, 'order.fulfillment.street'),
    number: requireString(fulfillment.number, 'order.fulfillment.number'),
    neighborhood: requireString(fulfillment.neighborhood, 'order.fulfillment.neighborhood'),
  }
  if (Object.hasOwn(fulfillment, 'complement')) {
    mapped.complement = requireString(fulfillment.complement, 'order.fulfillment.complement')
  }
  return mapped
}

function mapItem(value, index) {
  const path = `order.items[${index}]`
  const item = requireObject(value, path)
  if (!SALE_TYPES.has(item.saleType)) invalid(`${path}.saleType`)
  const productId = item.productId === null
    ? null
    : requireInteger(item.productId, `${path}.productId`, 1)
  const mapped = {
    id: requireInteger(item.id, `${path}.id`, 1),
    productId,
    productName: requireString(item.productName, `${path}.productName`),
    productSku: requireString(item.productSku, `${path}.productSku`),
    saleType: item.saleType,
    quantity: requireInteger(item.quantity, `${path}.quantity`, 1),
    selectionPriceCents: requireInteger(
      item.selectionPriceCents,
      `${path}.selectionPriceCents`,
      0,
    ),
    lineTotalCents: requireInteger(item.lineTotalCents, `${path}.lineTotalCents`, 0),
    inventoryQuantity: requireInteger(item.inventoryQuantity, `${path}.inventoryQuantity`, 1),
  }
  if (item.saleType === 'bulk') {
    mapped.weightGrams = requireInteger(item.weightGrams, `${path}.weightGrams`, 50)
    if (mapped.weightGrams % 50 !== 0) invalid(`${path}.weightGrams`)
  } else if (Object.hasOwn(item, 'weightGrams')) {
    invalid(`${path}.weightGrams`)
  }
  if (Object.hasOwn(item, 'inventoryTrackingMode')) {
    if (!TRACKING_MODES.has(item.inventoryTrackingMode)) {
      invalid(`${path}.inventoryTrackingMode`)
    }
    mapped.inventoryTrackingMode = item.inventoryTrackingMode
  }
  return mapped
}

export function mapAdminOrderListResponse(value) {
  const result = requireObject(value, 'result')
  if (!Array.isArray(result.orders)) invalid('result.orders')
  const counts = result.counts === null
    ? null
    : requireObject(result.counts, 'result.counts')
  return {
    orders: result.orders.map(mapListOrder),
    totalCount: requireInteger(result.totalCount, 'result.totalCount', 0),
    counts: counts === null ? null : {
      pending: requireInteger(counts.pending, 'result.counts.pending', 0),
      confirmed: requireInteger(counts.confirmed, 'result.counts.confirmed', 0),
    },
  }
}

export function mapAdminOrderDetail(value) {
  const order = requireObject(value, 'order')
  const customer = requireObject(order.customer, 'order.customer')
  if (!Array.isArray(order.items)) invalid('order.items')
  return {
    id: requireInteger(order.id, 'order.id', 1),
    orderCode: requireString(order.orderCode, 'order.orderCode'),
    status: requireStatus(order.status, 'order.status'),
    version: requireInteger(order.version, 'order.version', 1),
    totalCents: requireInteger(order.totalCents, 'order.totalCents', 0),
    customer: {
      name: requireString(customer.name, 'order.customer.name'),
      phone: requireString(customer.phone, 'order.customer.phone'),
    },
    fulfillment: mapFulfillment(order.fulfillment),
    notes: requireNullableString(order.notes, 'order.notes'),
    items: order.items.map(mapItem),
    createdAt: requireTimestamp(order.createdAt, 'order.createdAt'),
    updatedAt: requireTimestamp(order.updatedAt, 'order.updatedAt'),
  }
}

export const mapAdminOrderLifecycleResult = mapAdminOrderDetail
