export const ADMIN_ORDER_POLL_INTERVAL_MS = 15000

export function createAdminOrderPollingScheduler({
  controller,
  intervalMs = ADMIN_ORDER_POLL_INTERVAL_MS,
  setTimeoutFn = setTimeout,
  clearTimeoutFn = clearTimeout,
  getVisibility = () => document.visibilityState,
  subscribeVisibility = (listener) => {
    document.addEventListener('visibilitychange', listener)
    return () => document.removeEventListener('visibilitychange', listener)
  },
}) {
  let running = false
  let timerId = null
  let unsubscribeController = null
  let unsubscribeVisibility = null
  let lifecycle = 0

  const clearTimer = () => {
    if (timerId !== null) clearTimeoutFn(timerId)
    timerId = null
  }
  const isEligible = (state) => running && state.view === 'active' &&
    getVisibility() === 'visible' && state.hasLoaded
  const schedule = (state) => {
    if (!isEligible(state) || state.isRequestActive) {
      clearTimer()
      return
    }
    if (timerId !== null) return
    const scheduledLifecycle = lifecycle
    timerId = setTimeoutFn(() => {
      timerId = null
      if (!running || scheduledLifecycle !== lifecycle) return
      const current = controller.getState()
      if (!isEligible(current) || current.isRequestActive) return
      void controller.refresh('automatic')
    }, intervalMs)
  }
  const handleState = (state) => {
    if (state.isRequestActive || !isEligible(state)) clearTimer()
    else schedule(state)
  }
  const handleVisibility = () => {
    clearTimer()
    if (!running || getVisibility() !== 'visible') return
    const state = controller.getState()
    if (state.view === 'active' && state.hasLoaded && !state.isRequestActive) {
      void controller.refresh('automatic')
    }
  }

  return {
    start() {
      if (running) return false
      running = true
      lifecycle += 1
      unsubscribeController = controller.subscribe(handleState)
      unsubscribeVisibility = subscribeVisibility(handleVisibility)
      schedule(controller.getState())
      return true
    },
    stop() {
      if (!running) return false
      running = false
      lifecycle += 1
      clearTimer()
      unsubscribeController?.()
      unsubscribeVisibility?.()
      unsubscribeController = null
      unsubscribeVisibility = null
      return true
    },
  }
}
