const ADMIN_ORDER_DATE_FORMATTER = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
})

export function formatAdminOrderDate(timestamp, fallback = '—') {
  const date = new Date(timestamp)
  return Number.isFinite(date.getTime()) ? ADMIN_ORDER_DATE_FORMATTER.format(date) : fallback
}

export function formatBrazilianPhoneForDisplay(phone) {
  if (typeof phone !== 'string') return phone
  if (/^[0-9]{10}$/.test(phone)) {
    return `(${phone.slice(0, 2)}) ${phone.slice(2, 6)}-${phone.slice(6)}`
  }
  if (/^[0-9]{11}$/.test(phone)) {
    return `(${phone.slice(0, 2)}) ${phone.slice(2, 7)}-${phone.slice(7)}`
  }
  return phone
}
