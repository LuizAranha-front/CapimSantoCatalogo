import assert from 'node:assert/strict'
import test from 'node:test'
import { parseAdminOrderIdParam } from '../../src/domain/adminOrderRoute.js'

test('parseAdminOrderIdParam aceita somente inteiros positivos seguros em formato canônico', () => {
  assert.equal(parseAdminOrderIdParam('1'), 1)
  assert.equal(parseAdminOrderIdParam('999'), 999)
  for (const value of ['0', '-1', 'foo', '1.5', '1/extra', '01', '9007199254740992', '', null]) {
    assert.equal(parseAdminOrderIdParam(value), null, String(value))
  }
})
