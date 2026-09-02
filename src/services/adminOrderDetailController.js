import {
  getAdminOrderLifecycleActions,
  getAdminOrderLifecycleWarning,
} from '../domain/adminOrderLifecycle.js'
import { getAdminOrderRepository } from '../repositories/index.js'

const EXPECTED_STATUS = Object.freeze({
  confirm: 'confirmed',
  cancel: 'cancelled',
  complete: 'completed',
})

const SUCCESS_MESSAGES = Object.freeze({
  confirm: 'Pedido confirmado.',
  cancel: 'Pedido cancelado.',
  complete: 'Pedido concluído.',
})

const safeError = (code) => Object.assign(new Error('safe'), { code })

const INITIAL_STATE = Object.freeze({
  order: null,
  isLoading: true,
  isRefreshing: false,
  isMutating: false,
  hasLoaded: false,
  error: null,
  refreshError: null,
  mutationError: null,
  confirmationIntent: null,
  successMessage: null,
  lifecycleConflict: null,
  remoteStateUncertain: false,
  remoteConfirmationFailed: false,
  requiresReload: false,
})

export function createAdminOrderDetailController({ orderId, loadRepository = getAdminOrderRepository }) {
  let state = INITIAL_STATE
  let repositoryPromise
  let requestId = 0
  let mutationLocked = false
  let disposed = false
  const listeners = new Set()

  const publish = (nextState) => {
    if (disposed) return
    state = Object.freeze(nextState)
    listeners.forEach((listener) => listener(state))
  }

  const getRepository = () => {
    repositoryPromise ??= Promise.resolve().then(loadRepository)
    return repositoryPromise
  }

  const load = async ({ preserveData = false, retainLifecycleConflict = false } = {}) => {
    if (disposed) return false
    const currentRequestId = ++requestId
    publish({
      ...state,
      isLoading: !preserveData,
      isRefreshing: preserveData,
      error: null,
      refreshError: null,
      mutationError: null,
      lifecycleConflict: retainLifecycleConflict ? state.lifecycleConflict : null,
      successMessage: null,
      confirmationIntent: null,
    })
    try {
      const repository = await getRepository()
      const order = await repository.getOrder(orderId)
      if (disposed || currentRequestId !== requestId) return false
      if (order.id !== orderId) throw safeError('MALFORMED_RESPONSE')
      publish({
        ...state,
        order,
        isLoading: false,
        isRefreshing: false,
        hasLoaded: true,
        error: null,
        refreshError: null,
        lifecycleConflict: retainLifecycleConflict && state.lifecycleConflict
          ? Object.freeze({ ...state.lifecycleConflict, reloadFailed: false })
          : null,
        remoteStateUncertain: false,
        remoteConfirmationFailed: false,
        requiresReload: false,
      })
      return true
    } catch (error) {
      if (disposed || currentRequestId !== requestId) return false
      const notFound = error?.code === 'ORDER_NOT_FOUND'
      publish({
        ...state,
        order: preserveData ? state.order : null,
        isLoading: false,
        isRefreshing: false,
        error: preserveData ? null : error,
        refreshError: preserveData ? error : null,
        lifecycleConflict: retainLifecycleConflict && state.lifecycleConflict
          ? Object.freeze({ ...state.lifecycleConflict, reloadFailed: true })
          : null,
        hasLoaded: state.hasLoaded && preserveData,
        requiresReload: state.requiresReload,
        remoteConfirmationFailed: state.remoteConfirmationFailed,
        notFound,
      })
      return false
    }
  }

  const startConfirmation = (action) => {
    if (disposed || mutationLocked || state.isMutating || state.isRefreshing ||
        state.remoteConfirmationFailed || state.requiresReload || !state.order) return false
    if (!getAdminOrderLifecycleActions(state.order.status).includes(action)) return false
    const warning = getAdminOrderLifecycleWarning(state.order.status, action)
    if (!warning) return false
    publish({
      ...state,
      confirmationIntent: Object.freeze({ action, warning }),
      mutationError: null,
      lifecycleConflict: null,
      successMessage: null,
    })
    return true
  }

  const cancelConfirmation = () => {
    if (disposed || mutationLocked || !state.confirmationIntent) return false
    publish({ ...state, confirmationIntent: null })
    return true
  }

  const revalidateAfterMutation = async (repository, previousOrder, action) => {
    const currentRequestId = ++requestId
    try {
      const order = await repository.getOrder(previousOrder.id)
      if (disposed || currentRequestId !== requestId) return false
      if (order.id !== previousOrder.id || order.status !== EXPECTED_STATUS[action] ||
          !Number.isSafeInteger(order.version) || order.version <= previousOrder.version) {
        throw safeError('REMOTE_CONFIRMATION_FAILED')
      }
      publish({
        ...state,
        order,
        isMutating: false,
        mutationError: null,
        lifecycleConflict: null,
        successMessage: SUCCESS_MESSAGES[action],
        remoteConfirmationFailed: false,
        requiresReload: false,
      })
      return true
    } catch {
      if (disposed || currentRequestId !== requestId) return false
      publish({
        ...state,
        isMutating: false,
        mutationError: safeError('REMOTE_CONFIRMATION_FAILED'),
        successMessage: null,
        remoteConfirmationFailed: true,
        requiresReload: true,
      })
      return false
    }
  }

  const recoverFromLifecycleConflict = async (error) => {
    const lifecycleConflict = Object.freeze({ code: error.code, reloadFailed: false })
    publish({
      ...state,
      isMutating: false,
      mutationError: null,
      confirmationIntent: null,
      successMessage: null,
      lifecycleConflict,
      requiresReload: true,
    })
    mutationLocked = false
    await load({ preserveData: true, retainLifecycleConflict: true })
    return false
  }

  const recoverFromUncertainMutationResult = async () => {
    publish({
      ...state,
      isMutating: false,
      mutationError: null,
      confirmationIntent: null,
      successMessage: null,
      lifecycleConflict: null,
      remoteStateUncertain: true,
      requiresReload: true,
    })
    await load({ preserveData: true })
    mutationLocked = false
    return false
  }

  const executeLifecycle = async (action = state.confirmationIntent?.action) => {
    if (disposed || mutationLocked || state.isMutating || state.remoteConfirmationFailed ||
        state.requiresReload || !state.order || state.confirmationIntent?.action !== action ||
        !getAdminOrderLifecycleActions(state.order.status).includes(action)) return false

    mutationLocked = true
    const previousOrder = state.order
    publish({
      ...state,
      isMutating: true,
      confirmationIntent: null,
      mutationError: null,
      successMessage: null,
    })
    try {
      const repository = await getRepository()
      await repository.changeLifecycle(previousOrder.id, previousOrder.version, action)
      const confirmed = await revalidateAfterMutation(repository, previousOrder, action)
      mutationLocked = false
      return confirmed
    } catch (error) {
      if (disposed) {
        mutationLocked = false
        return false
      }
      const mustReload = error?.code === 'ORDER_STALE' ||
        error?.code === 'INVALID_ORDER_TRANSITION'
      if (mustReload) return recoverFromLifecycleConflict(error)
      if (error?.code === 'ADMIN_ORDER_TRANSPORT_ERROR') {
        return recoverFromUncertainMutationResult()
      }
      publish({
        ...state,
        isMutating: false,
        mutationError: error,
        confirmationIntent: null,
        requiresReload: false,
      })
      mutationLocked = false
      return false
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      if (disposed) return () => {}
      listeners.add(listener)
      listener(state)
      return () => listeners.delete(listener)
    },
    load,
    reload() {
      if (mutationLocked || state.isMutating) return false
      return load({
        preserveData: state.hasLoaded,
        retainLifecycleConflict: state.lifecycleConflict !== null,
      })
    },
    startConfirmation,
    cancelConfirmation,
    executeLifecycle,
    cancelPending() {
      requestId += 1
    },
    dispose() {
      disposed = true
      requestId += 1
      listeners.clear()
    },
  }
}
