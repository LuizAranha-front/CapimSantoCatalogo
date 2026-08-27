/**
 * @typedef {Object} AuthRepository
 * @property {(email: string, password: string) => Promise<object>} signIn
 * @property {(options?: object) => Promise<void>} signOut
 * @property {() => Promise<object|null>} getSession
 * @property {(callback: (event: string, session: object|null) => void) => (() => void)} subscribeToAuthChanges
 * @property {(email: string) => Promise<void>} requestPasswordReset
 * @property {(password: string) => Promise<object>} updatePassword
 * @property {() => Promise<object>} getAdminAccessContext
 */

export const AUTH_REPOSITORY_METHODS = Object.freeze([
  'signIn',
  'signOut',
  'getSession',
  'subscribeToAuthChanges',
  'requestPasswordReset',
  'updatePassword',
  'getAdminAccessContext',
])
