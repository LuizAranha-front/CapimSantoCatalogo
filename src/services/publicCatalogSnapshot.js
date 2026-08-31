export async function loadPublicCatalogSnapshot(repository) {
  if (
    !repository ||
    typeof repository.listCategories !== 'function' ||
    typeof repository.listProducts !== 'function'
  ) {
    throw new TypeError('Um repository público válido é obrigatório.')
  }

  const [categories, productSnapshot] = await Promise.all([
    repository.listCategories(),
    repository.listProducts(),
  ])

  if (
    !Array.isArray(categories) ||
    !productSnapshot ||
    !Array.isArray(productSnapshot.products) ||
    !Array.isArray(productSnapshot.inventory)
  ) {
    throw new TypeError('O snapshot público retornado é inválido.')
  }

  return {
    categories,
    products: productSnapshot.products,
    inventory: productSnapshot.inventory,
  }
}
