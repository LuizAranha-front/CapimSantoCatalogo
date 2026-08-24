import { getSupabaseConfig, SupabaseConfigError } from '../config/supabaseConfig.js'
import { getSupabaseClient } from '../infra/supabaseClient.js'
import { SupabaseAuthRepository } from '../repositories/supabaseAuthRepository.js'

export function createAuthComposition(env = import.meta.env) {
  try {
    getSupabaseConfig(env)
    const repository = new SupabaseAuthRepository(getSupabaseClient({ env }))

    return {
      repository,
      authAvailable: true,
      configError: null,
    }
  } catch (error) {
    if (!(error instanceof SupabaseConfigError)) throw error

    return {
      repository: null,
      authAvailable: false,
      configError: {
        code: 'AUTH_NOT_CONFIGURED',
        message: 'A autenticação não está configurada neste ambiente.',
      },
    }
  }
}
