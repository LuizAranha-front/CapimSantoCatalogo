import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiConfigError, loadApiConfig } from '../../src/config.js'

const valid = {
  DATABASE_URL: 'postgresql://catalog_api_local:secret@127.0.0.1:55432/capim_santo_local',
  API_HOST: '127.0.0.1',
  API_PORT: '3100',
  APP_ORIGIN: 'http://127.0.0.1:5173',
}

test('config parses explicit safe values and timeout defaults', () => {
  const config = loadApiConfig(valid)
  assert.equal(config.port, 3100)
  assert.equal(config.appOrigin, valid.APP_ORIGIN)
  assert.equal(config.dbConnectionTimeoutMs, 2000)
  assert.equal(config.dbStatementTimeoutMs, 3000)
})

test('config rejects missing DB URL and origin with path', () => {
  assert.throws(() => loadApiConfig({ ...valid, DATABASE_URL: '' }), ApiConfigError)
  assert.throws(() => loadApiConfig({ ...valid, APP_ORIGIN: 'http://localhost:5173/path' }), ApiConfigError)
})

test('config rejects unsafe production origin and inconsistent session lifetime', () => {
  assert.throws(() => loadApiConfig({ ...valid, NODE_ENV: 'production' }), /HTTPS/)
  assert.throws(() => loadApiConfig({ ...valid, SESSION_IDLE_SECONDS: '301', SESSION_ABSOLUTE_SECONDS: '300' }), /cannot exceed/)
  assert.equal(loadApiConfig({ ...valid, NODE_ENV: 'production', APP_ORIGIN: 'https://catalog.example' }).nodeEnv, 'production')
})
