import { useEffect, useRef } from 'react'

const SCRIPT_ID = 'capim-turnstile-script'
function loadTurnstile() {
  if (globalThis.turnstile) return Promise.resolve(globalThis.turnstile)
  return new Promise((resolve, reject) => {
    let script = document.getElementById(SCRIPT_ID)
    if (!script) {
      script = document.createElement('script'); script.id = SCRIPT_ID
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; script.async = true; script.defer = true
      document.head.append(script)
    }
    script.addEventListener('load', () => resolve(globalThis.turnstile), { once: true })
    script.addEventListener('error', reject, { once: true })
  })
}

export default function TurnstileChallenge({ siteKey, onToken, onUnavailable }) {
  const host = useRef(null)
  useEffect(() => {
    let active = true; let widgetId
    loadTurnstile().then((turnstile) => {
      if (!active || !turnstile || !host.current) return
      widgetId = turnstile.render(host.current, { sitekey: siteKey, action: 'checkout', callback: onToken, 'expired-callback': () => onToken(''), 'error-callback': () => { onToken(''); onUnavailable() } })
    }).catch(onUnavailable)
    return () => { active = false; if (widgetId !== undefined) globalThis.turnstile?.remove(widgetId) }
  }, [siteKey, onToken, onUnavailable])
  return <div ref={host} aria-label="ValidaÃ§Ã£o de seguranÃ§a" />
}
