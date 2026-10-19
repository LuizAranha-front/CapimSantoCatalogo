import { mapPublicOrderDto, PublicOrderMappingError } from '../domain/publicOrderMapper.js'
import { OrderRepositoryError } from './supabaseOrderRepository.js'

function defaultFetch(...args) { return globalThis.fetch(...args) }

export class HttpOrderRepository {
  constructor({ apiBaseUrl, fetchImpl = defaultFetch }) {
    this.url = `${String(apiBaseUrl).replace(/\/$/, '')}/api/orders`
    this.fetchImpl = fetchImpl
  }

  async createOrder(order, { challengeToken, checkoutAttemptId } = {}) {
    let response
    try {
      response = await this.fetchImpl(this.url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ order, challengeToken, checkoutAttemptId }) })
    } catch (error) {
      throw new OrderRepositoryError('transport', 'ORDER_TRANSPORT_ERROR', 'NÃ£o foi possÃ­vel acessar o serviÃ§o de pedidos.', { cause: error?.name })
    }
    let body
    try { body = await response.json() } catch {
      throw new OrderRepositoryError('unexpected', 'MALFORMED_ORDER_RESPONSE', 'O pedido retornou dados incompatÃ­veis.', { status: response.status })
    }
    if (!response.ok) {
      const remote = body?.error
      const kind = remote?.kind === 'transport' || [408, 502, 503, 504].includes(response.status) ? 'transport' : 'business'
      throw new OrderRepositoryError(kind, remote?.code ?? 'ORDER_BACKEND_ERROR', remote?.message ?? 'NÃ£o foi possÃ­vel criar o pedido.', { status: response.status })
    }
    try { return mapPublicOrderDto(body) } catch (error) {
      if (error instanceof PublicOrderMappingError) throw new OrderRepositoryError('unexpected', 'MALFORMED_ORDER_RESPONSE', 'O pedido retornou dados incompatÃ­veis.', { path: error.path })
      throw error
    }
  }
}

export function createHttpOrderRepository(options) { return new HttpOrderRepository(options) }
