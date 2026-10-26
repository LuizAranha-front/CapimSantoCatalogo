import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { createDatabase } from '../../src/database.js'
import { buildApp } from '../../src/app.js'

const config = { databaseUrl: 'postgresql://unused:unused@127.0.0.1:1/unused',
  appOrigin: 'http://127.0.0.1:5173', dbConnectionTimeoutMs: 20, dbStatementTimeoutMs: 20 }

function fixture() {
  let pool
  const logs = []
  class Pool extends EventEmitter {
    constructor() { super(); pool = this; this.available = true; this.ended = 0; this.queries = 0 }
    async query() {
      this.queries++
      if (!this.available) throw new Error('secret connection details')
      return { rowCount: 1, rows: [{ categories: [], products: [] }] }
    }
    async end() { this.ended++ }
  }
  const database = createDatabase(config, { Pool, logger: { warn: (...args) => logs.push(args) } })
  return { database, pool, logs }
}

test('background pool errors are handled once and log only a fixed safe event', async () => {
  const { database, pool, logs } = fixture()
  try {
    for (let cycle = 0; cycle < 3; cycle++) {
      assert.equal(pool.listenerCount('error'), 1)
      assert.doesNotThrow(() => pool.emit('error', new Error('password PII SQL'), { password: 'secret' }))
      await database.query('select 1')
    }
    assert.equal(logs.length, 3)
    assert.deepEqual(logs[0], [{ event: 'database_pool_connection_error' }, 'database_pool_connection_error'])
    assert.doesNotMatch(JSON.stringify(logs), /password|PII|SQL|secret/)
    assert.equal(pool.queries, 3)
  } finally { await database.end() }
  assert.equal(pool.ended, 1)
})

test('same app survives repeated outages with truthful health/readiness/catalog and closes pool', async () => {
  const { database, pool } = fixture()
  const app = await buildApp({ config, database, logger: false })
  try {
    assert.equal((await app.inject('/ready')).statusCode, 200)
    for (let cycle = 0; cycle < 2; cycle++) {
      pool.available = false
      pool.emit('error', new Error('secret connection details'))
      const before = pool.queries
      assert.equal((await app.inject('/health')).statusCode, 200)
      assert.equal(pool.queries, before)
      for (const path of ['/ready', '/api/catalog']) {
        const response = await app.inject(path)
        assert.equal(response.statusCode, 503)
        assert.equal(response.json().error.code, 'DATABASE_UNAVAILABLE')
        assert.doesNotMatch(response.body, /secret connection/)
      }
      pool.available = true
      assert.equal((await app.inject('/ready')).statusCode, 200)
      assert.equal((await app.inject('/api/catalog')).statusCode, 200)
      assert.equal(pool.listenerCount('error'), 1)
    }
  } finally { await app.close() }
  assert.equal(pool.ended, 1)
})

test('query rejection propagates unchanged and does not produce background retries', async () => {
  const { database, pool, logs } = fixture()
  try {
    pool.available = false
    await assert.rejects(database.query('select 1'), /secret connection details/)
    assert.equal(pool.queries, 1)
    assert.equal(logs.length, 0)
  } finally { await database.end() }
})
