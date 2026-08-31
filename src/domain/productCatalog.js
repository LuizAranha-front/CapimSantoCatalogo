import { isProductPubliclyVisible } from './productAvailability.js'

const nameCollator = new Intl.Collator('pt-BR', {
  sensitivity: 'variant',
})

const idCollator = new Intl.Collator('pt-BR', {
  numeric: true,
  sensitivity: 'variant',
})

export function getPublicCatalogCategories(categories, products) {
  const publicCategoryIds = new Set(
    products
      .filter(isProductPubliclyVisible)
      .map((product) => product.categoryId),
  )

  return categories.filter((category) => publicCategoryIds.has(category.id))
}

export function sortProductsByDisplayOrder(products) {
  return [...products].sort((firstProduct, secondProduct) => {
    const firstHasValidOrder = Number.isFinite(firstProduct.sortOrder)
    const secondHasValidOrder = Number.isFinite(secondProduct.sortOrder)

    if (firstHasValidOrder !== secondHasValidOrder) {
      return firstHasValidOrder ? -1 : 1
    }

    if (
      firstHasValidOrder &&
      firstProduct.sortOrder !== secondProduct.sortOrder
    ) {
      return firstProduct.sortOrder - secondProduct.sortOrder
    }

    const nameComparison = nameCollator.compare(
      firstProduct.name,
      secondProduct.name,
    )

    if (nameComparison !== 0) {
      return nameComparison
    }

    return idCollator.compare(String(firstProduct.id), String(secondProduct.id))
  })
}
