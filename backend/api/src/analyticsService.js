import { createHmac } from 'node:crypto'
import { ApiError } from './errors.js'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function createAnalyticsService({ database, config }) {
  const hash = (domain, id) => createHmac('sha256', config.analyticsHmacSecret)
    .update(`${domain}:${id.toLowerCase()}`).digest()
  return {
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
