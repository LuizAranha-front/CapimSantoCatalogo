let publicCatalogRepositoryPromise
let orderRepositoryPromise
let adminOrderRepositoryPromise
let adminCatalogRepositoryPromise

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
  orderRepositoryPromise ??= import('../config/backendConfig.js')
    .then(async ({ getBackendConfig }) => {
      const config = getBackendConfig()
      if (config.driver === 'http') {
        const { createHttpOrderRepository } = await import('./httpOrderRepository.js')
        return createHttpOrderRepository({ apiBaseUrl: config.apiBaseUrl })
      }
      const { createSupabaseOrderRepository } = await import('./supabaseOrderRepository.js')
      return createSupabaseOrderRepository()
    })
    .catch((error) => {
      orderRepositoryPromise = undefined
      throw error
    })
  return orderRepositoryPromise
}

export function getAdminOrderRepository() {
  adminOrderRepositoryPromise ??= import('../config/backendConfig.js')
    .then(async ({ getBackendConfig }) => {
      const config = getBackendConfig()
      if (config.driver === 'http') {
        const { createHttpAdminOrderRepository } = await import('./httpAdminOrderRepository.js')
        return createHttpAdminOrderRepository({ apiBaseUrl: config.apiBaseUrl })
      }
      const { createSupabaseAdminOrderRepository } = await import('./supabaseAdminOrderRepository.js')
      return createSupabaseAdminOrderRepository()
    })
    .catch((error) => {
      adminOrderRepositoryPromise = undefined
      throw error
    })
  return adminOrderRepositoryPromise
}

async function loadAdminCatalogRepository(env = import.meta.env) {
  const { getBackendConfig } = await import('../config/backendConfig.js')
  const config = getBackendConfig(env)
  if (config.driver === 'http') {
    const { createHttpAdminCatalogRepository } = await import('./httpAdminCatalogRepository.js')
    return createHttpAdminCatalogRepository({ apiBaseUrl: config.apiBaseUrl })
  }
  const { createSupabaseAdminCatalogRepository } = await import('./supabaseAdminCatalogRepository.js')
  return createSupabaseAdminCatalogRepository()
}

export function getAdminCatalogRepository() {
  adminCatalogRepositoryPromise ??= loadAdminCatalogRepository().catch((error) => {
    adminCatalogRepositoryPromise = undefined
    throw error
  })
  return adminCatalogRepositoryPromise
}

export function createAdminCatalogRepositoryLoader(env) {
  let promise
  return () => promise ??= loadAdminCatalogRepository(env).catch((error) => { promise = undefined; throw error })
}
