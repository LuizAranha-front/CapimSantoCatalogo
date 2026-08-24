export class SupabaseConfigError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SupabaseConfigError'
    this.code = code
  }
}

const PRIVILEGED_KEY_MARKERS = [
  /^sb_secret_/i,
  /service[_-]?role/i,
  /database[_-]?password/i,
  /management[_-]?(api[_-]?)?token/i,
]

function readRequiredString(env, name) {
  const value = env?.[name]

  if (typeof value !== 'string' || value.trim() === '') {
    throw new SupabaseConfigError(
      `MISSING_${name}`,
      `A configuração pública ${name} não foi definida.`,
    )
  }

  return value.trim()
}

function validateUrl(value) {
  let url

  try {
    url = new URL(value)
  } catch {
    throw new SupabaseConfigError(
      'INVALID_SUPABASE_URL',
      'A URL pública do Supabase é inválida.',
    )
  }

  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
    throw new SupabaseConfigError(
      'INVALID_SUPABASE_URL',
      'A URL pública do Supabase é inválida.',
    )
  }

  return url.toString().replace(/\/$/, '')
}

function validatePublishableKey(value) {
  if (PRIVILEGED_KEY_MARKERS.some((marker) => marker.test(value))) {
    throw new SupabaseConfigError(
      'PRIVILEGED_KEY_NOT_ALLOWED',
      'A configuração do frontend deve usar somente uma publishable key.',
    )
  }

  return value
}

export function getSupabaseConfig(env = import.meta.env) {
  const url = validateUrl(readRequiredString(env, 'VITE_SUPABASE_URL'))
  const publishableKey = validatePublishableKey(
    readRequiredString(env, 'VITE_SUPABASE_PUBLISHABLE_KEY'),
  )

  return { url, publishableKey }
}
