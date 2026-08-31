let publicCatalogRepositoryPromise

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
