import assert from 'node:assert/strict'
import test from 'node:test'
import { resumeIncompleteTotpConfiguration } from '../../src/pages/admin/adminMfaSetupActions.js'

test('ação de retomar é exclusivamente local e não aciona MFA remoto', () => {
  const calls = {
    resume: 0,
    enroll: 0,
    challenge: 0,
    verify: 0,
    clearCode: 0,
    clearError: 0,
  }
  const auth = {
    mfa: { isMutating: false },
    resumeIncompleteTotpFactor() {
      calls.resume += 1
      return true
    },
    beginTotpEnrollment() {
      calls.enroll += 1
    },
    beginTotpChallenge() {
      calls.challenge += 1
    },
    verifyTotp() {
      calls.verify += 1
    },
  }

  assert.equal(
    resumeIncompleteTotpConfiguration({
      auth,
      factor: { id: 'synthetic-pending-factor' },
      clearCode: () => { calls.clearCode += 1 },
      clearError: () => { calls.clearError += 1 },
    }),
    true,
  )
  assert.deepEqual(calls, {
    resume: 1,
    enroll: 0,
    challenge: 0,
    verify: 0,
    clearCode: 1,
    clearError: 1,
  })
})
