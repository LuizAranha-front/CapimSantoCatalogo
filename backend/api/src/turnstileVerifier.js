import { ApiError } from './errors.js'

export function createTurnstileVerifier(config, options = {}) {
  const fetchImpl = options.fetchImpl ?? ((...args) => globalThis.fetch(...args))

  return {
    async verify(token) {
      if (typeof token !== 'string' || token.trim() === '' || token.length > 2048) {
        throw new ApiError('ORDER_CHALLENGE_REQUIRED', 'business', 400, 'Valide a solicitação antes de enviar.')
      }
      const controller = new AbortController()
      const timeout = setTimeout(() => controller.abort(), config.turnstileTimeoutMs)
      try {
        const response = await fetchImpl('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ secret: config.turnstileSecretKey, response: token }),
          signal: controller.signal,
        })
        if (!response.ok) throw new Error('provider status')
        const result = await response.json()
        if (!result || typeof result.success !== 'boolean') throw new Error('provider shape')
        const strictMetadataMismatch = !config.turnstileTestMode &&
          (result.hostname !== config.turnstileExpectedHostname || result.action !== config.turnstileExpectedAction)
        if (!result.success || strictMetadataMismatch) {
          throw new ApiError('ORDER_CHALLENGE_FAILED', 'business', 403, 'Não foi possível validar a solicitação. Tente novamente.')
        }
      } catch (error) {
        if (error instanceof ApiError) throw error
        throw new ApiError('ORDER_CHALLENGE_UNAVAILABLE', 'transport', 503, 'A validação está temporariamente indisponível. Tente novamente.')
      } finally {
        clearTimeout(timeout)
      }
    },
  }
}
