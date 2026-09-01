import AdminNavigation from '../../components/AdminNavigation.jsx'
import { Link } from 'react-router-dom'
import { ADMIN_ORDER_STATUS_LABELS, getAdminOrderErrorMessage } from '../../domain/adminOrderLifecycle.js'
import {
  ADMIN_ORDER_FILTERS,
  formatAdminOrderItemCount,
  getAdminOrderFulfillmentLabel,
} from '../../domain/adminOrderListView.js'
import { getAdminOrderPageState } from '../../domain/adminOrderPagination.js'
import { useAdminOrderList } from '../../hooks/useAdminOrderList.js'
import { formatAdminOrderDate } from '../../utils/adminOrderFormatters.js'
import { formatCurrencyFromCents } from '../../utils/currency.js'

function AdminOrderListPage() {
  const {
    orders,
    totalCount,
    status,
    offset,
    limit,
    isLoading,
    isRefreshing,
    error,
    refreshError,
    refresh,
    setStatus,
    nextPage,
    previousPage,
  } = useAdminOrderList()
  const pageState = getAdminOrderPageState({
    offset,
    limit,
    totalCount,
    currentCount: orders.length,
  })

  return (
    <main className="admin-products-page admin-orders-page">
      <AdminNavigation />
      <header className="admin-products-header">
        <div>
          <p className="admin-eyebrow">Administração Cloud</p>
          <h1>Pedidos</h1>
          <p className="admin-local-notice">
            Consulte as solicitações recebidas. O status e os totais vêm do backend.
          </p>
        </div>
        <div className="admin-list-actions">
          <p className="admin-product-count">
            Pedidos encontrados: <strong>{totalCount}</strong>
          </p>
          <button
            className="admin-secondary-button"
            type="button"
            disabled={isLoading || isRefreshing}
            onClick={() => void refresh()}
          >
            {isRefreshing ? 'Atualizando...' : 'Atualizar'}
          </button>
        </div>
      </header>

      <section className="admin-order-filters" aria-label="Filtrar pedidos por status">
        {ADMIN_ORDER_FILTERS.map((filter) => (
          <button
            key={filter.value ?? 'all'}
            className={status === filter.value ? 'is-active' : ''}
            type="button"
            aria-pressed={status === filter.value}
            onClick={() => void setStatus(filter.value)}
          >
            {filter.label}
          </button>
        ))}
      </section>

      {isLoading ? (
        <section className="empty-state" role="status">
          <h2>Carregando pedidos...</h2>
        </section>
      ) : error ? (
        <section className="empty-state" role="alert">
          <h2>Não foi possível carregar os pedidos.</h2>
          <p>{getAdminOrderErrorMessage(error)}</p>
          <button className="admin-primary-button" type="button" onClick={() => void refresh()}>
            Tentar novamente
          </button>
        </section>
      ) : (
        <>
          {refreshError && (
            <section className="admin-order-refresh-error" role="alert">
              <p>{getAdminOrderErrorMessage(refreshError)}</p>
              <button className="admin-secondary-button" type="button" onClick={() => void refresh()}>
                Tentar atualizar novamente
              </button>
            </section>
          )}

          {orders.length === 0 ? (
            <section className="empty-state" role="status">
              <h2>Nenhum pedido encontrado.</h2>
            </section>
          ) : (
            <section className="admin-products-panel" aria-labelledby="orders-table-title">
              <h2 id="orders-table-title" className="visually-hidden">Lista de pedidos</h2>
              <div className="admin-table-scroll">
                <table className="admin-products-table admin-orders-table">
                  <thead>
                    <tr>
                      <th scope="col">Código</th>
                      <th scope="col">Cliente</th>
                      <th scope="col">Status</th>
                      <th scope="col">Recebimento</th>
                      <th scope="col">Total</th>
                      <th scope="col">Itens</th>
                      <th scope="col">Data</th>
                      <th scope="col">Ação</th>
                    </tr>
                  </thead>
                  <tbody>
                    {orders.map((order) => (
                      <tr key={order.id}>
                        <td className="admin-order-code">{order.orderCode}</td>
                        <th scope="row">{order.customerName}</th>
                        <td>
                          <span className={`admin-status-badge admin-status-${order.status}`}>
                            {ADMIN_ORDER_STATUS_LABELS[order.status]}
                          </span>
                        </td>
                        <td>{getAdminOrderFulfillmentLabel(order.fulfillmentType)}</td>
                        <td className="admin-price-cell">
                          {formatCurrencyFromCents(order.totalCents)}
                        </td>
                        <td>{formatAdminOrderItemCount(order.itemCount)}</td>
                        <td>{formatAdminOrderDate(order.createdAt)}</td>
                        <td><Link className="admin-edit-link" to={`/admin/orders/${order.id}`}>Abrir</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <nav className="admin-order-pagination" aria-label="Paginação de pedidos">
            <button
              className="admin-secondary-button"
              type="button"
              disabled={!pageState.hasPrevious || isRefreshing}
              onClick={() => void previousPage()}
            >
              Anterior
            </button>
            <span>Página {pageState.page} de {pageState.totalPages}</span>
            <button
              className="admin-secondary-button"
              type="button"
              disabled={!pageState.hasNext || isRefreshing}
              onClick={() => void nextPage()}
            >
              Próxima
            </button>
          </nav>
        </>
      )}
    </main>
  )
}

export default AdminOrderListPage
