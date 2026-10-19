import { createHmac } from 'node:crypto'
import { ApiError } from './errors.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const validId = (id) => typeof id === 'string' && id.length === 36 && uuid.test(id)

export function createAnalyticsService({ database, config }) {
  const hash = (domain, id) => createHmac('sha256', config.analyticsHmacSecret)
    .update(`${domain}:${id.toLowerCase()}`).digest()
  return {
    async startCheckout(body) {
      if (!body || Array.isArray(body) || Object.keys(body).length !== 3
        || !['visitorId', 'visitId', 'checkoutAttemptId'].every((key) => Object.hasOwn(body, key) && validId(body[key]))) {
        throw new ApiError('ANALYTICS_INVALID_PAYLOAD', 'business', 400, 'Invalid analytics request.')
      }
      try {
        await database.query('select api.start_analytics_checkout($1::bytea,$2::bytea,$3::bytea)',
          [hash('checkout', body.checkoutAttemptId), hash('visitor', body.visitorId), hash('visit', body.visitId)])
      } catch { throw new ApiError('ANALYTICS_DEPENDENCY_FAILURE', 'transport', 503, 'Analytics unavailable.') }
    },
    async completeCheckout(id) {
      if (!config.analyticsEnabled || !validId(id)) return false
      const result = await database.query('select api.complete_analytics_checkout($1::bytea) as completed', [hash('checkout', id)])
      return result.rows[0]?.completed === true
    },
    async record(body) {
      if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).length !== 2
        || !Object.hasOwn(body, 'visitorId') || !Object.hasOwn(body, 'visitId')
        || typeof body.visitorId !== 'string' || body.visitorId.length !== 36 || !uuid.test(body.visitorId)
        || typeof body.visitId !== 'string' || body.visitId.length !== 36 || !uuid.test(body.visitId)) {
        throw new ApiError('ANALYTICS_INVALID_PAYLOAD', 'business', 400, 'Invalid analytics request.')
      }
      try {
        await database.query('select api.record_analytics_visit($1::bytea,$2::bytea)', [
          hash('visitor', body.visitorId), hash('visit', body.visitId),
        ])
      } catch {
        throw new ApiError('ANALYTICS_DEPENDENCY_FAILURE', 'transport', 503, 'Analytics unavailable.')
      }
    },
  }
}
