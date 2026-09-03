import { getSupabaseConfig, SupabaseConfigError } from '../config/supabaseConfig.js'
import { getBackendConfig, BackendConfigError } from '../config/backendConfig.js'

export function createLazyRepositoryLoader(loadRepository) {
  let repositoryPromise = null

  const load = () => {
    if (!repositoryPromise) {
      repositoryPromise = Promise.resolve().then(loadRepository)
    }

    return repositoryPromise
  }

  const subscribe = ({ onReady, onError }) => {
    let isActive = true

    void load().then(
      (repository) => {
        if (isActive) onReady(repository)
      },
      (error) => {
        if (isActive) onError(error)
      },
    )

    return () => {
      isActive = false
    }
  }

  return { load, subscribe }
}

async function loadSupabaseAuthRepository(env) {
  const [{ getSupabaseClient }, { SupabaseAuthRepository }] = await Promise.all([
    import('../infra/supabaseClient.js'),
    import('../repositories/supabaseAuthRepository.js'),
  ])

  return new SupabaseAuthRepository(getSupabaseClient({ env }))
}

export function createAuthComposition(env = import.meta.env) {
  try {
    const backend = getBackendConfig(env)
    if (backend.driver === 'http') {
      const repositoryLoader = createLazyRepositoryLoader(async () => {
        const { HttpAuthRepository } = await import('../repositories/httpAuthRepository.js')
        return new HttpAuthRepository({ apiBaseUrl: backend.apiBaseUrl })
      })
      return { repository: null, repositoryLoader, authAvailable: true, configError: null }
    }
    getSupabaseConfig(env)
    const repositoryLoader = createLazyRepositoryLoader(() =>
      loadSupabaseAuthRepository(env),
    )

    return {
      repository: null,
      repositoryLoader,
      authAvailable: true,
      configError: null,
    }
  } catch (error) {
    if (!(error instanceof SupabaseConfigError) && !(error instanceof BackendConfigError)) throw error

    return {
      repository: null,
      repositoryLoader: null,
      authAvailable: false,
      configError: {
        code: 'AUTH_NOT_CONFIGURED',
        message: 'A autenticação não está configurada neste ambiente.',
      },
    }
  }
}
