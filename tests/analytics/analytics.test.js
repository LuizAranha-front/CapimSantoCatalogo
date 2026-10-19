import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { touchAnalyticsSession, VISITOR_KEY, SESSION_KEY, VISIT_IDLE_MS } from '../../src/services/analyticsSession.js'
import { createAnalyticsTracker } from '../../src/services/analyticsTracker.js'
import { createAnalyticsComposition } from '../../src/composition/createAnalyticsComposition.js'
import { createHttpAnalyticsRepository } from '../../src/repositories/httpAnalyticsRepository.js'

function storage() {
  const values = new Map()
  return { getItem: (key) => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) }
}
function browser(localStorage = storage()) {
  const target = new EventTarget()
  target.document = new EventTarget()
  target.document.visibilityState = 'visible'
  target.location = { pathname: '/' }
  target.localStorage = localStorage
  target.crypto = { randomUUID }
  return target
}

test('visitor created once and reused; F5 and navigation reuse visit', () => {
  const local = storage()
  const first = touchAnalyticsSession({ storage: local, randomUUID, now: 100 })
  assert.equal(first.isNew, true)
  assert.equal(local.getItem(VISITOR_KEY), first.visitorId)
  for (const now of [200, 500, 1000]) {
    assert.deepEqual(touchAnalyticsSession({ storage: local, randomUUID, now }), { ...first, isNew: false })
  }
  assert.equal(JSON.parse(local.getItem(SESSION_KEY)).lastActivityAt, 1000)
})

test('30 minutes of inactivity, including exact boundary, starts a new visit only', () => {
  const local = storage()
  const first = touchAnalyticsSession({ storage: local, randomUUID, now: 0 })
  const next = touchAnalyticsSession({ storage: local, randomUUID, now: VISIT_IDLE_MS })
  assert.equal(next.visitorId, first.visitorId)
  assert.notEqual(next.visitId, first.visitId)
  assert.equal(next.isNew, true)
})

test('activity extends session and clock rollback safely creates new visit', () => {
  const local = storage()
  const touch = (now) => touchAnalyticsSession({ storage: local, randomUUID, now })
  const first = touch(0)
  assert.equal(touch(VISIT_IDLE_MS - 1).isNew, false)
  assert.equal(touch(VISIT_IDLE_MS * 2 - 2).visitId, first.visitId)
  assert.equal(touch(1).isNew, true)
})

test('corrupt storage is repaired and clearing visitor also rotates visit', () => {
  const local = storage()
  const touch = () => touchAnalyticsSession({ storage: local, randomUUID, now: 1 })
  local.setItem(SESSION_KEY, '{broken')
  const first = touch()
  local.setItem(VISITOR_KEY, 'not-an-id')
  const next = touch()
  assert.notEqual(next.visitorId, first.visitorId)
  assert.notEqual(next.visitId, first.visitId)
})

test('unavailable storage or crypto silently skips analytics', () => {
  for (const local of [
    { getItem() { throw Error('blocked') } },
    { getItem() { return null }, setItem() { throw Error('quota') } },
  ]) assert.equal(touchAnalyticsSession({ storage: local, randomUUID, now: 0 }), null)
  assert.equal(touchAnalyticsSession({ storage: storage(), randomUUID() { throw Error('crypto') }, now: 0 }), null)
})

test('StrictMode equivalent start/stop/start, remount, F5 and navigation send only once', () => {
  const local = storage()
  const calls = []
  const options = { browser: browser(local), repository: { recordVisit: (value) => calls.push(value) }, now: () => 100 }
  const tracker = createAnalyticsTracker(options)
  tracker.start(); tracker.start(); tracker.stop(); tracker.start()
  options.browser.dispatchEvent(new Event('popstate'))
  createAnalyticsTracker({ ...options, browser: browser(local) }).start()
  assert.equal(calls.length, 1)
  tracker.stop()
})

test('activity starts a new visit after idle; hidden/admin activity does not track', () => {
  const target = browser()
  const calls = []
  let time = 0
  const tracker = createAnalyticsTracker({ browser: target, now: () => time, repository: { recordVisit: (value) => calls.push(value) } })
  tracker.start()
  time = VISIT_IDLE_MS
  target.document.visibilityState = 'hidden'
  target.dispatchEvent(new Event('pointerdown'))
  assert.equal(calls.length, 1)
  target.document.visibilityState = 'visible'
  target.location.pathname = '/admin/orders'
  target.dispatchEvent(new Event('pointerdown'))
  assert.equal(calls.length, 1)
  target.location.pathname = '/cart'
  target.dispatchEvent(new Event('pointerdown'))
  assert.equal(calls.length, 2)
  tracker.stop()
  time *= 2
  target.dispatchEvent(new Event('pointerdown'))
  assert.equal(calls.length, 2)
})

test('HTTP errors and timeouts fail soft without retry or credentials/metadata', async () => {
  let calls = 0
  for (const fail of [false, true]) {
    const repository = createHttpAnalyticsRepository({ apiBaseUrl: 'https://api.example', fetchImpl: async (url, options) => {
      calls++
      assert.equal(url, 'https://api.example/api/analytics/visit')
      assert.equal(options.credentials, 'omit')
      assert.equal(options.referrerPolicy, 'no-referrer')
      assert.deepEqual(JSON.parse(options.body), { visitorId: 'visitor', visitId: 'visit' })
      assert.ok(options.signal)
      if (fail) throw Error('timeout')
      return { ok: false, status: 503 }
    } })
    await repository.recordVisit({ visitorId: 'visitor', visitId: 'visit', extra: 'discard' })
  }
  assert.equal(calls, 2)
})

test('Supabase/default mode never accesses storage or HTTP; HTTP mode composes repository', () => {
  let calls = 0
  const fetchImpl = async () => { calls++ }
  for (const env of [{}, { VITE_BACKEND_DRIVER: 'supabase', VITE_API_BASE_URL: 'https://hidden.example' }]) {
    const target = browser()
    let storageReads = 0
    Object.defineProperty(target, 'localStorage', { get() { storageReads++; throw Error('legacy storage touched') } })
    createAnalyticsComposition({ env, browser: target, fetchImpl }).start()
    assert.equal(storageReads, 0)
  }
  assert.equal(calls, 0)
  const analytics = createAnalyticsComposition({ env: { VITE_BACKEND_DRIVER: 'http', VITE_API_BASE_URL: 'https://api.example', VITE_TURNSTILE_SITE_KEY: 'test' }, browser: browser(), fetchImpl })
  analytics.start()
  assert.equal(calls, 1)
  analytics.stop()
})

test('tracker tolerates throwing storage getter and rejected repository', async () => {
  const target = browser()
  const tracker = createAnalyticsTracker({ browser: target, repository: { recordVisit: async () => { throw Error('failed') } } })
  tracker.start(); tracker.stop()
  Object.defineProperty(target, 'localStorage', { get() { throw Error('unavailable') } })
  tracker.start(); tracker.stop()
  await new Promise((resolve) => setImmediate(resolve))
})
