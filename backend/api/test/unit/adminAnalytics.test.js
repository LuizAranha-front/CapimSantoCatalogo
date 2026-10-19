import test from 'node:test'
import assert from 'node:assert/strict'
import { buildApp } from '../../src/app.js'
import { projectAdminAnalytics } from '../../src/adminAnalyticsService.js'
import { ApiError } from '../../src/errors.js'

const snapshot = () => ({ timezone: 'America/Fortaleza', generatedAt: '2026-10-19T15:00:00Z', periods:
  Object.fromEntries(['today','last7Days','last30Days'].map(k => [k, {
    from: '2026-10-19T03:00:00Z', to: '2026-10-19T15:00:00Z',
    traffic: { visits: 3, uniqueVisitors: 2 }, checkout: { started: 5, inProgress: 1, abandoned: 1, completed: 3,
      terminalConversionRate: .75, terminalAbandonmentRate: .25 },
  }])) })
const config = { appOrigin: 'http://localhost:5173', analyticsEnabled: false }

test('admin aggregate requires auth before querying analytics, with no-store headers', async t => {
  let queries = 0
  const app = await buildApp({ config, logger: false, database: { async query() { queries++; }, async end() {} },
    authService: { async authorize() { throw new ApiError('AUTH_REQUIRED','business',401,'Required') } } })
  t.after(() => app.close())
  const response = await app.inject('/api/admin/analytics')
  assert.equal(response.statusCode,401)
  assert.equal(response.headers['cache-control'],'no-store')
  assert.equal(queries,0)
  assert.equal((await app.inject('/api/analytics/summary')).statusCode,404)
})

test('authenticated aggregate uses session actor, schema, allowlist and safe logging', async t => {
  const logs = [], calls = []
  const data = snapshot()
  data.visitor_hash = 'secret-hash'
  data.periods.today.traffic.phone = 'secret-phone'
  const app = await buildApp({ config, logger: { stream: { write: s => logs.push(s) } },
    authService: { async authorize() { return { actorId: 'session-actor' } } },
    database: { async query(...args) { calls.push(args); return { rows: [{ result: data }] } }, async end() {} } })
  t.after(() => app.close())
  const response = await app.inject('/api/admin/analytics?actorId=attacker&now=1900-01-01')
  assert.equal(response.statusCode,200)
  assert.deepEqual(response.json(),snapshot())
  assert.deepEqual(calls, [['select api.admin_analytics_summary($1::uuid) as result',['session-actor']]])
  assert.equal(response.headers['cache-control'],'no-store')
  assert.equal(response.headers['x-content-type-options'],'nosniff')
  assert.doesNotMatch(response.body + logs.join(''), /secret-hash|secret-phone|attacker|session-actor/)
})

test('aggregate dependency failures, inactive actors and invalid DB responses fail safely', async t => {
  for (const [failure,status] of [['private secret database failure',503],['ACTIVE_ADMIN_REQUIRED',403],['malformed',503]]) {
    const app = await buildApp({ config, logger:false, authService: { async authorize() { return { actorId:'actor' } } },
      database: { async query() { if(failure==='malformed') return {rows:[{result:{phone:'secret'}}]}; throw Error(failure) }, async end() {} } })
    t.after(() => app.close())
    const response = await app.inject('/api/admin/analytics')
    assert.equal(response.statusCode,status)
    assert.doesNotMatch(response.body,/secret|phone|private/)
    assert.equal((await app.inject('/health')).statusCode,200)
  }
})

test('aggregate contract rejects unsafe counts, mismatched totals/rates and invalid dates', () => {
  for (const mutate of [s=>s.periods.today.traffic.visits=-1,s=>s.periods.today.traffic.visits=2**54,
    s=>s.periods.today.checkout.inProgress=99,s=>s.periods.today.checkout.terminalConversionRate=.6,
    s=>s.periods.today.checkout.terminalAbandonmentRate=NaN,s=>s.timezone='UTC',s=>s.generatedAt='bad',
    s=>s.periods.today.from='2026-12-01',s=>s.periods.today.to='2026-12-01']) {
    const data=snapshot();mutate(data);assert.throws(()=>projectAdminAnalytics(data))
  }
})

test('aggregate zero terminal base is null, true zero conversion remains numeric zero', () => {
  const data=snapshot()
  for(const p of Object.values(data.periods))p.checkout={started:1,inProgress:1,completed:0,abandoned:0,terminalConversionRate:null,terminalAbandonmentRate:null}
  assert.equal(projectAdminAnalytics(data).periods.today.checkout.terminalConversionRate,null)
  data.periods.today.checkout={started:1,inProgress:0,completed:0,abandoned:1,terminalConversionRate:0,terminalAbandonmentRate:1}
  assert.equal(projectAdminAnalytics(data).periods.today.checkout.terminalConversionRate,0)
})
