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

  const actions = {
    reload: useCallback(() => controller.reload(), [controller]),
    openCategoryForm: useCallback(() => controller.openCategoryForm(), [controller]),
    cancelCategoryForm: useCallback(() => controller.cancelCategoryForm(), [controller]),
    setCategoryName: useCallback(
      (categoryName) => controller.setCategoryName(categoryName),
      [controller],
    ),
    createCategory: useCallback(() => controller.createCategory(), [controller]),
    changeProductLifecycle: useCallback(
      (productId, action) => controller.changeProductLifecycle(productId, action),
      [controller],
    ),
    openInventory: useCallback((productId) => controller.openInventory(productId), [controller]),
    closeInventory: useCallback(() => controller.closeInventory(), [controller]),
    setInventoryQuantity: useCallback(
      (quantity) => controller.setInventoryQuantity(quantity),
      [controller],
    ),
    updateInventory: useCallback(
      (productId, trackingMode) => controller.updateInventory(productId, trackingMode),
      [controller],
    ),
    refreshInventory: useCallback(
      (productId) => controller.refreshInventory(productId),
      [controller],
    ),
  }
  return { ...state, ...actions }
}
