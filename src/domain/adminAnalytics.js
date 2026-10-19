export const ANALYTICS_PERIODS = Object.freeze([
  { key: 'today', label: 'Hoje' },
  { key: 'last7Days', label: 'Últimos 7 dias' },
  { key: 'last30Days', label: 'Últimos 30 dias' },
])

export class AdminAnalyticsError extends Error {
  constructor(code) { super('Não foi possível carregar as métricas.'); this.code = code }
}

export function mapAdminAnalytics(value) {
  const invalid = () => { throw new AdminAnalyticsError('MALFORMED_RESPONSE') }
  const date = (v) => typeof v === 'string' && Number.isFinite(Date.parse(v))
  if (value?.timezone !== 'America/Fortaleza' || !date(value.generatedAt)) invalid()
  const periods = {}
  for (const { key } of ANALYTICS_PERIODS) {
    const p = value.periods?.[key]
    if (!p || !date(p.from) || !date(p.to) || Date.parse(p.from) > Date.parse(p.to)
      || Date.parse(p.to) !== Date.parse(value.generatedAt)) invalid()
    const traffic = {}, checkout = {}
    for (const [target, source, fields] of [[traffic,p.traffic,['visits','uniqueVisitors']],
      [checkout,p.checkout,['started','inProgress','abandoned','completed']]]) {
      for (const field of fields) {
        if (!Number.isSafeInteger(source?.[field]) || source[field] < 0) invalid()
        target[field] = source[field]
      }
    }
    if (traffic.uniqueVisitors > traffic.visits || checkout.started !== checkout.inProgress + checkout.abandoned + checkout.completed) invalid()
    const terminal = checkout.completed + checkout.abandoned
    for (const [field, numerator] of [['terminalConversionRate',checkout.completed],['terminalAbandonmentRate',checkout.abandoned]]) {
      const rate = p.checkout[field]
      if (terminal === 0 ? rate !== null : typeof rate !== 'number' || !Number.isFinite(rate)
        || rate < 0 || rate > 1 || Math.abs(rate - numerator / terminal) > 1e-10) invalid()
      checkout[field] = rate
    }
    periods[key] = { from: p.from, to: p.to, traffic, checkout }
  }
  return { timezone: value.timezone, generatedAt: value.generatedAt, periods }
}

export function formatAnalyticsRate(value) {
  return value === null ? 'Sem base' : new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 1 }).format(value)
}

export function getAnalyticsRows(period) {
  return [
    ['Visitas', period.traffic.visits],
    ['Dispositivos/navegadores únicos (aproximado)', period.traffic.uniqueVisitors],
    ['Checkouts iniciados', period.checkout.started],
    ['Em andamento', period.checkout.inProgress],
    ['Abandonados (24h ou mais)', period.checkout.abandoned],
    ['Checkout concluído / pedido enviado', period.checkout.completed],
    ['Conversão terminal', formatAnalyticsRate(period.checkout.terminalConversionRate)],
    ['Abandono terminal', formatAnalyticsRate(period.checkout.terminalAbandonmentRate)],
  ]
}

export function isAnalyticsEmpty(data) {
  return ANALYTICS_PERIODS.every(({ key }) => data.periods[key].traffic.visits === 0 && data.periods[key].checkout.started === 0)
}
