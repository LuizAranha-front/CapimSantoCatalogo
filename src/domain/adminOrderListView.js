export const ADMIN_ORDER_HISTORY_FILTERS = Object.freeze([
  Object.freeze({ value: null, label: 'Todos' }),
  Object.freeze({ value: 'completed', label: 'Concluídos' }),
  Object.freeze({ value: 'cancelled', label: 'Cancelados' }),
])

export function getAdminOrderFulfillmentLabel(type) {
  return type === 'pickup' ? 'Retirada' : type === 'delivery' ? 'Entrega' : null
}

export function formatAdminOrderItemCount(itemCount) {
  return `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`
}
