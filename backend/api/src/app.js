import Fastify, { LogController } from 'fastify'
import cors from '@fastify/cors'
import { createCatalogRepository } from './catalogRepository.js'
import { createDatabase } from './database.js'
import { ApiError, errorEnvelope } from './errors.js'
import { createAuthService } from './authService.js'
import { createAdminCatalogService } from './adminCatalogService.js'
import { createTurnstileVerifier } from './turnstileVerifier.js'
import { createPublicOrderService } from './publicOrderService.js'
import { createAdminOrderService } from './adminOrderService.js'
import { createAnalyticsService } from './analyticsService.js'
import { createAdminAnalyticsService, adminAnalyticsSchema } from './adminAnalyticsService.js'

export async function buildApp(options) {
  const config = options.config
  const app = Fastify({
    logger: options.logger ?? {
      level: config.nodeEnv === 'production' ? 'info' : 'debug',
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    bodyLimit: 16 * 1024,
    requestTimeout: 10_000,
    connectionTimeout: 5_000,
    keepAliveTimeout: 5_000,
    logController: new LogController({ disableRequestLogging: true }),
  })
  const database = options.database ?? createDatabase(config, { logger: app.log })
  const catalogRepository = options.catalogRepository ?? createCatalogRepository(database)
  const authService = options.authService ?? createAuthService({ database, config })
  const adminCatalogService = options.adminCatalogService ?? createAdminCatalogService(database)
  const turnstileVerifier = options.turnstileVerifier ?? createTurnstileVerifier(config)
  const adminOrderService = options.adminOrderService ?? createAdminOrderService(database)
  const adminAnalyticsService = createAdminAnalyticsService(database)
  const analyticsService = createAnalyticsService({ database, config })
  const publicOrderService = options.publicOrderService ?? createPublicOrderService({ database, config, turnstileVerifier,
    analyticsService, logAnalytics: (event) => app.log.info({ event }, event) })

  await app.register(cors, {
    origin(origin, callback) {
      callback(null, origin === undefined || origin === config.appOrigin)
    },
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Accept', 'Content-Type', 'X-CSRF-Token'],
    credentials: true,
    strictPreflight: true,
  })

  app.addHook('onSend', async (request, reply, payload) => {
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Frame-Options', 'DENY')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    reply.header('Cross-Origin-Resource-Policy', 'same-origin')
    if (request.routeOptions?.url?.startsWith('/api/admin/')) {
      reply.header('Cache-Control', 'no-store')
    }
    return payload
  })

  app.addHook('onResponse', async (request, reply) => {
    if (request.routeOptions?.url?.startsWith('/api/analytics/')) return
    request.log.info({
      requestId: request.id,
      method: request.method,
      route: request.routeOptions?.url ?? 'unmatched',
      statusCode: reply.statusCode,
      durationMs: reply.elapsedTime,
    }, 'request completed')
  })

  app.get('/health', async () => ({ status: 'ok' }))

  app.get('/ready', async (_request, reply) => {
    try {
      await database.query('select 1 as ready')
      return { status: 'ready' }
    } catch {
      return reply.code(503).send({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          kind: 'transport',
          message: 'O serviço ainda não está pronto.',
        },
      })
    }
  })

  app.get('/api/catalog', async () => catalogRepository.loadCatalog())

  if (config.analyticsEnabled) {
    const analytics = createAnalyticsService({ database, config })
    app.post('/api/analytics/visit', {
      bodyLimit: 256,
      errorHandler(error, request, reply) {
        const status = error instanceof ApiError ? error.statusCode
          : error.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? 413 : 400
        const event = status === 503 ? 'analytics_dependency_failure' : 'analytics_invalid_payload'
        request.log.info({ event }, event)
        return reply.code(status).send({ error: { code: event.toUpperCase() } })
      },
    }, async (request, reply) => {
      await analytics.record(request.body)
      request.log.info({ event: 'analytics_visit_recorded' }, 'analytics_visit_recorded')
      return reply.code(204).send()
    })
    app.post('/api/analytics/checkout/start', {
      bodyLimit: 256,
      errorHandler(error, _request, reply) {
        const status = error instanceof ApiError ? error.statusCode
          : error.code === 'FST_ERR_CTP_BODY_TOO_LARGE' ? 413 : 400
        app.log.info({ event: 'analytics_checkout_start_failed' }, 'analytics_checkout_start_failed')
        return reply.code(status).send({ error: { code: 'ANALYTICS_CHECKOUT_START_FAILED' } })
      },
    }, async (request, reply) => {
      await analyticsService.startCheckout(request.body)
      app.log.info({ event: 'analytics_checkout_started' }, 'analytics_checkout_started')
      return reply.code(204).send()
    })
  }

  app.post('/api/orders', {
    schema: { body: { type: 'object', additionalProperties: false, required: ['order'], properties: {
      order: { type: 'object' }, challengeToken: { type: 'string', minLength: 1, maxLength: 2048 },
      checkoutAttemptId: {},
    } } },
  }, async (request) => publicOrderService.create(request.body))

  app.post('/api/admin/session', async (request, reply) => authService.login(request, reply))
  app.get('/api/admin/session', async (request) => authService.recover(request))
  app.delete('/api/admin/session', async (request, reply) => authService.logout(request, reply))

  const positiveInteger = { type: 'integer', minimum: 1 }
  const adminWrite = async (request) => authService.authorize(request, { write: true })
  app.get('/api/admin/analytics', { schema: { response: { 200: adminAnalyticsSchema } } }, async (request) => {
    const { actorId } = await authService.authorize(request)
    return adminAnalyticsService.read(actorId)
  })
  app.get('/api/admin/catalog', async (request) => {
    const { actorId } = await authService.authorize(request)
    return adminCatalogService.read(actorId)
  })
  app.post('/api/admin/categories', { schema: { body: { type: 'object', additionalProperties: false, required: ['name'], properties: { name: { type: 'string', minLength: 1, maxLength: 160 } } } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminCatalogService.createCategory(actorId, request.body.name)
  })
  app.post('/api/admin/products', { schema: { body: { type: 'object', additionalProperties: true } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminCatalogService.createProduct(actorId, request.body)
  })
  app.patch('/api/admin/products/:id', { schema: { params: { type: 'object', required: ['id'], properties: { id: positiveInteger } }, body: { type: 'object', additionalProperties: false, required: ['expectedVersion', 'patch'], properties: { expectedVersion: positiveInteger, patch: { type: 'object' } } } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminCatalogService.updateProduct(actorId, request.params.id, request.body.expectedVersion, request.body.patch)
  })
  app.post('/api/admin/products/:id/lifecycle', { schema: { params: { type: 'object', required: ['id'], properties: { id: positiveInteger } }, body: { type: 'object', additionalProperties: false, required: ['expectedVersion', 'action'], properties: { expectedVersion: positiveInteger, action: { type: 'string', enum: ['publish', 'deactivate', 'reactivate', 'archive'] } } } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminCatalogService.lifecycle(actorId, request.params.id, request.body.expectedVersion, request.body.action)
  })
  app.patch('/api/admin/products/:id/inventory', { schema: { params: { type: 'object', required: ['id'], properties: { id: positiveInteger } }, body: { type: 'object', additionalProperties: false, required: ['expectedVersion', 'trackingMode', 'availableQuantity'], properties: { expectedVersion: positiveInteger, trackingMode: { type: 'string', enum: ['tracked', 'untracked'] }, availableQuantity: { anyOf: [{ type: 'integer', minimum: 0, maximum: 2147483647 }, { type: 'null' }] } } } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminCatalogService.inventory(actorId, request.params.id, request.body.expectedVersion, request.body.trackingMode, request.body.availableQuantity)
  })
  app.get('/api/admin/orders', { schema: { querystring: { type: 'object', additionalProperties: false, properties: {
    status: { type: 'string', enum: ['pending','confirmed','cancelled','completed'] }, limit: { type: 'integer', minimum: 1, maximum: 100 }, offset: { type: 'integer', minimum: 0 },
    view: { type: 'string', enum: ['all','active','history'] }, dateFrom: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' }, dateTo: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
  } } } }, async (request) => {
    const { actorId } = await authService.authorize(request)
    return adminOrderService.list(actorId, { status: request.query.status ?? null, limit: request.query.limit ?? 25, offset: request.query.offset ?? 0, view: request.query.view ?? 'active', dateFrom: request.query.dateFrom ?? null, dateTo: request.query.dateTo ?? null })
  })
  app.get('/api/admin/orders/:id', { schema: { params: { type: 'object', required: ['id'], properties: { id: positiveInteger } } } }, async (request) => {
    const { actorId } = await authService.authorize(request)
    return adminOrderService.detail(actorId, request.params.id)
  })
  app.post('/api/admin/orders/:id/lifecycle', { schema: { params: { type: 'object', required: ['id'], properties: { id: positiveInteger } }, body: { type: 'object', additionalProperties: false, required: ['expectedVersion','action'], properties: { expectedVersion: positiveInteger, action: { type: 'string', enum: ['confirm','cancel','complete'] } } } } }, async (request) => {
    const { actorId } = await adminWrite(request)
    return adminOrderService.transition(actorId, request.params.id, request.body.expectedVersion, request.body.action)
  })

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: { code: 'ROUTE_NOT_FOUND', kind: 'business', message: 'Rota não encontrada.' },
    })
  })

  app.setErrorHandler(async (error, request, reply) => {
    const normalized = error?.validation
      ? new ApiError('INVALID_REQUEST', 'business', 400, 'A solicitaÃƒÂ§ÃƒÂ£o ÃƒÂ© invÃƒÂ¡lida.')
      : error instanceof ApiError
      ? error
      : new ApiError('INTERNAL_API_ERROR', 'unexpected', 500, 'Não foi possível concluir a solicitação.')
    request.log.error({
      requestId: request.id,
      route: request.routeOptions?.url ?? 'unmatched',
      code: normalized.code,
      kind: normalized.kind,
    }, 'request failed')
    const response = errorEnvelope(normalized)
    return reply.code(response.statusCode).send(response.body)
  })

  app.addHook('onClose', async () => {
    await database.end()
  })

  return app
}
