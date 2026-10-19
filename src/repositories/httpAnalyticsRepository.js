export function createHttpAnalyticsRepository({ apiBaseUrl, fetchImpl = globalThis.fetch }) {
  return {
    async recordVisit({ visitorId, visitId }) {
      try {
        await fetchImpl(`${apiBaseUrl}/api/analytics/visit`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
          signal: AbortSignal.timeout(3000),
          body: JSON.stringify({ visitorId, visitId }),
        })
      } catch { /* Analytics must never interrupt commerce; no automatic retry. */ }
    },
  }
}
