const STATUSES = new Set(['pending', 'confirmed', 'cancelled', 'completed'])
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export class PublicOrderMappingError extends Error {
  constructor(path) {
    super('A resposta pública do pedido é incompatível.')
    this.name = 'PublicOrderMappingError'
    this.path = path
  }
}

function fail(path) { throw new PublicOrderMappingError(path) }
function object(value, path) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail(path)
  return value
}
function exactKeys(value, allowed, path) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) fail(path)
}
function text(value, path) {
  if (typeof value !== 'string' || !value) fail(path)
  return value
}
function cents(value, path) {
  if (!Number.isSafeInteger(value) || value < 0) fail(path)
  return value
}
function positiveInteger(value, path) {
  if (!Number.isSafeInteger(value) || value < 1) fail(path)
  return value
}

function mapFulfillment(value) {
  const dto = object(value, 'fulfillment')
  if (dto.type === 'pickup') {
    exactKeys(dto, ['type'], 'fulfillment')
    return { type: 'pickup' }
  }
  if (dto.type !== 'delivery') fail('fulfillment.type')
  exactKeys(dto, ['type', 'street', 'number', 'neighborhood', 'complement'], 'fulfillment')
  const result = {
    type: 'delivery',
    street: text(dto.street, 'fulfillment.street'),
    number: text(dto.number, 'fulfillment.number'),
    neighborhood: text(dto.neighborhood, 'fulfillment.neighborhood'),
  }
  if (Object.hasOwn(dto, 'complement')) result.complement = text(dto.complement, 'fulfillment.complement')
  return result
}

function mapItem(value, index) {
  const path = `items[${index}]`
  const dto = object(value, path)
  exactKeys(dto, [
    'productId', 'productName', 'saleType', 'weightGrams', 'quantity',
    'selectionPriceCents', 'lineTotalCents',
  ], path)
  const item = {
    productId: positiveInteger(dto.productId, `${path}.productId`),
    productName: text(dto.productName, `${path}.productName`),
    saleType: dto.saleType,
    quantity: positiveInteger(dto.quantity, `${path}.quantity`),
    selectionPriceCents: cents(dto.selectionPriceCents, `${path}.selectionPriceCents`),
    lineTotalCents: cents(dto.lineTotalCents, `${path}.lineTotalCents`),
  }
  if (dto.saleType === 'bulk') {
    item.weightGrams = positiveInteger(dto.weightGrams, `${path}.weightGrams`)
  } else if (dto.saleType === 'unit') {
    if (Object.hasOwn(dto, 'weightGrams')) fail(`${path}.weightGrams`)
  } else {
    fail(`${path}.saleType`)
  }
  return item
}

export function mapPublicOrderDto(value) {
  const dto = object(value, 'order')
  exactKeys(dto, [
    'orderCode', 'status', 'totalCents', 'fulfillmentType',
    'customer', 'fulfillment', 'notes', 'items',
  ], 'order')
  if (typeof dto.orderCode !== 'string' || !UUID_PATTERN.test(dto.orderCode)) fail('order.orderCode')
  if (!STATUSES.has(dto.status)) fail('order.status')
  const customerDto = object(dto.customer, 'order.customer')
  exactKeys(customerDto, ['name', 'phone'], 'order.customer')
  if (!Array.isArray(dto.items) || dto.items.length === 0) fail('order.items')
  const fulfillment = mapFulfillment(dto.fulfillment)
  if (dto.fulfillmentType !== fulfillment.type) fail('order.fulfillmentType')
  if (dto.notes !== null && typeof dto.notes !== 'string') fail('order.notes')

  return {
    orderCode: dto.orderCode,
    status: dto.status,
    totalCents: cents(dto.totalCents, 'order.totalCents'),
    fulfillmentType: dto.fulfillmentType,
    customer: {
      name: text(customerDto.name, 'order.customer.name'),
      phone: text(customerDto.phone, 'order.customer.phone'),
    },
    fulfillment,
    notes: dto.notes,
    items: dto.items.map(mapItem),
  }
}
