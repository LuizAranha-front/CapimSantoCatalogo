export class ApiConfigError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'ApiConfigError'
    this.code = code
  }
}

function required(env, name) {
  const value = env?.[name]
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiConfigError(`MISSING_${name}`, `${name} is required.`)
  }
  return value.trim()
}

function positiveInteger(env, name, fallback) {
  const value = env?.[name]
  if (value === undefined || value === '') return fallback
  const number = Number(value)
  if (!Number.isSafeInteger(number) || number <= 0) {
    throw new ApiConfigError(`INVALID_${name}`, `${name} must be a positive integer.`)
  }
  return number
}

function boundedInteger(env, name, fallback, minimum, maximum) {
  const value = positiveInteger(env, name, fallback)
  if (value < minimum || value > maximum) {
    throw new ApiConfigError(`INVALID_${name}`, `${name} is outside the allowed range.`)
  }
  return value
}

function boolean(env, name, fallback) {
  const value = env?.[name]
  if (value === undefined || value === '') return fallback
  if (value === 'true') return true
  if (value === 'false') return false
  throw new ApiConfigError(`INVALID_${name}`, `${name} must be true or false.`)
}

const TURNSTILE_TEST_SECRET_KEYS = new Set([
  '1x0000000000000000000000000000000AA',
  '2x0000000000000000000000000000000AA',
  '3x0000000000000000000000000000000AA',
])

function httpOrigin(value) {
  let url
  try { url = new URL(value) } catch { throw new ApiConfigError('INVALID_APP_ORIGIN', 'APP_ORIGIN is invalid.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new ApiConfigError('INVALID_APP_ORIGIN', 'APP_ORIGIN must be an HTTP origin.')
  }
  return url.origin
}

function databaseUrl(value) {
  let url
  try { url = new URL(value) } catch { throw new ApiConfigError('INVALID_DATABASE_URL', 'DATABASE_URL is invalid.') }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || !url.username || !url.pathname.slice(1)) {
    throw new ApiConfigError('INVALID_DATABASE_URL', 'DATABASE_URL must identify PostgreSQL credentials and database.')
  }
  return value
}

