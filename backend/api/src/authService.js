import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import argon2 from 'argon2'
import { ApiError } from './errors.js'

const COOKIE_LOCAL = 'capim_admin_session'
const COOKIE_PRODUCTION = '__Host-capim_admin_session'
const CSRF_COOKIE = 'capim_admin_csrf'
const DUMMY_HASH_PROMISE = argon2.hash('local-3-dummy-password', {
  type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1,
})

function digest(value) {
  return createHash('sha256').update(value).digest()
}

function cookieValue(headers, name) {
  const cookie = headers.cookie
  if (typeof cookie !== 'string') return null
  for (const part of cookie.split(';')) {
    const [key, ...value] = part.trim().split('=')
    if (key === name) return value.join('=') || null
  }
  return null
}

function publicSession(row, csrfToken = null) {
  if (!row) return { authenticated: false, user: null, adminAccessContext: null }
  return {
    authenticated: true,
    user: { id: row.id, email: row.email },
    adminAccessContext: { isAdmin: row.role === 'admin', isActive: row.isActive, role: row.role },
    expiresAt: Number(row.expiresAt),
    ...(csrfToken ? { csrfToken } : {}),
  }
}

export function createLoginLimiter({ database, config }) {
  return {
    async allow(normalizedEmail) {
      const identifierBucket = createHmac('sha256', config.authAbuseHmacSecret)
        .update(normalizedEmail)
        .digest()
      const result = await database.query(
        'select api.preprod1_admin_login_rate_limit_take($1::bytea,$2::integer,$3::integer,$4::integer) as allowed',
        [identifierBucket, config.loginLimitGlobal, config.loginLimitPerEmail, config.loginWindowSeconds],
      )
      const allowed = result.rows?.[0]?.allowed
      if (typeof allowed !== 'boolean') throw new Error('Malformed login limiter result.')
      return allowed
    },
  }
}

