export const PRODUCT_LIFECYCLE_ACTIONS = Object.freeze({
  PUBLISH: 'publish',
  DEACTIVATE: 'deactivate',
  REACTIVATE: 'reactivate',
  ARCHIVE: 'archive',
})

const TRANSITIONS = {
  [PRODUCT_LIFECYCLE_ACTIONS.PUBLISH]: {
    from: ['draft'],
    to: 'active',
    invalidMessage: 'Este produto não pode ser publicado no estado atual.',
  },
  [PRODUCT_LIFECYCLE_ACTIONS.DEACTIVATE]: {
    from: ['active'],
    to: 'inactive',
    invalidMessage: 'Este produto não pode ser inativado no estado atual.',
  },
  [PRODUCT_LIFECYCLE_ACTIONS.REACTIVATE]: {
    from: ['inactive'],
    to: 'active',
    invalidMessage: 'Este produto não pode ser reativado no estado atual.',
  },
  [PRODUCT_LIFECYCLE_ACTIONS.ARCHIVE]: {
    from: ['draft', 'active', 'inactive'],
    to: 'archived',
    invalidMessage: 'Este produto não pode ser arquivado no estado atual.',
  },
}

export function transitionProductLifecycle(product, action) {
  const transition = TRANSITIONS[action]

  if (!transition || !transition.from.includes(product.status)) {
    return {
      ok: false,
      code: 'INVALID_LIFECYCLE_TRANSITION',
      message:
        transition?.invalidMessage ?? 'A transição solicitada não é permitida.',
    }
  }

  return {
    ok: true,
    product: {
      ...product,
      status: transition.to,
    },
  }
}
