import { useCallback, useEffect, useState } from 'react'
import { createAdminOrderListController } from '../services/adminOrderListController.js'

export function useAdminOrderList(options) {
  const [controller] = useState(() => createAdminOrderListController(options))
  const [state, setState] = useState(controller.getState)

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.load()
    return () => {
      unsubscribe()
      controller.cancelPending()
    }
  }, [controller])

  return {
    ...state,
    refresh: useCallback(() => controller.refresh(), [controller]),
    setStatus: useCallback((status) => controller.setStatus(status), [controller]),
    nextPage: useCallback(() => controller.nextPage(), [controller]),
    previousPage: useCallback(() => controller.previousPage(), [controller]),
  }
}
