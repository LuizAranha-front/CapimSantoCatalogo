import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getAdminOrderErrorMessage,
  getAdminOrderLifecycleActions,
  getAdminOrderLifecycleWarning,
  getAdminOrderStatusLabel,
} from '../../src/domain/adminOrderLifecycle.js'
import { getAdminOrderPageState } from '../../src/domain/adminOrderPagination.js'
import {
  formatAdminOrderDate,
  formatBrazilianPhoneForDisplay,
} from '../../src/utils/adminOrderFormatters.js'

test('labels e ações refletem os quatro estados do backend', () => {
  assert.equal(getAdminOrderStatusLabel('pending'), 'Pendente')
  assert.equal(getAdminOrderStatusLabel('confirmed'), 'Confirmado')
  assert.equal(getAdminOrderStatusLabel('cancelled'), 'Cancelado')
  assert.equal(getAdminOrderStatusLabel('completed'), 'Concluído')
  assert.deepEqual(getAdminOrderLifecycleActions('pending'), ['confirm', 'cancel'])
  assert.deepEqual(getAdminOrderLifecycleActions('confirmed'), ['complete', 'cancel'])
  assert.deepEqual(getAdminOrderLifecycleActions('cancelled'), [])
  assert.deepEqual(getAdminOrderLifecycleActions('completed'), [])
  assert.deepEqual(getAdminOrderLifecycleActions('other'), [])
})

test('warnings cobrem somente transições permitidas', () => {
  assert.match(getAdminOrderLifecycleWarning('pending', 'confirm'), /baixar o estoque/)
  assert.match(getAdminOrderLifecycleWarning('pending', 'cancel'), /ainda não movimentaram/)
  assert.match(getAdminOrderLifecycleWarning('confirmed', 'cancel'), /devolver itens/)
  assert.match(getAdminOrderLifecycleWarning('confirmed', 'complete'), /encerra o atendimento/)
  assert.equal(getAdminOrderLifecycleWarning('completed', 'cancel'), null)
})

test('mensagens operacionais não expõem detalhes internos', () => {
  const cases = {
    INSUFFICIENT_STOCK: 'Não há estoque suficiente para confirmar este pedido.',
    ORDER_STALE: 'Este pedido mudou em outra sessão.',
    PRODUCT_NOT_PUBLIC: 'Um dos produtos não está ativo no catálogo.',
    INVENTORY_OVERFLOW: 'Não foi possível devolver o estoque porque a quantidade excederia o limite permitido.',
  }
  for (const [code, message] of Object.entries(cases)) {
    assert.equal(getAdminOrderErrorMessage({ code, message: 'SQL secret' }), message)
  }
})

test('paginação cobre vazio, primeira, meio e última parcial', () => {
  assert.deepEqual(getAdminOrderPageState({ offset: 0, limit: 25, totalCount: 0, currentCount: 0 }), {
    page: 0, totalPages: 0, hasPrevious: false, hasNext: false,
  })
  assert.deepEqual(getAdminOrderPageState({ offset: 0, limit: 25, totalCount: 60, currentCount: 25 }), {
    page: 1, totalPages: 3, hasPrevious: false, hasNext: true,
  })
  assert.deepEqual(getAdminOrderPageState({ offset: 25, limit: 25, totalCount: 60, currentCount: 25 }), {
    page: 2, totalPages: 3, hasPrevious: true, hasNext: true,
  })
  assert.deepEqual(getAdminOrderPageState({ offset: 50, limit: 25, totalCount: 60, currentCount: 10 }), {
    page: 3, totalPages: 3, hasPrevious: true, hasNext: false,
  })
})

test('formatters são apenas apresentação e falham com segurança', () => {
  assert.equal(formatBrazilianPhoneForDisplay('85984198855'), '(85) 98419-8855')
  assert.equal(formatBrazilianPhoneForDisplay('8532418855'), '(85) 3241-8855')
  assert.equal(formatBrazilianPhoneForDisplay('invalid'), 'invalid')
  assert.equal(formatAdminOrderDate('invalid'), '—')
  assert.notEqual(formatAdminOrderDate('2026-09-01T12:00:00.000Z'), '—')
})
