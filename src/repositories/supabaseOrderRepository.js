import {
  PublicOrderMappingError,
  mapPublicOrderDto,
} from '../domain/publicOrderMapper.js'

const BUSINESS_CODES = new Set([
  'INVALID_PAYLOAD', 'INVALID_CUSTOMER', 'INVALID_FULFILLMENT', 'INVALID_ITEM',
  'UNKNOWN_FIELDS', 'PRODUCT_NOT_FOUND', 'PRODUCT_NOT_PUBLIC',
  'PRODUCT_UNAVAILABLE', 'SALE_TYPE_MISMATCH', 'INVALID_INVENTORY',
  'INSUFFICIENT_STOCK', 'IDEMPOTENCY_KEY_REUSED', 'ORDER_LIMIT_EXCEEDED',
])

export class OrderRepositoryError extends Error {
  constructor(kind, code, message, technical = {}) {
    super(message)
    this.name = 'OrderRepositoryError'
    this.kind = kind
    this.code = code
    this.technical = technical
  }
}

function normalizeError(error) {
  if (error instanceof OrderRepositoryError) return error
  if (error instanceof PublicOrderMappingError) {
    return new OrderRepositoryError(
      'unexpected', 'MALFORMED_ORDER_RESPONSE',
      'O pedido retornou dados incompatíveis.', { path: error.path },
    )
  }
  const backendCode = typeof error?.code === 'string' ? error.code : null
  const backendMessage = typeof error?.message === 'string' ? error.message : null
  const status = Number.isInteger(error?.status) ? error.status : null
  if (BUSINESS_CODES.has(backendMessage)) {
    return new OrderRepositoryError(
      'business', backendMessage, 'Não foi possível criar o pedido com os dados informados.',
      { code: backendCode, status },
    )
  }
  const isTransport = error instanceof TypeError || [0, 408, 502, 503, 504].includes(status) ||
    ['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003'].includes(backendCode)
  return new OrderRepositoryError(
    isTransport ? 'transport' : 'unexpected',
    isTransport ? 'ORDER_TRANSPORT_ERROR' : 'ORDER_BACKEND_ERROR',
    isTransport ? 'Não foi possível acessar o serviço de pedidos.' : 'Não foi possível criar o pedido.',
    { code: backendCode, status },
  )
}

export class SupabaseOrderRepository {
  constructor(client) {
    if (!client || typeof client.schema !== 'function') {
      throw new TypeError('Um client Supabase válido é obrigatório.')
    }
    this.client = client
  }

  async createOrder(payload) {
    try {
      const result = await this.client.schema('api').rpc('create_order', { payload })
      if (result?.error) throw { ...result.error, status: result.status }
      return mapPublicOrderDto(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }
}

export async function createSupabaseOrderRepository(options = {}) {
  const getClientImpl = options.getClient ??
    (await import('../infra/supabaseClient.js')).getSupabaseClient
  return new SupabaseOrderRepository(getClientImpl(options.clientOptions))
}
