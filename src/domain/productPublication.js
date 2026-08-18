export function getProductPublicationProblems(product) {
  const problems = []

  if (product.pricePolicy.priceCents <= 0) {
    problems.push({
      code: 'PUBLICATION_PRICE_REQUIRED',
      message: 'Informe um preço maior que zero antes de publicar.',
    })
  }

  if (product.saleType !== 'bulk') {
    problems.push({
      code: 'PUBLICATION_UNIT_NOT_SUPPORTED',
      message: 'A venda por unidade ainda não pode ser publicada.',
    })
  }

  return problems
}
