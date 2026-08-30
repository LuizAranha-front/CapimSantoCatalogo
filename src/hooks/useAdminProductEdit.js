import { useCallback, useEffect, useState } from 'react'
import { createAdminProductEditController } from '../services/adminProductEditController.js'

export function useAdminProductEdit(options) {
  const [controller] = useState(() => createAdminProductEditController(options))
  const [state, setState] = useState(controller.getState)
  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.reload()
    return () => { unsubscribe(); controller.cancelPending() }
  }, [controller])
  return {
    ...state,
    reload: useCallback(() => controller.reload(), [controller]),
    submit: useCallback((patch) => controller.submit(patch), [controller]),
  }
}
