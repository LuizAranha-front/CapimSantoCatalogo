/**
 * @typedef {Object} AdminOrderRepository
 * @property {(options?: {status?: string|null, limit?: number, offset?: number, view?: string, dateFrom?: string|null, dateTo?: string|null}) => Promise<{orders: Array<object>, totalCount: number, counts: {pending: number, confirmed: number}|null}>} listOrders
 * @property {(id: number) => Promise<object>} getOrder
 * @property {(id: number, expectedVersion: number, action: string) => Promise<object>} changeLifecycle
 */

export const ADMIN_ORDER_REPOSITORY_METHODS = Object.freeze([
  'listOrders',
  'getOrder',
  'changeLifecycle',
])
