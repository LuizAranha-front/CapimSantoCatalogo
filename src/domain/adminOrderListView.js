export const ADMIN_ORDER_FILTERS = Object.freeze([
  Object.freeze({ value: null, label: 'Todos' }),
  Object.freeze({ value: 'pending', label: 'Pendentes' }),
  Object.freeze({ value: 'confirmed', label: 'Confirmados' }),
  Object.freeze({ value: 'cancelled', label: 'Cancelados' }),
  Object.freeze({ value: 'completed', label: 'Concluídos' }),
])

export function getAdminOrderFulfillmentLabel(type) {
  return type === 'pickup' ? 'Retirada' : type === 'delivery' ? 'Entrega' : null
}

export function formatAdminOrderItemCount(itemCount) {
  return `${itemCount} ${itemCount === 1 ? 'item' : 'itens'}`
}
