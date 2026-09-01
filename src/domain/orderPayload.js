import { normalizeBrazilianPhone } from './brazilianPhone.js'

export class OrderPayloadError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'OrderPayloadError'
    this.code = code
  }
}

function fail(code = 'INVALID_CHECKOUT_INPUT') {
  throw new OrderPayloadError(code, 'Revise os dados do checkout.')
}

function normalizeRequiredText(value) {
  if (typeof value !== 'string') fail()
  const normalized = value.trim()
  if (!normalized) fail()
  return normalized
}

export function mapCartItemsToOrderItems(cartItems) {
  if (!Array.isArray(cartItems) || cartItems.length === 0) fail('EMPTY_ORDER_ITEMS')

  return cartItems.map((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) ||
        !Number.isSafeInteger(item.productId) || item.productId < 1 ||
        !Number.isSafeInteger(item.quantity) || item.quantity < 1) {
      fail('INVALID_ORDER_ITEM')
    }

    if (item.saleType === 'unit') {
      return { productId: item.productId, saleType: 'unit', quantity: item.quantity }
    }

    if (item.saleType === 'bulk' &&
        Number.isSafeInteger(item.weightGrams) && item.weightGrams > 0) {
      return {
        productId: item.productId,
        saleType: 'bulk',
        weightGrams: item.weightGrams,
        quantity: item.quantity,
      }
    }

    fail('INVALID_ORDER_ITEM')
  })
}

export function buildOrderMaterial(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) fail()

  const customer = {
    name: normalizeRequiredText(input.customer?.name),
    phone: normalizeBrazilianPhone(input.customer?.phone),
  }
  let fulfillment

  if (input.fulfillment?.type === 'pickup') {
    fulfillment = { type: 'pickup' }
  } else if (input.fulfillment?.type === 'delivery') {
    fulfillment = {
      type: 'delivery',
      street: normalizeRequiredText(input.fulfillment.street),
      number: normalizeRequiredText(input.fulfillment.number),
      neighborhood: normalizeRequiredText(input.fulfillment.neighborhood),
    }
    const complement = typeof input.fulfillment.complement === 'string'
      ? input.fulfillment.complement.trim()
      : ''
    if (complement) fulfillment.complement = complement
  } else {
    fail('INVALID_FULFILLMENT')
  }

  const material = {
    customer,
    fulfillment,
    items: mapCartItemsToOrderItems(input.cartItems),
  }
  const notes = typeof input.notes === 'string' ? input.notes.trim() : ''
  if (notes) material.notes = notes
  return material
}

export function buildOrderPayload(input, idempotencyKey) {
  if (typeof idempotencyKey !== 'string' || !idempotencyKey) fail('INVALID_IDEMPOTENCY_KEY')
  return { idempotencyKey, ...buildOrderMaterial(input) }
}

// Local identity only; this is not the authoritative server request_hash.
export function fingerprintOrderMaterial(material) {
  return JSON.stringify(material)
}

export function generateOrderIdempotencyKey(cryptoImpl = globalThis.crypto) {
  if (!cryptoImpl || typeof cryptoImpl.randomUUID !== 'function') {
    throw new OrderPayloadError(
      'IDEMPOTENCY_GENERATOR_UNAVAILABLE',
      'Não foi possível iniciar uma tentativa segura de checkout.',
    )
  }
  return cryptoImpl.randomUUID()
}
