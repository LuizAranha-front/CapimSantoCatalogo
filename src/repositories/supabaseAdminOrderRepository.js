import {
  AdminOrderMappingError,
  mapAdminOrderDetail,
  mapAdminOrderLifecycleResult,
  mapAdminOrderListResponse,
} from '../domain/adminOrderMapper.js'
import { getAdminOrderDateRangeError } from '../domain/adminOrderListQuery.js'

const ORDER_STATUSES = new Set(['pending', 'confirmed', 'cancelled', 'completed'])
const ORDER_VIEWS = new Set(['all', 'active', 'history'])
const LIFECYCLE_ACTIONS = new Set(['confirm', 'cancel', 'complete'])

export class AdminOrderRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'AdminOrderRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function invalidInput(message = 'Revise os dados do pedido.') {
  return new AdminOrderRepositoryError('INVALID_ORDER_INPUT', message)
}

function normalizeError(error) {
  if (error instanceof AdminOrderRepositoryError) return error
  if (error instanceof AdminOrderMappingError) {
    return new AdminOrderRepositoryError(
      'MALFORMED_RESPONSE',
      'O serviço de pedidos retornou uma resposta incompatível.',
      { path: error.path },
    )
  }

  const backendCode = typeof error?.code === 'string' ? error.code : null
  const backendMessage = typeof error?.message === 'string' ? error.message : null
  const status = Number.isInteger(error?.status) ? error.status : null
  const isTransport = error instanceof TypeError || [0, 408, 502, 503, 504].includes(status) ||
    ['PGRST000', 'PGRST001', 'PGRST002', 'PGRST003'].includes(backendCode)

  if (backendCode === '42501' || backendCode === 'ACTIVE_ADMIN_REQUIRED' ||
      backendMessage === 'ACTIVE_ADMIN_REQUIRED') {
    return new AdminOrderRepositoryError(
      'ACTIVE_ADMIN_REQUIRED',
      'Administrador ativo obrigatório.',
      { code: backendCode, status },
    )
  }

  const businessCodes = new Set([
    'ORDER_NOT_FOUND',
    'INVALID_ORDER_TRANSITION',
    'INSUFFICIENT_STOCK',
    'INVALID_INVENTORY',
    'PRODUCT_UNAVAILABLE',
    'PRODUCT_NOT_PUBLIC',
    'PRODUCT_NOT_FOUND',
    'SALE_TYPE_MISMATCH',
    'INVENTORY_OVERFLOW',
  ])
  if (businessCodes.has(backendMessage)) {
    return new AdminOrderRepositoryError(
      backendMessage,
      'Não foi possível processar o pedido administrativo.',
      { code: backendCode, status },
    )
  }
  if (backendMessage === 'ORDER_STALE' && (backendCode === '40001' || backendCode === '22023')) {
    return new AdminOrderRepositoryError(
      'ORDER_STALE',
      'Este pedido mudou em outra sessão.',
      { code: backendCode, status },
    )
  }

  return new AdminOrderRepositoryError(
    isTransport ? 'ADMIN_ORDER_TRANSPORT_ERROR' : 'ADMIN_ORDER_BACKEND_ERROR',
    isTransport
      ? 'Não foi possível acessar os pedidos administrativos.'
      : 'Não foi possível processar o pedido administrativo.',
    { code: backendCode, status },
  )
}

function requirePositiveInteger(value) {
  if (!Number.isSafeInteger(value) || value < 1) throw invalidInput()
  return value
}

export class SupabaseAdminOrderRepository {
  constructor(client) {
    if (!client || typeof client.schema !== 'function') {
      throw new TypeError('Um client Supabase válido é obrigatório.')
    }
    this.client = client
  }

  async listOrders({
    status = null,
    limit = 25,
    offset = 0,
    view = 'all',
    dateFrom = null,
    dateTo = null,
  } = {}) {
    try {
      if ((status !== null && !ORDER_STATUSES.has(status)) ||
          !ORDER_VIEWS.has(view) ||
          (view === 'active' && ['cancelled', 'completed'].includes(status)) ||
          (view === 'history' && ['pending', 'confirmed'].includes(status)) ||
          getAdminOrderDateRangeError(dateFrom, dateTo) !== null ||
          !Number.isSafeInteger(limit) || limit < 1 || limit > 100 ||
          !Number.isSafeInteger(offset) || offset < 0) {
        throw invalidInput('Informe filtros e paginação válidos.')
      }
      const result = await this.client.schema('api').rpc('admin_list_orders', {
        status_filter: status,
        limit_count: limit,
        offset_count: offset,
        view_filter: view,
        date_from: dateFrom,
        date_to: dateTo,
      })
      if (result?.error) throw result.error
      return mapAdminOrderListResponse(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }

  async getOrder(id) {
    try {
      requirePositiveInteger(id)
      const result = await this.client.schema('api').rpc('admin_get_order', { order_id: id })
      if (result?.error) throw result.error
      return mapAdminOrderDetail(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }

  async changeLifecycle(id, expectedVersion, action) {
    try {
      requirePositiveInteger(id)
      requirePositiveInteger(expectedVersion)
      if (!LIFECYCLE_ACTIONS.has(action)) throw invalidInput('Ação de pedido inválida.')
      const result = await this.client.schema('api').rpc('admin_change_order_lifecycle', {
        order_id: id,
        expected_version: expectedVersion,
        action,
      })
      if (result?.error) throw { ...result.error, status: result.status }
      return mapAdminOrderLifecycleResult(result?.data)
    } catch (error) {
      throw normalizeError(error)
    }
  }
}

export async function createSupabaseAdminOrderRepository(options = {}) {
  const { getClient, clientOptions } = options
  const getClientImpl = getClient ??
    (await import('../infra/supabaseClient.js')).getSupabaseClient
  return new SupabaseAdminOrderRepository(getClientImpl(clientOptions))
}
