import test from 'node:test'
import assert from 'node:assert/strict'
import { createTurnstileVerifier } from '../../src/turnstileVerifier.js'

const config = { turnstileSecretKey: 'test', turnstileTimeoutMs: 20, turnstileExpectedHostname: '127.0.0.1', turnstileExpectedAction: 'checkout', turnstileTestMode: false }
const response = (body, ok = true) => ({ ok, json: async () => body })

test('verifier requires token and accepts matching success without exposing secret', async () => {
  const calls = []
  const verifier = createTurnstileVerifier(config, { fetchImpl: async (url, options) => { calls.push({ url, options }); return response({ success: true, hostname: '127.0.0.1', action: 'checkout' }) } })
  await assert.rejects(verifier.verify(''), (error) => error.code === 'ORDER_CHALLENGE_REQUIRED')
  await verifier.verify('token')
  assert.equal(calls.length, 1)
  assert.match(calls[0].url, /siteverify/)
})

test('verifier rejects invalid result and fails closed on provider failures', async () => {
  await assert.rejects(createTurnstileVerifier(config, { fetchImpl: async () => response({ success: false }) }).verify('token'), (error) => error.code === 'ORDER_CHALLENGE_FAILED' && error.statusCode === 403)
  for (const fetchImpl of [async () => response({}, false), async () => { throw new TypeError('network') }, async () => ({ ok: true, json: async () => { throw new Error('json') } })]) {
    await assert.rejects(createTurnstileVerifier(config, { fetchImpl }).verify('token'), (error) => error.code === 'ORDER_CHALLENGE_UNAVAILABLE')
  }
})

test('verifier enforces hostname and action', async () => {
  for (const result of [
    { success: true, hostname: 'wrong', action: 'checkout' },
    { success: true, hostname: '127.0.0.1' },
    { success: true, hostname: '127.0.0.1', action: 'wrong' },
  ]) {
    const verifier = createTurnstileVerifier(config, { fetchImpl: async () => response(result) })
    await assert.rejects(verifier.verify('token'), (error) => error.code === 'ORDER_CHALLENGE_FAILED')
  }
})

test('official test mode accepts the observed Siteverify testing-key shape without hostname or action', async () => {
  const verifier = createTurnstileVerifier({ ...config, turnstileTestMode: true }, { fetchImpl: async () => response({
    success: true,
    hostname: 'example.com',
    'error-codes': [],
    metadata: { result_with_testing_key: true },
  }) })
  await verifier.verify('token')
})

test('official test mode still fails closed when Siteverify reports failure', async () => {
  const verifier = createTurnstileVerifier({ ...config, turnstileTestMode: true }, { fetchImpl: async () => response({ success: false }) })
  await assert.rejects(verifier.verify('token'), (error) => error.code === 'ORDER_CHALLENGE_FAILED' && error.statusCode === 403)
})
