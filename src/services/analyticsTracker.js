import { touchAnalyticsSession } from './analyticsSession.js'

export function createAnalyticsTracker({ repository, browser, now = Date.now }) {
  let started = false
  let lastTouch = -Infinity
  const activity = () => {
    try {
      if (browser.document.visibilityState === 'hidden'
        || /^\/admin(?:\/|$)/.test(browser.location.pathname)) return
      const timestamp = now()
      if (timestamp >= lastTouch && timestamp - lastTouch < 1000) return
      lastTouch = timestamp
      const session = touchAnalyticsSession({ storage: browser.localStorage,
        randomUUID: () => browser.crypto.randomUUID(), now: timestamp })
      if (session?.isNew) {
        void Promise.resolve(repository.recordVisit(session)).catch(() => {})
      }
    } catch { /* Storage, crypto and network are noncritical. */ }
  }
  const events = ['pointerdown', 'keydown', 'scroll', 'popstate', 'pageshow']
  return {
    start() {
      if (started) return
      started = true
      activity()
      for (const event of events) browser.addEventListener(event, activity, { passive: true })
      browser.document.addEventListener('visibilitychange', activity)
    },
    stop() {
      for (const event of events) browser.removeEventListener(event, activity)
      browser.document.removeEventListener('visibilitychange', activity)
      started = false
    },
  }
}
