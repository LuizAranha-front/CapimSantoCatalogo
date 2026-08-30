import { useCallback, useEffect, useState } from 'react'
import { createAdminProductCreateController } from '../services/adminProductCreateController.js'

export function useAdminProductCreate(options) {
  const [controller] = useState(() => createAdminProductCreateController(options))
  const [state, setState] = useState(controller.getState)
  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.reload()
    return () => { unsubscribe(); controller.cancelPending() }
  }, [controller])
  const reload = useCallback(() => controller.reload(), [controller])
  const submit = useCallback((input) => controller.submit(input), [controller])
  return { ...state, reload, submit }
}
