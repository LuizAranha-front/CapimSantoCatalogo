import { getBackendConfig } from '../config/backendConfig.js'
import { createHttpAnalyticsRepository } from '../repositories/httpAnalyticsRepository.js'
import { createAnalyticsTracker } from '../services/analyticsTracker.js'

export function createAnalyticsComposition({ env = import.meta.env, browser = globalThis.window, fetchImpl } = {}) {
  try {
    const config = getBackendConfig(env)
    if (config.driver === 'http' && browser) {
      return createAnalyticsTracker({ browser,
        repository: createHttpAnalyticsRepository({ apiBaseUrl: config.apiBaseUrl, fetchImpl }) })
    }
  } catch { /* Invalid analytics composition cannot block the application. */ }
  return { start() {}, stop() {} }
}
