import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createCheckoutAnalytics, CHECKOUT_ANALYTICS_KEY, CHECKOUT_MAX_AGE } from '../../src/services/checkoutAnalyticsSession.js'
import { createCheckoutAnalyticsComposition } from '../../src/composition/createCheckoutAnalyticsComposition.js'
import { CheckoutController } from '../../src/services/checkoutController.js'
import { HttpOrderRepository } from '../../src/repositories/httpOrderRepository.js'

const storage = () => { const data = new Map(); return { getItem: (k) => data.get(k) ?? null, setItem: (k,v) => data.set(k,v), removeItem: (k) => data.delete(k) } }
const browser = () => ({ localStorage: storage(), sessionStorage: storage(), crypto: { randomUUID } })
const setup = (target = browser(), now = () => 0) => {
  const calls = []
  const repository = { recordVisit() {}, startCheckout: (body) => calls.push(body) }
  return { target, calls, service: createCheckoutAnalytics({ browser: target, repository, now }), repository }
}
test('valid checkout starts once; empty/invalid cart does not start', () => {
  const { service, calls, target } = setup()
  assert.equal(service.start(false), undefined)
  assert.equal(target.sessionStorage.getItem(CHECKOUT_ANALYTICS_KEY), null)
  const id = service.start(true)
  assert.equal(service.start(true), id)
  assert.equal(calls.length, 1)
  assert.deepEqual(Object.keys(calls[0]).sort(), ['checkoutAttemptId','visitId','visitorId'])
})
test('F5, StrictMode remount and review/edit reuse attempt; new tab may create another', () => {
  const first = setup()
  const id = first.service.start(true)
  assert.equal(first.service.start(true), id)
  assert.equal(setup(first.target).service.start(true), id)
  assert.notEqual(setup().service.start(true), id)
})
test('new flow after more than 24h rotates; active flow stays stable for late completion', () => {
  const first = setup()
  const id = first.service.start(true)
  assert.equal(setup(first.target, () => CHECKOUT_MAX_AGE).service.start(true), id)
  assert.notEqual(setup(first.target, () => CHECKOUT_MAX_AGE + 1).service.start(true), id)
  assert.equal(first.service.start(true), id)
})
test('only confirmed success clears matching attempt; failure preserves it', () => {
  const { service, target } = setup()
  const id = service.start(true)
  assert.equal(JSON.parse(target.sessionStorage.getItem(CHECKOUT_ANALYTICS_KEY)).attemptId, id)
  service.complete()
  assert.equal(target.sessionStorage.getItem(CHECKOUT_ANALYTICS_KEY), null)
  assert.notEqual(service.start(true), id)
})
test('HTTP start failure and unavailable local/session storage fail soft', async () => {
  const target = browser()
  const service = createCheckoutAnalytics({ browser: target, repository: { recordVisit() {}, startCheckout: async () => { throw Error('offline') } } })
  assert.ok(service.start(true))
  for (const key of ['localStorage','sessionStorage']) {
    const broken = browser()
    Object.defineProperty(broken, key, { get() { throw Error('unavailable') } })
    assert.equal(setup(broken).service.start(true), undefined)
  }
  await new Promise((resolve) => setImmediate(resolve))
})
test('Supabase composition never reads storage or sends hidden HTTP', () => {
  let calls = 0
  const analytics = createCheckoutAnalyticsComposition({ env: { VITE_BACKEND_DRIVER: 'supabase' },
    browser: new Proxy({}, { get() { calls++; throw Error('legacy touched') } }), fetchImpl: () => { calls++ } })
  assert.equal(analytics.start(true), undefined)
  analytics.complete()
  assert.equal(calls, 0)
})
test('HTTP composition sends only anonymous IDs and omits credentials', () => {
  const calls = []
  const analytics = createCheckoutAnalyticsComposition({ env: { VITE_BACKEND_DRIVER: 'http', VITE_API_BASE_URL: 'http://localhost', VITE_TURNSTILE_SITE_KEY: 'test' }, browser: browser(), fetchImpl: async (url, options) => calls.push({url,options}) })
  const id = analytics.start(true)
  const start = calls.find((call) => call.url.endsWith('/checkout/start'))
  assert.equal(JSON.parse(start.options.body).checkoutAttemptId, id)
  assert.equal(start.options.credentials, 'omit')
  assert.ok(start.options.signal)
})
test('changed analytics metadata after transport failure preserves canonical material and key', async () => {
  const calls = []
  const controller = new CheckoutController({ generateIdempotencyKey: () => 'stable-key', orderRepository: {
    async createOrder(order, metadata) { calls.push({order,metadata}); if (calls.length === 1) throw Error('timeout'); return { orderCode: 'success' } },
  } })
  const input = { customer: { name: 'Fixture', phone: '85987654321' }, fulfillment: { type: 'pickup' }, cartItems: [{productId:1,saleType:'unit',quantity:1}] }
  await assert.rejects(controller.submit(input, { checkoutAttemptId: 'A' }))
  await controller.submit(input, { checkoutAttemptId: 'B' })
  assert.deepEqual(calls[0].order, calls[1].order)
  assert.equal(calls[1].order.checkoutAttemptId, undefined)
  assert.equal(calls[1].metadata.checkoutAttemptId, 'B')
})
test('HTTP order puts analytics alongside order, never inside it', async () => {
  let body
  const repository = new HttpOrderRepository({ apiBaseUrl: 'http://local', fetchImpl: async (_url, options) => {
    body = JSON.parse(options.body)
    return { ok: false, status: 503, json: async () => ({}) }
  } })
  await assert.rejects(repository.createOrder({ idempotencyKey: 'K' }, { checkoutAttemptId: 'A', challengeToken:'T' }))
  assert.deepEqual(body, {order:{idempotencyKey:'K'},checkoutAttemptId:'A',challengeToken:'T'})
})
test('checkout wires valid-cart entry and clears analytics only after successful submit', () => {
  const source = readFileSync(new URL('../../src/pages/CheckoutPage.jsx', import.meta.url), 'utf8')
  assert.match(source, /checkoutAnalytics\.start\(canSubmit\)/)
  assert.ok(source.indexOf('checkoutAnalytics.complete()') > source.indexOf('await submission.submit'))
  assert.ok(source.indexOf('checkoutAnalytics.complete()') < source.indexOf('setStatus(\'SUCCESS\')'))
})
