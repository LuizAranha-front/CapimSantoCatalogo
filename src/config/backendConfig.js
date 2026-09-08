export class BackendConfigError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'BackendConfigError'
    this.code = code
  }
}

function parseApiBaseUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new BackendConfigError('MISSING_VITE_API_BASE_URL', 'A URL pública da API HTTP não foi definida.')
  }
  let url
  try { url = new URL(value.trim()) } catch {
    throw new BackendConfigError('INVALID_VITE_API_BASE_URL', 'A URL pública da API HTTP é inválida.')
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new BackendConfigError('INVALID_VITE_API_BASE_URL', 'A URL pública da API HTTP é inválida.')
  }
  return url.toString().replace(/\/$/, '')
}

export function getBackendConfig(env = import.meta.env) {
  const value = typeof env?.VITE_BACKEND_DRIVER === 'string'
    ? env.VITE_BACKEND_DRIVER.trim().toLowerCase()
    : ''
  const driver = value || 'supabase'
  if (!['supabase', 'http'].includes(driver)) {
    throw new BackendConfigError('INVALID_VITE_BACKEND_DRIVER', 'O backend público configurado é inválido.')
  }
  const siteKey = typeof env?.VITE_TURNSTILE_SITE_KEY === 'string' ? env.VITE_TURNSTILE_SITE_KEY.trim() : ''
  if (driver === 'http' && !siteKey) {
    throw new BackendConfigError('MISSING_VITE_TURNSTILE_SITE_KEY', 'A chave pÃºblica do desafio nÃ£o foi definida.')
  }
  return {
    driver,
    apiBaseUrl: driver === 'http' ? parseApiBaseUrl(env?.VITE_API_BASE_URL) : null,
    turnstileSiteKey: driver === 'http' ? siteKey : null,
  }
}
