import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiConfigError, loadApiConfig } from '../../src/config.js'

const valid = {
  DATABASE_URL: 'postgresql://catalog_api_local:secret@127.0.0.1:55432/capim_santo_local',
  API_HOST: '127.0.0.1',
  API_PORT: '3100',
  APP_ORIGIN: 'http://127.0.0.1:5173',
  TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
  TURNSTILE_EXPECTED_HOSTNAME: '127.0.0.1',
  TURNSTILE_EXPECTED_ACTION: 'checkout',
  ORDER_ABUSE_HMAC_SECRET: 'local-test-secret-with-32-characters-minimum',
  AUTH_ABUSE_HMAC_SECRET: 'different-auth-secret-with-32-characters-minimum',
}

test('analytics defaults disabled; enabled requires dedicated server-only secret including production', () => {
  assert.equal(loadApiConfig(valid).analyticsEnabled, false)
  const enabled = { ...valid, ANALYTICS_ENABLED: 'true', ANALYTICS_HMAC_SECRET: 'artificial-analytics-test-secret-123456789' }
  assert.equal(loadApiConfig(enabled).analyticsEnabled, true)
  assert.throws(() => loadApiConfig({ ...enabled, ANALYTICS_HMAC_SECRET: '' }), /ANALYTICS_HMAC_SECRET/)
  assert.throws(() => loadApiConfig({ ...enabled, ANALYTICS_HMAC_SECRET: 'short' }), /at least 32/)
  for (const secret of [valid.AUTH_ABUSE_HMAC_SECRET, valid.ORDER_ABUSE_HMAC_SECRET, valid.TURNSTILE_SECRET_KEY]) {
    assert.throws(() => loadApiConfig({ ...enabled, ANALYTICS_HMAC_SECRET: secret }), /dedicated/)
  }
  assert.throws(() => loadApiConfig({ ...enabled, DATABASE_URL: `postgresql://local:${enabled.ANALYTICS_HMAC_SECRET}@localhost/local` }), /dedicated/)
  assert.throws(() => loadApiConfig({ ...enabled, NODE_ENV: 'production', APP_ORIGIN: 'https://example.test', ANALYTICS_HMAC_SECRET: '' }), /ANALYTICS_HMAC_SECRET/)
  assert.throws(() => loadApiConfig({ ...enabled, ANALYTICS_HMAC_SECRET: '', VITE_ANALYTICS_SECRET: enabled.ANALYTICS_HMAC_SECRET }), /ANALYTICS_HMAC_SECRET/)
})

test('config parses explicit safe values and timeout defaults', () => {
  const config = loadApiConfig(valid)
  assert.equal(config.port, 3100)
  assert.equal(config.appOrigin, valid.APP_ORIGIN)
  assert.equal(config.dbConnectionTimeoutMs, 2000)
  assert.equal(config.dbStatementTimeoutMs, 3000)
  assert.equal(config.orderLimitPerPhone, 5)
  assert.equal(config.turnstileTestMode, false)
})

test('config fails closed without provider or HMAC secrets', () => {
  assert.throws(() => loadApiConfig({ ...valid, TURNSTILE_SECRET_KEY: '' }), /TURNSTILE_SECRET_KEY/)
  assert.throws(() => loadApiConfig({ ...valid, ORDER_ABUSE_HMAC_SECRET: 'short' }), /at least 32/)
  assert.throws(() => loadApiConfig({ ...valid, AUTH_ABUSE_HMAC_SECRET: '' }), /AUTH_ABUSE_HMAC_SECRET/)
  assert.throws(() => loadApiConfig({ ...valid, AUTH_ABUSE_HMAC_SECRET: 'short' }), /at least 32/)
  assert.throws(() => loadApiConfig({ ...valid, AUTH_ABUSE_HMAC_SECRET: valid.ORDER_ABUSE_HMAC_SECRET }), /dedicated/)
  assert.throws(() => loadApiConfig({ ...valid, AUTH_ABUSE_HMAC_SECRET: valid.TURNSTILE_SECRET_KEY }), /dedicated/)
  assert.throws(() => loadApiConfig({ ...valid, AUTH_ABUSE_HMAC_SECRET: '', VITE_AUTH_ABUSE_HMAC_SECRET: valid.AUTH_ABUSE_HMAC_SECRET }), /AUTH_ABUSE_HMAC_SECRET/)
})

test('config rejects missing DB URL and origin with path', () => {
  assert.throws(() => loadApiConfig({ ...valid, DATABASE_URL: '' }), ApiConfigError)
  assert.throws(() => loadApiConfig({ ...valid, APP_ORIGIN: 'http://localhost:5173/path' }), ApiConfigError)
  assert.throws(() => loadApiConfig({ ...valid, APP_ORIGIN: '*' }), ApiConfigError)
})

test('config rejects unsafe production origin and inconsistent session lifetime', () => {
  assert.throws(() => loadApiConfig({ ...valid, NODE_ENV: 'production' }), /HTTPS/)
  assert.throws(() => loadApiConfig({ ...valid, SESSION_IDLE_SECONDS: '301', SESSION_ABSOLUTE_SECONDS: '300' }), /cannot exceed/)
  assert.equal(loadApiConfig({ ...valid, NODE_ENV: 'production', APP_ORIGIN: 'https://catalog.example', TURNSTILE_SECRET_KEY: 'production-secret-placeholder' }).nodeEnv, 'production')
})

test('config permits explicit Turnstile test mode only outside production with an official test secret', () => {
  assert.equal(loadApiConfig({ ...valid, TURNSTILE_TEST_MODE: 'true' }).turnstileTestMode, true)
  assert.throws(() => loadApiConfig({ ...valid, TURNSTILE_TEST_MODE: 'yes' }), /must be true or false/)
  assert.throws(() => loadApiConfig({ ...valid, TURNSTILE_TEST_MODE: 'true', TURNSTILE_SECRET_KEY: 'not-an-official-test-secret' }), /official Turnstile test secret/)
  assert.throws(() => loadApiConfig({ ...valid, NODE_ENV: 'production', APP_ORIGIN: 'https://catalog.example', TURNSTILE_TEST_MODE: 'true' }), /cannot be enabled in production/)
})

test('config rejects official Turnstile test secrets in production even when test mode is disabled', () => {
  assert.throws(() => loadApiConfig({ ...valid, NODE_ENV: 'production', APP_ORIGIN: 'https://catalog.example' }), /test secrets cannot be used in production/)
})
