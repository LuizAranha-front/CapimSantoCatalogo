export const ADMIN_ORDER_STATUS_LABELS = Object.freeze({
  pending: 'Pendente',
  confirmed: 'Confirmado',
  cancelled: 'Cancelado',
  completed: 'Concluído',
})

const ACTIONS_BY_STATUS = Object.freeze({
  pending: Object.freeze(['confirm', 'cancel']),
  confirmed: Object.freeze(['complete', 'cancel']),
  cancelled: Object.freeze([]),
  completed: Object.freeze([]),
})

const WARNINGS = Object.freeze({
  'pending:confirm': 'Confirmar este pedido pode baixar o estoque dos produtos controlados.',
  'pending:cancel': 'Cancelar este pedido? Pedidos pendentes ainda não movimentaram o estoque.',
  'confirmed:cancel': 'Cancelar um pedido confirmado pode devolver itens controlados ao estoque.',
  'confirmed:complete': 'Concluir este pedido? Esta ação encerra o atendimento.',
})

export function getAdminOrderStatusLabel(status) {
  return ADMIN_ORDER_STATUS_LABELS[status] ?? null
}

export function getAdminOrderLifecycleActions(status) {
  return ACTIONS_BY_STATUS[status] ?? Object.freeze([])
}

export function getAdminOrderLifecycleWarning(status, action) {
  return WARNINGS[`${status}:${action}`] ?? null
}

export function getAdminOrderErrorMessage(error) {
  const messages = {
    ACTIVE_ADMIN_REQUIRED: 'Seu acesso administrativo foi recusado.',
    ORDER_NOT_FOUND: 'O pedido informado não foi encontrado.',
    ORDER_STALE: 'Este pedido mudou em outra sessão.',
    INVALID_ORDER_TRANSITION: 'Esta alteração de status não é permitida.',
    INSUFFICIENT_STOCK: 'Não há estoque suficiente para confirmar este pedido.',
    INVALID_INVENTORY: 'O estoque de um dos produtos está inconsistente. Revise o estoque antes de confirmar.',
    PRODUCT_UNAVAILABLE: 'Um dos produtos está indisponível.',
    PRODUCT_NOT_PUBLIC: 'Um dos produtos não está ativo no catálogo.',
    PRODUCT_NOT_FOUND: 'Um dos produtos deste pedido não foi encontrado.',
    SALE_TYPE_MISMATCH: 'O tipo de venda de um dos produtos mudou desde a criação do pedido.',
    INVENTORY_OVERFLOW: 'Não foi possível devolver o estoque porque a quantidade excederia o limite permitido.',
    ADMIN_ORDER_TRANSPORT_ERROR: 'Não foi possível acessar os pedidos administrativos.',
    MALFORMED_RESPONSE: 'O serviço de pedidos retornou uma resposta incompatível.',
  }
  return messages[error?.code] ?? 'Não foi possível processar o pedido administrativo.'
}
