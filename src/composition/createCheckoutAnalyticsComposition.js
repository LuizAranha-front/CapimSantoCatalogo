import { getBackendConfig } from '../config/backendConfig.js'
import { createHttpAnalyticsRepository } from '../repositories/httpAnalyticsRepository.js'
import { createCheckoutAnalytics } from '../services/checkoutAnalyticsSession.js'

export function createCheckoutAnalyticsComposition({ env = import.meta.env, browser = globalThis.window, fetchImpl } = {}) {
  try {
    const config = getBackendConfig(env)
    if (config.driver === 'http' && browser) return createCheckoutAnalytics({ browser,
      repository: createHttpAnalyticsRepository({ apiBaseUrl: config.apiBaseUrl, fetchImpl }) })
  } catch { /* Analytics unavailable must not block checkout. */ }
  return { start() {}, complete() {} }
}
