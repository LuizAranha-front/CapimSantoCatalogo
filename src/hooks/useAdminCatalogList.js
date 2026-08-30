import { useCallback, useEffect, useState } from 'react'
import { createAdminCatalogListController } from '../services/adminCatalogListController.js'

export function useAdminCatalogList(options) {
  const [controller] = useState(() => createAdminCatalogListController(options))
  const [state, setState] = useState(controller.getState)

  useEffect(() => {
    const unsubscribe = controller.subscribe(setState)
    void controller.reload()
    return () => {
      unsubscribe()
      controller.cancelPending()
    }
  }, [controller])

  const reload = useCallback(() => controller.reload(), [controller])
  return { ...state, reload }
}
