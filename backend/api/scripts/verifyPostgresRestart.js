// Operational opt-in: stops ONLY the named local PostgreSQL container twice.
// Run in the terminal holding the existing auth/order/analytics environment.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { buildApp } from '../src/app.js'
import { loadApiConfig } from '../src/config.js'
import { createDatabase } from '../src/database.js'

const container = 'capim-santo-local-postgres-postgres-1'
assert.ok(process.argv.includes('--confirm-local-restart'), 'Explicit --confirm-local-restart required')
const config = loadApiConfig()
const target = new URL(config.databaseUrl)
assert.equal(target.hostname, '127.0.0.1')
assert.equal(target.port, '55432')
assert.equal(target.pathname, '/capim_santo_local')
assert.equal(config.analyticsEnabled, true, 'Use the existing analytics-enabled environment')
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', timeout: 60_000 })
const info = JSON.parse(docker('inspect', container))[0]
assert.ok(info.NetworkSettings.Ports['5432/tcp'].some(p => p.HostIp === '127.0.0.1' && p.HostPort === '55432'))
const evidence = { phase: 'PRE-PROD-5.7', pid: process.pid, container,
  target: '127.0.0.1:55432/capim_santo_local', cycles: [], backgroundErrors: 0 }
// Never serialize pg errors, clients, configuration or credentials.
const database = createDatabase(config, { logger: { warn() { evidence.backgroundErrors++ } } })
const app = await buildApp({ config, database, logger: false })
let stopped = false
try {
  docker('start', container)
  await app.listen({ host: '127.0.0.1', port: 0 })
  const base = `http://127.0.0.1:${app.server.address().port}`
  const request = async path => {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(10_000) })
    const body = await response.json()
    return { status: response.status, code: body.error?.code }
  }
  const ready = async () => {
    for (let attempt = 0; attempt < 30; attempt++) {
      if ((await request('/ready')).status === 200) return
      await delay(1000)
    }
    throw new Error('Database recovery deadline exceeded')
  }
  const sample = async () => ({ health: await request('/health'), ready: await request('/ready'),
    catalog: await request('/api/catalog'), pid: process.pid })
  await ready()
  const identity = await database.query('select current_database() as database, current_user as role')
  assert.equal(identity.rows[0].database, 'capim_santo_local')
  evidence.databaseIdentity = identity.rows[0]
  for (let cycle = 1; cycle <= 2; cycle++) {
    const before = await sample()
    assert.deepEqual([before.health.status, before.ready.status, before.catalog.status], [200, 200, 200])
    const errorsBefore = evidence.backgroundErrors
    stopped = true
    docker('stop', '--time', '10', container)
    await delay(250)
    const outage = await sample()
    assert.deepEqual([outage.health.status, outage.ready.status, outage.catalog.status], [200, 503, 503])
    assert.equal(outage.ready.code, 'DATABASE_UNAVAILABLE')
    assert.equal(outage.catalog.code, 'DATABASE_UNAVAILABLE')
    assert.ok(evidence.backgroundErrors > errorsBefore, 'Must exercise a real idle pool error')
    docker('start', container)
    stopped = false
    await ready()
    const recovered = await sample()
    assert.deepEqual([recovered.health.status, recovered.ready.status, recovered.catalog.status], [200, 200, 200])
    assert.equal(recovered.pid, evidence.pid)
    evidence.cycles.push({ cycle, before, outage, recovered })
    console.log(JSON.stringify({ cycle, pid: process.pid, health: '200 -> 200 -> 200',
      ready: '200 -> 503 -> 200', catalog: '200 -> 503 -> 200' }))
  }
  const infrastructure = await database.query(`select
    to_regprocedure('api.admin_analytics_summary(uuid)') is not null as admin_analytics,
    to_regprocedure('api.start_analytics_checkout(bytea,bytea,bytea)') is not null as checkout_analytics,
    exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='api' and p.proname='create_order') as orders`)
  assert.ok(Object.values(infrastructure.rows[0]).every(Boolean))
  evidence.infrastructure = infrastructure.rows[0]
  assert.equal((await request('/api/admin/analytics')).status, 401)
  evidence.adminAnonymousDenied = true
} finally {
  try { if (stopped) docker('start', container) } finally { await app.close() }
}
evidence.shutdown = 'pool closed through app.close'
evidence.result = 'PASS'
console.log(JSON.stringify(evidence, null, 2))
