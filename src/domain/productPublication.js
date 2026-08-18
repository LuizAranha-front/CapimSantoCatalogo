export function getProductPublicationProblems(product) {
  const problems = []

  if (product.pricePolicy.priceCents <= 0) {
    problems.push({
      code: 'PUBLICATION_PRICE_REQUIRED',
      message: 'Informe um preço maior que zero antes de publicar.',
    })
  }

  return problems
}
