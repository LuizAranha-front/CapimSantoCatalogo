let publicCatalogRepositoryPromise
let orderRepositoryPromise

export function getPublicCatalogRepository() {
  publicCatalogRepositoryPromise ??= import('./supabasePublicCatalogRepository.js')
    .then(({ createSupabasePublicCatalogRepository }) =>
      createSupabasePublicCatalogRepository())
    .catch((error) => {
      publicCatalogRepositoryPromise = undefined
      throw error
    })
  return publicCatalogRepositoryPromise
}

export function getOrderRepository() {
  orderRepositoryPromise ??= import('./supabaseOrderRepository.js')
    .then(({ createSupabaseOrderRepository }) => createSupabaseOrderRepository())
    .catch((error) => {
      orderRepositoryPromise = undefined
      throw error
    })
  return orderRepositoryPromise
}
