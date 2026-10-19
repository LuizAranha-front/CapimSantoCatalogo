export function getAdminNavigationSection(pathname) {
  if (typeof pathname !== 'string') return null
  if (pathname === '/admin/analytics') return 'analytics'
  if (/^\/admin\/products(?:\/|$)/.test(pathname)) return 'products'
  if (/^\/admin\/orders(?:\/|$)/.test(pathname)) return 'orders'
  return null
}
