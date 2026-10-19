export const VISITOR_KEY = 'capimSantoAnalyticsVisitor'
export const SESSION_KEY = 'capimSantoAnalyticsSession'
export const VISIT_IDLE_MS = 30 * 60 * 1000
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const isUuid = (value) => typeof value === 'string' && value.length === 36 && uuid.test(value)

// Storage/crypto failures disable this activity; no fingerprint or memory fallback.
export function touchAnalyticsSession({ storage, randomUUID, now }) {
  try {
    let visitorId = storage.getItem(VISITOR_KEY)
    const newVisitor = !isUuid(visitorId)
    if (newVisitor) {
      visitorId = randomUUID()
      storage.setItem(VISITOR_KEY, visitorId)
    }
    let session
    try { session = JSON.parse(storage.getItem(SESSION_KEY)) } catch { /* replace corrupt state */ }
    const isNew = newVisitor || !isUuid(session?.visitId)
      || !Number.isFinite(session?.lastActivityAt)
      || now < session.lastActivityAt || now - session.lastActivityAt >= VISIT_IDLE_MS
    const visitId = isNew ? randomUUID() : session.visitId
    storage.setItem(SESSION_KEY, JSON.stringify({ visitId, lastActivityAt: now }))
    return { visitorId, visitId, isNew }
  } catch {
    return null
  }
}
