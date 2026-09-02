import { useEffect, useState } from 'react'
import AdminNavigation from '../../components/AdminNavigation.jsx'
import AdminOrderListTable from '../../components/admin/AdminOrderListTable.jsx'
import { serializeAdminOrderListQuery } from '../../domain/adminOrderListQuery.js'
import { getAdminOrderErrorMessage } from '../../domain/adminOrderLifecycle.js'
import { ADMIN_ORDER_HISTORY_FILTERS } from '../../domain/adminOrderListView.js'
import { getAdminOrderPageState } from '../../domain/adminOrderPagination.js'
import { useAdminOrderList } from '../../hooks/useAdminOrderList.js'

function AdminOrderListPage() {
  const state = useAdminOrderList()
  const [draftFrom, setDraftFrom] = useState(state.query.dateFrom ?? '')
  const [draftTo, setDraftTo] = useState(state.query.dateTo ?? '')
  const [rangeError, setRangeError] = useState(null)

  useEffect(() => {
    setDraftFrom(state.query.dateFrom ?? '')
    setDraftTo(state.query.dateTo ?? '')
    setRangeError(null)
  }, [state.query.dateFrom, state.query.dateTo])

  const pageState = getAdminOrderPageState({
    offset: state.offset, limit: state.limit, totalCount: state.totalCount,
    currentCount: state.orders.length,
  })
  const listSearch = serializeAdminOrderListQuery(state.query)
  const pendingOrders = state.orders.filter((order) => order.status === 'pending')
  const confirmedOrders = state.orders.filter((order) => order.status === 'confirmed')
  const lastSyncedTime = state.lastSyncedAt === null
    ? null
    : new Date(state.lastSyncedAt).toLocaleTimeString('pt-BR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
    })

  const submitDates = (event) => {
    event.preventDefault()
    const result = state.applyDates(draftFrom || null, draftTo || null)
    setRangeError(result.error)
  }
  const clearDates = () => {
    setDraftFrom('')
    setDraftTo('')
    setRangeError(null)
    state.clearDates()
  }

  return (
    <main className="admin-products-page admin-orders-page">
      <AdminNavigation />
      <header className="admin-products-header">
        <div>
          <p className="admin-eyebrow">Administração Cloud</p>
          <h1>Pedidos</h1>
          <p className="admin-local-notice">Acompanhe pedidos em andamento e consulte o histórico do backend.</p>
        </div>
        <div className="admin-list-actions">
          <p className="admin-product-count">Pedidos encontrados: <strong>{state.totalCount}</strong></p>
          <button className="admin-secondary-button" type="button" disabled={state.isLoading || state.isRefreshing} onClick={() => void state.refresh()}>
            {state.isRefreshing ? 'Atualizando...' : 'Atualizar'}
          </button>
        </div>
      </header>

      <nav className="admin-order-view-switch" aria-label="Visão dos pedidos">
        <button type="button" className={state.query.view === 'active' ? 'is-active' : ''} aria-pressed={state.query.view === 'active'} onClick={() => state.setView('active')}>Em andamento</button>
        <button type="button" className={state.query.view === 'history' ? 'is-active' : ''} aria-pressed={state.query.view === 'history'} onClick={() => state.setView('history')}>Histórico</button>
      </nav>

      {state.query.view === 'active' && (
        <p className="admin-order-auto-refresh-status" role="status">
          {lastSyncedTime ? `Última atualização: ${lastSyncedTime}. ` : ''}
          Atualização automática a cada 15 s.
        </p>
      )}

      <form className="admin-order-date-search" onSubmit={submitDates} noValidate>
        <label>Data inicial<input type="date" value={draftFrom} onChange={(event) => setDraftFrom(event.target.value)} /></label>
        <label>Data final<input type="date" value={draftTo} onChange={(event) => setDraftTo(event.target.value)} /></label>
        <div className="admin-order-date-actions">
          <button className="admin-primary-button" type="submit">Buscar</button>
          <button className="admin-secondary-button" type="button" onClick={clearDates}>Limpar</button>
        </div>
        {rangeError && <p className="admin-order-date-error" role="alert">{rangeError}</p>}
      </form>

      {state.query.view === 'history' && (
        <section className="admin-order-filters" aria-label="Filtrar histórico por status">
          {ADMIN_ORDER_HISTORY_FILTERS.map((filter) => (
            <button key={filter.value ?? 'all'} className={state.query.historyStatus === filter.value ? 'is-active' : ''} type="button" aria-pressed={state.query.historyStatus === filter.value} onClick={() => state.setHistoryStatus(filter.value)}>{filter.label}</button>
          ))}
        </section>
      )}

      {state.isLoading ? (
        <section className="empty-state" role="status"><h2>Carregando pedidos...</h2></section>
      ) : state.error ? (
        <section className="empty-state" role="alert">
          <h2>Não foi possível carregar os pedidos.</h2><p>{getAdminOrderErrorMessage(state.error)}</p>
          <button className="admin-primary-button" type="button" onClick={() => void state.refresh()}>Tentar novamente</button>
        </section>
      ) : (
        <>
          {state.refreshError && <section className="admin-order-refresh-error" role="alert"><p>{state.refreshErrorSource === 'automatic' ? 'Não foi possível atualizar os pedidos automaticamente. Os dados anteriores foram mantidos.' : getAdminOrderErrorMessage(state.refreshError)}</p><button className="admin-secondary-button" type="button" onClick={() => void state.refresh()}>Tentar atualizar novamente</button></section>}

          {state.totalCount === 0 ? (
            <section className="empty-state" role="status">
              <h2>{state.query.view === 'active' ? 'Nenhum pedido em andamento.' : 'Nenhum pedido encontrado no histórico.'}</h2>
              {state.query.view === 'active' && <p>Pendentes 0 · Confirmados 0</p>}
            </section>
          ) : state.query.view === 'active' ? (
            <div className="admin-order-operational-sections">
              {pendingOrders.length > 0 && <section className="admin-products-panel admin-order-status-section admin-order-pending-section" aria-labelledby="pending-orders-title"><h2 id="pending-orders-title">Pendentes <span>{state.counts?.pending ?? '—'}</span></h2><AdminOrderListTable orders={pendingOrders} listSearch={listSearch} label="Pedidos pendentes" /></section>}
              {confirmedOrders.length > 0 && <section className="admin-products-panel admin-order-status-section" aria-labelledby="confirmed-orders-title"><h2 id="confirmed-orders-title">Confirmados <span>{state.counts?.confirmed ?? '—'}</span></h2><AdminOrderListTable orders={confirmedOrders} listSearch={listSearch} label="Pedidos confirmados" /></section>}
            </div>
          ) : (
            <section className="admin-products-panel" aria-labelledby="history-orders-title"><h2 id="history-orders-title" className="visually-hidden">Histórico de pedidos</h2><AdminOrderListTable orders={state.orders} listSearch={listSearch} label="Histórico de pedidos" /></section>
          )}

          <nav className="admin-order-pagination" aria-label="Paginação de pedidos">
            <button className="admin-secondary-button" type="button" disabled={!pageState.hasPrevious || state.isRefreshing} onClick={state.previousPage}>Anterior</button>
            <span>Página {pageState.page} de {pageState.totalPages}</span>
            <button className="admin-secondary-button" type="button" disabled={!pageState.hasNext || state.isRefreshing} onClick={state.nextPage}>Próxima</button>
          </nav>
        </>
      )}
    </main>
  )
}

export default AdminOrderListPage
