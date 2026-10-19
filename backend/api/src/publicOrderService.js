import { createHmac } from 'node:crypto'
import { ApiError } from './errors.js'

const DOMAIN_STATUS = {
  IDEMPOTENCY_KEY_REUSED: 409,
  INVALID_PAYLOAD: 400,
  INVALID_CUSTOMER: 400,
  INVALID_FULFILLMENT: 400,
  INVALID_ITEM: 400,
  UNKNOWN_FIELDS: 400,
  ORDER_LIMIT_EXCEEDED: 400,
  PRODUCT_NOT_FOUND: 400,
  PRODUCT_NOT_PUBLIC: 400,
  PRODUCT_UNAVAILABLE: 400,
  SALE_TYPE_MISMATCH: 400,
  INVALID_INVENTORY: 400,
  INSUFFICIENT_STOCK: 400,
}

function dbError(error) {
  const code = DOMAIN_STATUS[error?.message]
  if (code) return new ApiError(error.message, 'business', code, 'NÃ£o foi possÃ­vel criar o pedido com os dados informados.')
  return new ApiError('ORDER_DATABASE_UNAVAILABLE', 'transport', 503, 'O serviÃ§o de pedidos estÃ¡ temporariamente indisponÃ­vel.')
}

export function createPublicOrderService({ database, config, turnstileVerifier, analyticsService, logAnalytics = () => {} }) {
  return {
    async create({ order, challengeToken, checkoutAttemptId }) {
      await turnstileVerifier.verify(challengeToken)
      let canonicalPhone
      try {
        const canonical = await database.query('select api.local5_canonical_phone($1) as phone', [order?.customer?.phone])
        canonicalPhone = canonical.rows[0]?.phone
      } catch (error) { throw dbError(error) }

      const bucket = createHmac('sha256', config.orderAbuseHmacSecret).update(canonicalPhone).digest()
      try {
        const result = await database.query(
          'select api.local5_create_order($1::jsonb, $2::bytea, $3, $4, $5) as result',
          [order, bucket, config.orderLimitGlobal, config.orderLimitPerPhone, config.orderLimitWindowSeconds],
        )
        const envelope = result.rows[0]?.result
        if (!envelope || typeof envelope.rateLimited !== 'boolean') {
          throw new ApiError('MALFORMED_ORDER_RESULT', 'unexpected', 500, 'NÃ£o foi possÃ­vel criar o pedido.')
        }
        if (envelope.rateLimited) {
          throw new ApiError('ORDER_RATE_LIMITED', 'business', 429, 'Recebemos vÃ¡rias solicitaÃ§Ãµes em pouco tempo. Aguarde alguns minutos e tente novamente.')
        }
        // Never attach analytics metadata to commercial SQL or replay a conversion
        // against a different attempt. Completion failure cannot change order success.
        if (envelope.replay === false && analyticsService && checkoutAttemptId !== undefined) {
          try {
            const completed = await analyticsService.completeCheckout(checkoutAttemptId)
            if (completed) logAnalytics('analytics_checkout_completed')
          } catch {
            try { logAnalytics('analytics_checkout_completion_failed') } catch { /* logging is noncritical */ }
          }
        }
        return envelope.order
      } catch (error) {
        if (error instanceof ApiError) throw error
        throw dbError(error)
      }
    },
  }
}
