import Fastify, { LogController } from 'fastify'
import cors from '@fastify/cors'
import { createCatalogRepository } from './catalogRepository.js'
import { createDatabase } from './database.js'
import { ApiError, errorEnvelope } from './errors.js'
import { createAuthService } from './authService.js'

export async function buildApp(options) {
  const config = options.config
  const database = options.database ?? createDatabase(config)
  const catalogRepository = options.catalogRepository ?? createCatalogRepository(database)
  const authService = options.authService ?? createAuthService({ database, config })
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

  await app.register(cors, {
    origin(origin, callback) {
      callback(null, origin === undefined || origin === config.appOrigin)
    },
    methods: ['GET', 'HEAD', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Accept', 'Content-Type', 'X-CSRF-Token'],
    credentials: true,
    strictPreflight: true,
  })

  app.addHook('onResponse', async (request, reply) => {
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

  app.post('/api/admin/session', async (request, reply) => authService.login(request, reply))
  app.get('/api/admin/session', async (request) => authService.recover(request))
  app.delete('/api/admin/session', async (request, reply) => authService.logout(request, reply))

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      error: { code: 'ROUTE_NOT_FOUND', kind: 'business', message: 'Rota não encontrada.' },
    })
  })

  app.setErrorHandler(async (error, request, reply) => {
    const normalized = error instanceof ApiError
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
