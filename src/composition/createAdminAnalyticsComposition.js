import { getBackendConfig } from '../config/backendConfig.js'
import { createHttpAdminAnalyticsRepository } from '../repositories/httpAdminAnalyticsRepository.js'
import { AdminAnalyticsError } from '../domain/adminAnalytics.js'

export function createAdminAnalyticsComposition({ env = import.meta.env, fetchImpl } = {}) {
  const config = getBackendConfig(env)
  if (config.driver !== 'http') return { async read() { throw new AdminAnalyticsError('UNAVAILABLE_DRIVER') } }
  return createHttpAdminAnalyticsRepository({ apiBaseUrl: config.apiBaseUrl, fetchImpl })
}