export function loadApiConfig(env = process.env) {
  const config = {
    analyticsEnabled: boolean(env, 'ANALYTICS_ENABLED', false),
    databaseUrl: databaseUrl(required(env, 'DATABASE_URL')),
    host: required(env, 'API_HOST'),
    port: positiveInteger(env, 'API_PORT', 3100),
    appOrigin: httpOrigin(required(env, 'APP_ORIGIN')),
    nodeEnv: env.NODE_ENV === 'production' ? 'production' : 'development',
    dbConnectionTimeoutMs: positiveInteger(env, 'DB_CONNECTION_TIMEOUT_MS', 2000),
    dbStatementTimeoutMs: positiveInteger(env, 'DB_STATEMENT_TIMEOUT_MS', 3000),
    sessionAbsoluteSeconds: boundedInteger(env, 'SESSION_ABSOLUTE_SECONDS', 28_800, 300, 604_800),
    sessionIdleSeconds: boundedInteger(env, 'SESSION_IDLE_SECONDS', 1_800, 60, 86_400),
    loginLimitPerEmail: boundedInteger(env, 'LOGIN_LIMIT_PER_EMAIL', 5, 1, 100),
    loginLimitGlobal: boundedInteger(env, 'LOGIN_LIMIT_GLOBAL', 50, 1, 10_000),
    loginWindowSeconds: boundedInteger(env, 'LOGIN_WINDOW_SECONDS', 900, 10, 86_400),
    authAbuseHmacSecret: required(env, 'AUTH_ABUSE_HMAC_SECRET'),
    turnstileSecretKey: required(env, 'TURNSTILE_SECRET_KEY'),
    turnstileExpectedHostname: required(env, 'TURNSTILE_EXPECTED_HOSTNAME'),
    turnstileExpectedAction: required(env, 'TURNSTILE_EXPECTED_ACTION'),
    turnstileTimeoutMs: boundedInteger(env, 'TURNSTILE_TIMEOUT_MS', 5000, 100, 15_000),
    turnstileTestMode: boolean(env, 'TURNSTILE_TEST_MODE', false),
    orderAbuseHmacSecret: required(env, 'ORDER_ABUSE_HMAC_SECRET'),
    orderLimitGlobal: boundedInteger(env, 'ORDER_LIMIT_GLOBAL', 50, 1, 10_000),
    orderLimitPerPhone: boundedInteger(env, 'ORDER_LIMIT_PER_PHONE', 5, 1, 1000),
    orderLimitWindowSeconds: boundedInteger(env, 'ORDER_LIMIT_WINDOW_SECONDS', 900, 10, 86_400),
  }
  if (config.analyticsEnabled) {
    config.analyticsHmacSecret = required(env, 'ANALYTICS_HMAC_SECRET')
    if (config.analyticsHmacSecret.length < 32) {
      throw new ApiConfigError('INVALID_ANALYTICS_HMAC_SECRET', 'ANALYTICS_HMAC_SECRET must contain at least 32 characters.')
    }
    const databasePassword = decodeURIComponent(new URL(config.databaseUrl).password)
    if ([config.authAbuseHmacSecret, config.orderAbuseHmacSecret, config.turnstileSecretKey, databasePassword].includes(config.analyticsHmacSecret)) {
      throw new ApiConfigError('REUSED_ANALYTICS_HMAC_SECRET', 'ANALYTICS_HMAC_SECRET must be dedicated to analytics.')
    }
  }
  if (config.sessionIdleSeconds > config.sessionAbsoluteSeconds) {
    throw new ApiConfigError('INVALID_SESSION_LIFETIME', 'SESSION_IDLE_SECONDS cannot exceed SESSION_ABSOLUTE_SECONDS.')
  }
  if (config.orderAbuseHmacSecret.length < 32) {
    throw new ApiConfigError('INVALID_ORDER_ABUSE_HMAC_SECRET', 'ORDER_ABUSE_HMAC_SECRET must contain at least 32 characters.')
  }
  if (config.authAbuseHmacSecret.length < 32) {
    throw new ApiConfigError('INVALID_AUTH_ABUSE_HMAC_SECRET', 'AUTH_ABUSE_HMAC_SECRET must contain at least 32 characters.')
  }
  if ([config.orderAbuseHmacSecret, config.turnstileSecretKey].includes(config.authAbuseHmacSecret)) {
    throw new ApiConfigError('REUSED_AUTH_ABUSE_HMAC_SECRET', 'AUTH_ABUSE_HMAC_SECRET must be dedicated to authentication abuse protection.')
  }
  if (config.nodeEnv === 'production' && !config.appOrigin.startsWith('https://')) {
    throw new ApiConfigError('INSECURE_APP_ORIGIN', 'Production APP_ORIGIN must use HTTPS.')
  }
  if (config.nodeEnv === 'production' && config.turnstileTestMode) {
    throw new ApiConfigError('TURNSTILE_TEST_MODE_FORBIDDEN', 'TURNSTILE_TEST_MODE cannot be enabled in production.')
  }
  if (config.nodeEnv === 'production' && TURNSTILE_TEST_SECRET_KEYS.has(config.turnstileSecretKey)) {
    throw new ApiConfigError('TURNSTILE_TEST_SECRET_FORBIDDEN', 'Official Turnstile test secrets cannot be used in production.')
  }
  if (config.turnstileTestMode && !TURNSTILE_TEST_SECRET_KEYS.has(config.turnstileSecretKey)) {
    throw new ApiConfigError('INVALID_TURNSTILE_TEST_SECRET', 'TURNSTILE_TEST_MODE requires an official Turnstile test secret.')
  }
  return Object.freeze(config)
}
