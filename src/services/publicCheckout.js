import { buildOrderMessage } from '../utils/orderMessage.js'

const BUSINESS_ERROR_MESSAGES = {
  ORDER_CHALLENGE_REQUIRED: 'Valide a solicitaÃ§Ã£o antes de enviar.',
  ORDER_CHALLENGE_FAILED: 'NÃ£o foi possÃ­vel validar a solicitaÃ§Ã£o. Tente novamente.',
  ORDER_RATE_LIMITED: 'Recebemos vÃ¡rias solicitaÃ§Ãµes em pouco tempo. Aguarde alguns minutos e tente novamente.',
  INSUFFICIENT_STOCK: 'A disponibilidade mudou. Revise as quantidades no carrinho antes de tentar novamente.',
  PRODUCT_UNAVAILABLE: 'Um dos produtos não está disponível. Revise o carrinho antes de tentar novamente.',
  PRODUCT_NOT_PUBLIC: 'Um dos produtos não está mais disponível no catálogo. Revise o carrinho.',
  PRODUCT_NOT_FOUND: 'Um dos produtos não foi encontrado. Revise o carrinho.',
  SALE_TYPE_MISMATCH: 'A forma de venda de um produto mudou. Revise o carrinho.',
  INVALID_INVENTORY: 'Não foi possível validar o estoque. Revise o carrinho e tente novamente.',
  INVALID_CUSTOMER: 'Revise o nome e o telefone informados.',
  INVALID_FULFILLMENT: 'Revise a forma de recebimento e o endereço informado.',
  INVALID_ITEM: 'Um item do pedido é inválido. Revise o carrinho.',
  INVALID_ORDER_ITEM: 'Um item do pedido é inválido. Revise o carrinho.',
  ORDER_LIMIT_EXCEEDED: 'O pedido excede um limite permitido. Revise os itens e observações.',
  IDEMPOTENCY_KEY_REUSED: 'Esta tentativa não pode ser reutilizada com dados diferentes. Recarregue o checkout e tente novamente.',
}

export function getCheckoutErrorMessage(error) {
  if (error?.kind === 'transport') {
    return 'Não foi possível confirmar o envio da solicitação. Seus dados foram preservados; tente novamente.'
  }
  if (error?.code && BUSINESS_ERROR_MESSAGES[error.code]) {
    return BUSINESS_ERROR_MESSAGES[error.code]
  }
  return 'Não foi possível enviar a solicitação. Revise os dados e tente novamente.'
}

export function buildWhatsAppOrderUrl(order, phone) {
  const normalizedPhone = String(phone ?? '').replace(/\D/g, '')
  if (!normalizedPhone) return null
  return `https://wa.me/${normalizedPhone}?text=${encodeURIComponent(buildOrderMessage(order))}`
}

export class CheckoutSubmission {
  constructor(controller) {
    this.controller = controller
    this.inFlight = null
    this.completedOrder = null
  }

  submit(input, { storeOrder, clearCart, challengeToken, checkoutAttemptId }) {
    if (this.completedOrder) return Promise.resolve(this.completedOrder)
    if (this.inFlight) return this.inFlight

    this.inFlight = this.controller.submit(input, { challengeToken, ...(checkoutAttemptId ? { checkoutAttemptId } : {}) })
      .then((order) => {
        storeOrder(order)
        clearCart()
        this.completedOrder = order
        return order
      })
      .finally(() => {
        this.inFlight = null
      })
    return this.inFlight
  }
}
