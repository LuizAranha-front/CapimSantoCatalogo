export const POSTGRES_INTEGER_MAX = 2147483647

export class AdminInventoryInputError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'AdminInventoryInputError'
    this.code = code
  }
}

export function validateInventoryUpdateInput(trackingMode, availableQuantity) {
  if (trackingMode === 'untracked') {
    if (availableQuantity !== null) {
      throw new AdminInventoryInputError(
        'INVALID_INVENTORY_QUANTITY',
        'A quantidade deve ser nula quando o controle de estoque está desativado.',
      )
    }
    return { trackingMode, availableQuantity: null }
  }

  if (trackingMode !== 'tracked') {
    throw new AdminInventoryInputError(
      'INVALID_TRACKING_MODE',
      'Selecione um modo de controle de estoque válido.',
    )
  }
  if (
    !Number.isSafeInteger(availableQuantity) ||
    availableQuantity < 0 ||
    availableQuantity > POSTGRES_INTEGER_MAX
  ) {
    throw new AdminInventoryInputError(
      'INVALID_INVENTORY_QUANTITY',
      `Informe uma quantidade inteira entre 0 e ${POSTGRES_INTEGER_MAX}.`,
    )
  }
  return { trackingMode, availableQuantity }
}

export function parseInventoryQuantity(value) {
  if (typeof value !== 'string' || value.trim() === '' || !/^\d+$/.test(value.trim())) {
    throw new AdminInventoryInputError(
      'INVALID_INVENTORY_QUANTITY',
      `Informe uma quantidade inteira entre 0 e ${POSTGRES_INTEGER_MAX}.`,
    )
  }
  return validateInventoryUpdateInput('tracked', Number(value.trim())).availableQuantity
}
