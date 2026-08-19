export const PRODUCT_SKU_PREFIX = 'CS'
export const PRODUCT_SKU_MIN_DIGITS = 5

function isValidGeneratedProductId(productId) {
  return (
    typeof productId === 'number' &&
    Number.isSafeInteger(productId) &&
    productId > 0
  )
}

export function formatProductSku(productId) {
  if (!isValidGeneratedProductId(productId)) {
    throw new RangeError(
      'O ID do produto deve ser um número inteiro, seguro e positivo.',
    )
  }

  return `${PRODUCT_SKU_PREFIX}-${String(productId).padStart(
    PRODUCT_SKU_MIN_DIGITS,
    '0',
  )}`
}

export function getNextProductId(products) {
  const numericIds = products
    .map((product) => product.id)
    .filter(Number.isSafeInteger)
  const maximumId = numericIds.length > 0 ? Math.max(...numericIds) : 0

  if (maximumId === Number.MAX_SAFE_INTEGER) {
    throw new RangeError('Não há um próximo ID numérico seguro disponível.')
  }

  const nextId = maximumId + 1

  if (!isValidGeneratedProductId(nextId)) {
    throw new RangeError('Não foi possível gerar um ID de produto válido.')
  }

  return nextId
}
