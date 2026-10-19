import { touchAnalyticsSession } from './analyticsSession.js'

export const CHECKOUT_ANALYTICS_KEY = 'capimSantoCheckoutAnalytics'
export const CHECKOUT_MAX_AGE = 24 * 60 * 60 * 1000
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function createCheckoutAnalytics({ browser, repository, now = Date.now }) {
  let attemptId
  const announced = new Set()
  return {
    start(validCart) {
      if (!validCart) return undefined
      try {
        if (!attemptId) {
          const time = now()
          let saved
          try { saved = JSON.parse(browser.sessionStorage.getItem(CHECKOUT_ANALYTICS_KEY)) } catch { /* corrupt state */ }
          const reusable = typeof saved?.attemptId === 'string' && saved.attemptId.length === 36 && uuid.test(saved.attemptId)
            && Number.isFinite(saved.createdAt) && time >= saved.createdAt && time - saved.createdAt <= CHECKOUT_MAX_AGE
          const candidate = reusable ? saved : { attemptId: browser.crypto.randomUUID(), createdAt: time }
          browser.sessionStorage.setItem(CHECKOUT_ANALYTICS_KEY, JSON.stringify(candidate))
          attemptId = candidate.attemptId
        }
        if (!announced.has(attemptId)) {
          const session = touchAnalyticsSession({ storage: browser.localStorage, randomUUID: () => browser.crypto.randomUUID(), now: now() })
          if (!session) return undefined
          announced.add(attemptId)
          if (session.isNew) void Promise.resolve(repository.recordVisit(session)).catch(() => {})
          void Promise.resolve(repository.startCheckout({ visitorId: session.visitorId, visitId: session.visitId, checkoutAttemptId: attemptId })).catch(() => {})
        }
        return attemptId
      } catch { return undefined }
    },
    complete() {
      try {
        const saved = JSON.parse(browser.sessionStorage.getItem(CHECKOUT_ANALYTICS_KEY))
        if (saved?.attemptId === attemptId) browser.sessionStorage.removeItem(CHECKOUT_ANALYTICS_KEY)
      } catch { /* storage failure does not change order success */ }
      attemptId = undefined
    },
  }
}
