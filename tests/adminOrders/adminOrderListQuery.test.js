import assert from 'node:assert/strict'
import test from 'node:test'
import {
  buildAdminOrderDetailUrl,
  buildAdminOrderListReturnUrl,
  getAdminOrderDateRangeError,
  isCanonicalCivilDate,
  parseAdminOrderListQuery,
  sanitizeAdminOrderListSearch,
  serializeAdminOrderListQuery,
} from '../../src/domain/adminOrderListQuery.js'

test('query vazia usa active e página 1', () => {
  assert.deepEqual(parseAdminOrderListQuery(''), {
    view: 'active', historyStatus: null, dateFrom: null, dateTo: null, page: 1,
  })
})

test('parse preserva history, status, período civil e página', () => {
  assert.deepEqual(parseAdminOrderListQuery('?view=history&status=completed&from=2026-09-01&to=2026-09-30&page=2'), {
    view: 'history', historyStatus: 'completed', dateFrom: '2026-09-01', dateTo: '2026-09-30', page: 2,
  })
  assert.deepEqual(parseAdminOrderListQuery('?view=active&from=2026-09-01&page=3'), {
    view: 'active', historyStatus: null, dateFrom: '2026-09-01', dateTo: null, page: 3,
  })
  assert.equal(parseAdminOrderListQuery('?view=active&to=2026-09-01').dateTo, '2026-09-01')
})

test('mesmo dia é válido e range invertido tem mensagem estável', () => {
  assert.equal(getAdminOrderDateRangeError('2026-09-01', '2026-09-01'), null)
  assert.equal(getAdminOrderDateRangeError('2026-09-02', '2026-09-01'), 'A data inicial não pode ser posterior à data final.')
})

test('data canônica rejeita formato e dias inexistentes', () => {
  for (const valid of ['2026-09-01', '2024-02-29']) assert.equal(isCanonicalCivilDate(valid), true)
  for (const invalid of ['01/09/2026', '2026-2-01', '2026-02-30', '', null]) assert.equal(isCanonicalCivilDate(invalid), false)
})

test('URL inválida cai em defaults e remove range inteiro invertido', () => {
  for (const search of [
    '?view=foo&page=0&status=pending&from=bad&to=2026-02-30',
    '?view=active&page=-1&status=cancelled',
    '?view=history&page=9007199254740992&status=pending',
  ]) assert.deepEqual(parseAdminOrderListQuery(search), {
    view: search.includes('view=history') ? 'history' : 'active',
    historyStatus: null, dateFrom: null, dateTo: null, page: 1,
  })
  const inverted = parseAdminOrderListQuery('?view=history&from=2026-09-02&to=2026-09-01&page=2')
  assert.equal(inverted.dateFrom, null)
  assert.equal(inverted.dateTo, null)
  assert.equal(inverted.page, 2)
})

test('serialização é canônica e round trip estável', () => {
  const query = { view: 'history', historyStatus: 'cancelled', dateFrom: '2026-09-01', dateTo: '2026-09-30', page: 2 }
  const search = serializeAdminOrderListQuery(query)
  assert.equal(search, '?view=history&status=cancelled&from=2026-09-01&to=2026-09-30&page=2')
  assert.deepEqual(parseAdminOrderListQuery(search), query)
  assert.equal(sanitizeAdminOrderListSearch('?token=secret&view=active&page=1'), '?view=active&page=1')
})

test('detail e retorno preservam somente query allowlisted', () => {
  const unsafe = '?view=history&status=cancelled&page=2&token=secret&phone=85999999999'
  assert.equal(buildAdminOrderDetailUrl(5, unsafe), '/admin/orders/5?view=history&status=cancelled&page=2')
  assert.equal(buildAdminOrderListReturnUrl(unsafe), '/admin/orders?view=history&status=cancelled&page=2')
  assert.throws(() => buildAdminOrderDetailUrl(0, ''), TypeError)
})
