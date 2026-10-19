import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { getAdminNavigationSection } from '../domain/adminNavigation.js'
import { useAuth } from '../context/AuthContext.jsx'

function AdminNavigation() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const auth = useAuth()
  const [logoutError, setLogoutError] = useState(null)
  const activeSection = getAdminNavigationSection(pathname)

  const handleSignOut = async () => {
    setLogoutError(null)

    try {
      await auth.signOut()
      navigate('/admin/login', { replace: true })
    } catch {
      setLogoutError('Não foi possível sair. Tente novamente.')
    }
  }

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
      <Link className={activeSection === 'analytics' ? 'is-active' : ''}
        aria-current={activeSection === 'analytics' ? 'page' : undefined} to="/admin/analytics">Métricas</Link>
      <button type="button" disabled={auth.isMutating} onClick={handleSignOut}>
        {auth.mutationOperation === 'sign_out' ? 'Saindo...' : 'Sair'}
      </button>
      {logoutError ? (
        <span className="admin-navigation-error" role="alert">
          {logoutError}
        </span>
      ) : null}
    </nav>
  )
}

export default AdminNavigation
