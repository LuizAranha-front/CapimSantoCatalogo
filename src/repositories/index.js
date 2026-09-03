let publicCatalogRepositoryPromise
let orderRepositoryPromise
let adminOrderRepositoryPromise

async function loadPublicCatalogRepository(env = import.meta.env) {
  const { getBackendConfig } = await import('../config/backendConfig.js')
  const config = getBackendConfig(env)
  if (config.driver === 'http') {
    const { createHttpPublicCatalogRepository } = await import('./httpPublicCatalogRepository.js')
    return createHttpPublicCatalogRepository({ apiBaseUrl: config.apiBaseUrl })
  }
  const { createSupabasePublicCatalogRepository } =
    await import('./supabasePublicCatalogRepository.js')
  return createSupabasePublicCatalogRepository()
}

export function getPublicCatalogRepository() {
  publicCatalogRepositoryPromise ??= loadPublicCatalogRepository()
    .catch((error) => {
      publicCatalogRepositoryPromise = undefined
      throw error
    })
  return publicCatalogRepositoryPromise
}

export function createPublicCatalogRepositoryLoader(env) {
  let repositoryPromise
  return () => {
    repositoryPromise ??= loadPublicCatalogRepository(env).catch((error) => {
      repositoryPromise = undefined
      throw error
    })
    return repositoryPromise
  }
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

export function getAdminOrderRepository() {
  adminOrderRepositoryPromise ??= import('./supabaseAdminOrderRepository.js')
    .then(({ createSupabaseAdminOrderRepository }) => createSupabaseAdminOrderRepository())
    .catch((error) => {
      adminOrderRepositoryPromise = undefined
      throw error
    })
  return adminOrderRepositoryPromise
}
