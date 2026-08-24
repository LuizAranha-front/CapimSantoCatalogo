import { createClient } from '@supabase/supabase-js'
import { getSupabaseConfig } from '../config/supabaseConfig.js'

let sharedClient

/**
 * Inicializa o client somente no primeiro uso. O SDK administra a persistência
 * da sessão no browser; a aplicação não persiste tokens ou sessões por conta própria.
 */
export function getSupabaseClient(options = {}) {
  if (sharedClient) return sharedClient

  const {
    env = import.meta.env,
    createClientImpl = createClient,
  } = options
  const { url, publishableKey } = getSupabaseConfig(env)

  sharedClient = createClientImpl(url, publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  })

  return sharedClient
}
