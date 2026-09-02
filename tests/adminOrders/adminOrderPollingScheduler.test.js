import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ADMIN_ORDER_POLL_INTERVAL_MS,
  createAdminOrderPollingScheduler,
} from '../../src/services/adminOrderPollingScheduler.js'

function harness(overrides = {}) {
  let state = {
    view: 'active', hasLoaded: true, isRequestActive: false,
    ...overrides,
  }
  const stateListeners = new Set()
  const visibilityListeners = new Set()
  const timers = new Map()
  const refreshCalls = []
  let nextTimerId = 1
  let visibility = 'visible'
  const controller = {
    getState: () => state,
    subscribe(listener) {
      stateListeners.add(listener)
      listener(state)
      return () => stateListeners.delete(listener)
    },
    refresh(source) {
      refreshCalls.push(source)
      update({ isRequestActive: true })
      return Promise.resolve(true)
    },
  }
  function update(changes) {
    state = { ...state, ...changes }
    stateListeners.forEach((listener) => listener(state))
  }
  const scheduler = createAdminOrderPollingScheduler({
    controller,
    setTimeoutFn(callback, delay) {
      const id = nextTimerId++
      timers.set(id, { callback, delay })
      return id
    },
    clearTimeoutFn: (id) => timers.delete(id),
    getVisibility: () => visibility,
    subscribeVisibility(listener) {
      visibilityListeners.add(listener)
      return () => visibilityListeners.delete(listener)
    },
  })
  return {
    scheduler, refreshCalls, timers, visibilityListeners, update,
    setVisibility(next) {
      visibility = next
      visibilityListeners.forEach((listener) => listener())
    },
    fireTimer() {
      const [id, timer] = timers.entries().next().value
      timers.delete(id)
      timer.callback()
      return timer.delay
    },
  }
}

test('active visível agenda 15 s, dispara uma refresh e encadeia após término', () => {
  const h = harness()
  h.scheduler.start()
  assert.equal(h.timers.size, 1)
  assert.equal(h.fireTimer(), ADMIN_ORDER_POLL_INTERVAL_MS)
  assert.deepEqual(h.refreshCalls, ['automatic'])
  assert.equal(h.timers.size, 0)
  h.update({ isRequestActive: false })
  assert.equal(h.timers.size, 1)
})

test('history nunca agenda e visible não atualiza automaticamente', () => {
  const h = harness({ view: 'history' })
  h.scheduler.start()
  assert.equal(h.timers.size, 0)
  h.setVisibility('hidden')
  h.setVisibility('visible')
  assert.deepEqual(h.refreshCalls, [])
})

test('hidden cancela timer e não dispara refresh', () => {
  const h = harness()
  h.scheduler.start()
  assert.equal(h.timers.size, 1)
  h.setVisibility('hidden')
  assert.equal(h.timers.size, 0)
  assert.deepEqual(h.refreshCalls, [])
})

test('hidden para visible faz refresh imediato e retoma depois do término', () => {
  const h = harness()
  h.scheduler.start()
  h.setVisibility('hidden')
  h.setVisibility('visible')
  assert.deepEqual(h.refreshCalls, ['automatic'])
  assert.equal(h.timers.size, 0)
  h.update({ isRequestActive: false })
  assert.equal(h.timers.size, 1)
})

test('visible durante request ativa não sobrepõe e ciclo continua quando livre', () => {
  const h = harness({ isRequestActive: true })
  h.scheduler.start()
  h.setVisibility('hidden')
  h.setVisibility('visible')
  assert.deepEqual(h.refreshCalls, [])
  h.update({ isRequestActive: false })
  assert.equal(h.timers.size, 1)
})

test('refresh manual cancela timer e reinicia relógio após conclusão', () => {
  const h = harness()
  h.scheduler.start()
  const oldTimer = [...h.timers.keys()][0]
  h.update({ isRequestActive: true })
  assert.equal(h.timers.has(oldTimer), false)
  h.update({ isRequestActive: false })
  assert.equal(h.timers.size, 1)
  assert.notEqual([...h.timers.keys()][0], oldTimer)
})

test('troca para history cancela timer e retorno active aguarda load imediato', () => {
  const h = harness()
  h.scheduler.start()
  h.update({ view: 'history', hasLoaded: false, isRequestActive: true })
  assert.equal(h.timers.size, 0)
  h.update({ view: 'active', hasLoaded: false, isRequestActive: true })
  assert.deepEqual(h.refreshCalls, [])
  h.update({ hasLoaded: true, isRequestActive: false })
  assert.equal(h.timers.size, 1)
})

test('start stop start é StrictMode safe e cleanup remove timer/listener', () => {
  const h = harness()
  assert.equal(h.scheduler.start(), true)
  assert.equal(h.scheduler.start(), false)
  assert.equal(h.timers.size, 1)
  assert.equal(h.visibilityListeners.size, 1)
  assert.equal(h.scheduler.stop(), true)
  assert.equal(h.timers.size, 0)
  assert.equal(h.visibilityListeners.size, 0)
  assert.equal(h.scheduler.start(), true)
  assert.equal(h.timers.size, 1)
  assert.equal(h.visibilityListeners.size, 1)
  h.scheduler.stop()
  assert.equal(h.timers.size, 0)
  assert.equal(h.visibilityListeners.size, 0)
})
