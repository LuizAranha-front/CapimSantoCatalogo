import { ApiError } from './errors.js'

const count = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER }
const rate = { anyOf: [{ type: 'number', minimum: 0, maximum: 1 }, { type: 'null' }] }
const object = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
const timestamp = { type: 'string', format: 'date-time' }
const period = object({ from: timestamp, to: timestamp,
  traffic: object({ visits: count, uniqueVisitors: count }),
  checkout: object({ started: count, inProgress: count, abandoned: count, completed: count,
    terminalConversionRate: rate, terminalAbandonmentRate: rate }),
})
export const adminAnalyticsSchema = object({ timezone: { type: 'string', enum: ['America/Fortaleza'] },
  generatedAt: timestamp, periods: object({ today: period, last7Days: period, last30Days: period }),
})

// Copy only the public aggregate contract, never return arbitrary DB JSON.
export function projectAdminAnalytics(value) {
  const validDate = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v))
  if (value?.timezone !== 'America/Fortaleza' || !validDate(value.generatedAt)) throw Error('Invalid aggregate')
  const periods = {}
  for (const key of ['today', 'last7Days', 'last30Days']) {
    const p = value.periods?.[key]
    if (!p || !validDate(p.from) || !validDate(p.to) || Date.parse(p.from) > Date.parse(p.to)
      || Date.parse(p.to) !== Date.parse(value.generatedAt)) throw Error('Invalid period')
    const traffic = {}, checkout = {}
    for (const [target, source, keys] of [[traffic,p.traffic,['visits','uniqueVisitors']],
      [checkout,p.checkout,['started','inProgress','abandoned','completed']]]) {
      for (const field of keys) {
        if (!Number.isSafeInteger(source?.[field]) || source[field] < 0) throw Error('Invalid count')
        target[field] = source[field]
      }
    }
    if (traffic.uniqueVisitors > traffic.visits || checkout.started !== checkout.inProgress + checkout.abandoned + checkout.completed) throw Error('Invalid totals')
    const terminal = checkout.completed + checkout.abandoned
    for (const [field, numerator] of [['terminalConversionRate',checkout.completed],['terminalAbandonmentRate',checkout.abandoned]]) {
      const actual = p.checkout[field]
      if (terminal === 0 ? actual !== null : typeof actual !== 'number' || !Number.isFinite(actual)
        || actual < 0 || actual > 1 || Math.abs(actual - numerator / terminal) > 1e-10) throw Error('Invalid rate')
      checkout[field] = actual
    }
    periods[key] = { from: p.from, to: p.to, traffic, checkout }
  }
  return { timezone: value.timezone, generatedAt: value.generatedAt, periods }
}

export function createAdminAnalyticsService(database) {
  return { async read(actorId) {
    try {
      const result = await database.query('select api.admin_analytics_summary($1::uuid) as result', [actorId])
      return projectAdminAnalytics(result.rows?.[0]?.result)
    } catch (error) {
      if (error?.message === 'ACTIVE_ADMIN_REQUIRED') throw new ApiError('ACTIVE_ADMIN_REQUIRED', 'business', 403, 'Administrador ativo obrigatório.')
      throw new ApiError('ADMIN_ANALYTICS_UNAVAILABLE', 'transport', 503, 'Não foi possível carregar as métricas.')
    }
  } }
}
