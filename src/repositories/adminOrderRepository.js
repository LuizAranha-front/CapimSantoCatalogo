/**
 * @typedef {Object} AdminOrderRepository
 * @property {(options?: {status?: string|null, limit?: number, offset?: number}) => Promise<{orders: Array<object>, totalCount: number}>} listOrders
 * @property {(id: number) => Promise<object>} getOrder
 * @property {(id: number, expectedVersion: number, action: string) => Promise<object>} changeLifecycle
 */

export const ADMIN_ORDER_REPOSITORY_METHODS = Object.freeze([
  'listOrders',
  'getOrder',
  'changeLifecycle',
])
