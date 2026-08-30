export default function AdminFormActionBar({ message, children }) {
  return (
    <footer className="admin-form-action-bar">
      <p className="admin-form-action-status" aria-live="polite">{message || '\u00a0'}</p>
      <div className="admin-form-actions">{children}</div>
    </footer>
  )
}
