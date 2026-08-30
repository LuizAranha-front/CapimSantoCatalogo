export const PRODUCT_LIFECYCLE_ACTIONS = Object.freeze({
  draft: Object.freeze(['publish', 'archive']),
  active: Object.freeze(['deactivate', 'archive']),
  inactive: Object.freeze(['reactivate', 'archive']),
  archived: Object.freeze([]),
})

export const PRODUCT_LIFECYCLE_TARGET_STATUS = Object.freeze({
  publish: 'active',
  deactivate: 'inactive',
  reactivate: 'active',
  archive: 'archived',
})

export const PRODUCT_LIFECYCLE_SUCCESS = Object.freeze({
  publish: 'Produto publicado com sucesso.',
  deactivate: 'Produto inativado com sucesso.',
  reactivate: 'Produto reativado com sucesso.',
  archive: 'Produto arquivado com sucesso.',
})

export function getProductLifecycleActions(status) {
  return PRODUCT_LIFECYCLE_ACTIONS[status] ?? []
}

export function canChangeProductLifecycle(status, action) {
  return getProductLifecycleActions(status).includes(action)
}