export function createAuthService({ database, config, limiter = createLoginLimiter({ database, config }) }) {
  const cookieName = config.nodeEnv === 'production' ? COOKIE_PRODUCTION : COOKIE_LOCAL
  const sessionCookie = (token, maxAge) => [
    `${cookieName}=${token}`, 'Path=/', 'HttpOnly', 'SameSite=Strict',
    `Max-Age=${maxAge}`, ...(config.nodeEnv === 'production' ? ['Secure'] : []),
  ].join('; ')
  const csrfCookie = (token, maxAge) => [
    `${CSRF_COOKIE}=${token}`, 'Path=/', 'SameSite=Strict', `Max-Age=${maxAge}`,
    ...(config.nodeEnv === 'production' ? ['Secure'] : []),
  ].join('; ')
  const requireOrigin = (request) => {
    if (request.headers.origin !== config.appOrigin) {
      throw new ApiError('CSRF_INVALID', 'business', 403, 'A origem da solicitaÃ§Ã£o Ã© invÃ¡lida.')
    }
  }
  const resolve = async (request) => {
    const token = cookieValue(request.headers, cookieName)
    if (!token) return { token: null, row: null }
    const result = await database.query(
      'select api.local_admin_session_resolve($1::bytea,$2::integer) as session',
      [digest(token), config.sessionIdleSeconds],
    )
    return { token, row: result.rows?.[0]?.session ?? null }
  }
  const requireSessionCsrf = (request, row) => {
    const supplied = request.headers['x-csrf-token']
    const suppliedHash = typeof supplied === 'string' ? digest(supplied) : Buffer.alloc(0)
    const expected = Buffer.from(row.csrfHash, 'hex')
    if (suppliedHash.length !== expected.length || !timingSafeEqual(suppliedHash, expected)) {
      throw new ApiError('CSRF_INVALID', 'business', 403, 'Invalid CSRF token.')
    }
  }
  return {
    async authorize(request, { write = false } = {}) {
      if (write) requireOrigin(request)
      const { token, row } = await resolve(request)
      if (!row) {
        let code = 'AUTH_REQUIRED'
        if (token) {
          const result = await database.query('select api.local_admin_session_denial($1::bytea) as denial', [digest(token)])
          if (result.rows?.[0]?.denial === 'ACTIVE_ADMIN_REQUIRED') code = 'ACTIVE_ADMIN_REQUIRED'
        }
        throw new ApiError(code, 'business', code === 'ACTIVE_ADMIN_REQUIRED' ? 403 : 401,
          code === 'ACTIVE_ADMIN_REQUIRED' ? 'Administrador ativo obrigatorio.' : 'Autenticacao obrigatoria.')
      }
      if (write) requireSessionCsrf(request, row)
      return { actorId: row.id }
    },
    async login(request, reply) {
      requireOrigin(request)
      const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : ''
      const password = typeof request.body?.password === 'string' ? request.body.password : ''
      if (!email || !password) {
        throw new ApiError('INVALID_CREDENTIALS', 'business', 401, 'Credenciais invÃ¡lidas.')
      }
      let allowed
      try {
        allowed = await limiter.allow(email)
      } catch {
        throw new ApiError('AUTH_UNAVAILABLE', 'transport', 503, 'AutenticaÃƒÂ§ÃƒÂ£o temporariamente indisponÃƒÂ­vel.')
      }
      if (!allowed) throw new ApiError('AUTH_RATE_LIMITED', 'business', 429, 'Muitas tentativas. Tente novamente mais tarde.')
      const lookup = await database.query('select api.local_admin_login_lookup($1::text) as identity', [email])
      const identity = lookup.rows?.[0]?.identity ?? null
      const hash = identity?.passwordHash ?? await DUMMY_HASH_PROMISE
      const valid = await argon2.verify(hash, password).catch(() => false)
      if (!valid || !identity?.isActive) {
        throw new ApiError('INVALID_CREDENTIALS', 'business', 401, 'Credenciais invÃ¡lidas.')
      }
      const token = randomBytes(32).toString('base64url')
      const csrfToken = randomBytes(32).toString('base64url')
      const now = Date.now()
      const absolute = new Date(now + config.sessionAbsoluteSeconds * 1000)
      const idle = new Date(Math.min(absolute.getTime(), now + config.sessionIdleSeconds * 1000))
      const created = await database.query(
        'select api.local_admin_session_create($1::uuid,$2::bytea,$3::bytea,$4::timestamptz,$5::timestamptz) as created',
        [identity.id, digest(token), digest(csrfToken), idle, absolute],
      )
      if (created.rows?.[0]?.created !== true) throw new ApiError('ACTIVE_ADMIN_REQUIRED', 'business', 403, 'Administrador ativo obrigatÃ³rio.')
      reply.header('Set-Cookie', [
        sessionCookie(token, config.sessionAbsoluteSeconds),
        csrfCookie(csrfToken, config.sessionAbsoluteSeconds),
      ])
      return publicSession({ ...identity, role: 'admin', expiresAt: Math.floor(absolute.getTime() / 1000) }, csrfToken)
    },
    async recover(request) {
      const { row } = await resolve(request)
      return publicSession(row)
    },
    async logout(request, reply) {
      requireOrigin(request)
      const { token, row } = await resolve(request)
      if (token && row) {
        const supplied = request.headers['x-csrf-token']
        const suppliedHash = typeof supplied === 'string' ? digest(supplied) : Buffer.alloc(0)
        const expected = Buffer.from(row.csrfHash, 'hex')
        if (suppliedHash.length !== expected.length || !timingSafeEqual(suppliedHash, expected)) {
          throw new ApiError('CSRF_INVALID', 'business', 403, 'Token CSRF invÃ¡lido.')
        }
        await database.query('select api.local_admin_session_revoke($1::bytea)', [digest(token)])
      }
      reply.header('Set-Cookie', [sessionCookie('', 0), csrfCookie('', 0)])
      return { authenticated: false }
    },
  }
}

export { COOKIE_LOCAL, COOKIE_PRODUCTION, CSRF_COOKIE }
