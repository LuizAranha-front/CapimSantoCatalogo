import { useEffect } from 'react'

const ICONS = { success: '✓', info: 'i', error: '!' }

export default function AdminToast({ toast, onClose, duration = 4000 }) {
  useEffect(() => {
    if (!toast) return undefined
    const timeout = window.setTimeout(onClose, duration)
    return () => window.clearTimeout(timeout)
  }, [duration, onClose, toast])

  if (!toast) return null
  const isError = toast.type === 'error'
  return (
    <aside
      className={`admin-toast admin-toast-${toast.type}`}
      {...(isError ? { role: 'alert' } : { 'aria-live': 'polite' })}
    >
      <span className="admin-toast-icon" aria-hidden="true">{ICONS[toast.type]}</span>
      <p>{toast.message}</p>
      <button type="button" onClick={onClose} aria-label="Fechar notificação">×</button>
    </aside>
  )
}
