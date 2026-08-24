/**
 * @typedef {Object} AuthRepository
 * @property {(email: string, password: string) => Promise<object>} signIn
 * @property {(options?: object) => Promise<void>} signOut
 * @property {() => Promise<object|null>} getSession
 * @property {(callback: (event: string, session: object|null) => void) => (() => void)} subscribeToAuthChanges
 * @property {() => Promise<object>} getAssuranceLevel
 * @property {() => Promise<Array<object>>} listFactors
 * @property {() => Promise<object>} enrollTotp
 * @property {(factorId: string) => Promise<object>} challengeTotp
 * @property {(factorId: string, challengeId: string, code: string) => Promise<object>} verifyTotp
 * @property {(factorId: string) => Promise<void>} unenrollFactor
 * @property {(email: string) => Promise<void>} requestPasswordReset
 * @property {(password: string) => Promise<object>} updatePassword
 * @property {() => Promise<object>} getAdminAccessContext
 */

export const AUTH_REPOSITORY_METHODS = Object.freeze([
  'signIn',
  'signOut',
  'getSession',
  'subscribeToAuthChanges',
  'getAssuranceLevel',
  'listFactors',
  'enrollTotp',
  'challengeTotp',
  'verifyTotp',
  'unenrollFactor',
  'requestPasswordReset',
  'updatePassword',
  'getAdminAccessContext',
])
