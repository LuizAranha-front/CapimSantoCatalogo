import { useCallback, useEffect, useState } from 'react'
import { createAdminOrderDetailController } from '../services/adminOrderDetailController.js'

export function useAdminOrderDetail(options) {
  const [controller] = useState(() => createAdminOrderDetailController(options))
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
    reload: useCallback(() => controller.reload(), [controller]),
    startConfirmation: useCallback(
      (action) => controller.startConfirmation(action),
      [controller],
    ),
    cancelConfirmation: useCallback(() => controller.cancelConfirmation(), [controller]),
    executeLifecycle: useCallback(
      (action) => controller.executeLifecycle(action),
      [controller],
    ),
  }
}
