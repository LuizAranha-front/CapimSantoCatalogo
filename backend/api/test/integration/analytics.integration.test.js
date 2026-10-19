import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID, createHmac } from 'node:crypto'
import pg from 'pg'
import { buildApp } from '../../src/app.js'
import { loadApiConfig } from '../../src/config.js'

test('real PostgreSQL analytics: concurrent duplicate writes, 3 visits/2 visitors and private boundary', async (t) => {
  if (!process.env.TEST_DATABASE_URL) return t.skip('TEST_DATABASE_URL is required')
  const config = loadApiConfig({ ...process.env, ANALYTICS_ENABLED: 'true',
    ANALYTICS_HMAC_SECRET: 'artificial-integration-analytics-secret-123456' })
  const owner = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, max: 1 })
  const visitorA = randomUUID(), visitorB = randomUUID()
  const visits = [randomUUID(), randomUUID(), randomUUID()]
  const digest = (domain, id) => createHmac('sha256', config.analyticsHmacSecret).update(`${domain}:${id}`).digest()
  const hashes = visits.map((id) => digest('visit', id))
  const app = await buildApp({ config, logger: false })
  try {
    const started = await owner.query('select clock_timestamp() as time')
    const post = (visitorId, visitId) => app.inject({ method: 'POST', url: '/api/analytics/visit', payload: { visitorId, visitId } })
    const duplicates = await Promise.all(Array.from({ length: 12 }, () => post(visitorA, visits[0])))
    assert.ok(duplicates.every((response) => response.statusCode === 204))
    assert.equal((await post(visitorA, visits[1])).statusCode, 204)
    assert.equal((await post(visitorB, visits[2])).statusCode, 204)
    const result = await owner.query('select * from private.analytics_visits where visit_hash = any($1::bytea[])', [hashes])
    assert.equal(result.rowCount, 3)
    assert.equal(new Set(result.rows.map((row) => row.visitor_hash.toString('hex'))).size, 2)
    for (const row of result.rows) {
      assert.ok(row.started_at >= started.rows[0].time)
      assert.equal(row.visitor_hash.length, 32)
      assert.equal(row.visit_hash.length, 32)
      assert.deepEqual(row.started_at, row.created_at)
    }
    for (const raw of [visitorA, visitorB, ...visits]) assert.ok(!JSON.stringify(result.rows).includes(raw))
    const runtime = new pg.Pool({ connectionString: config.databaseUrl, max: 1 })
    try {
      for (const sql of ['select * from private.analytics_visits', 'delete from private.analytics_visits where false',
        'update private.analytics_visits set started_at=now() where false', 'insert into private.analytics_visits default values']) {
        await assert.rejects(runtime.query(sql), /permission denied/)
      }
    } finally { await runtime.end() }
  } finally {
    await app.close()
    await owner.query('delete from private.analytics_visits where visit_hash = any($1::bytea[])', [hashes])
    await owner.end()
  }
})
