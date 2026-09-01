import { Link, useLocation } from 'react-router-dom'
import { getAdminNavigationSection } from '../domain/adminNavigation.js'

function AdminNavigation() {
  const { pathname } = useLocation()
  const activeSection = getAdminNavigationSection(pathname)

  return (
    <nav className="admin-navigation" aria-label="Navegação administrativa">
      <Link
        className={activeSection === 'products' ? 'is-active' : ''}
        aria-current={activeSection === 'products' ? 'page' : undefined}
        to="/admin/products"
      >
        Produtos
      </Link>
      <Link
        className={activeSection === 'orders' ? 'is-active' : ''}
        aria-current={activeSection === 'orders' ? 'page' : undefined}
        to="/admin/orders"
      >
        Pedidos
      </Link>
    </nav>
  )
}

export default AdminNavigation
