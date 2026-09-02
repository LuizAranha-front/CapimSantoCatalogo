import { Link, useLocation, useParams } from 'react-router-dom'
import AdminNavigation from '../../components/AdminNavigation.jsx'
import {
  ADMIN_ORDER_STATUS_LABELS,
  getAdminOrderErrorMessage,
  getAdminOrderLifecycleActions,
} from '../../domain/adminOrderLifecycle.js'
import { parseAdminOrderIdParam } from '../../domain/adminOrderRoute.js'
import { buildAdminOrderListReturnUrl } from '../../domain/adminOrderListQuery.js'
import { useAdminOrderDetail } from '../../hooks/useAdminOrderDetail.js'
import {
  formatAdminOrderDate,
  formatBrazilianPhoneForDisplay,
} from '../../utils/adminOrderFormatters.js'
import { formatCurrencyFromCents } from '../../utils/currency.js'

const ACTION_LABELS = Object.freeze({
  confirm: 'Confirmar',
  cancel: 'Cancelar',
  complete: 'Concluir',
})

const CONFIRM_ACTION_LABELS = Object.freeze({
  confirm: 'Confirmar pedido',
  cancel: 'Cancelar pedido',
  complete: 'Concluir pedido',
})

function DetailError({ state, returnUrl }) {
  const isNotFound = state.error?.code === 'ORDER_NOT_FOUND'
  return (
    <main className="admin-products-page admin-orders-page">
      <AdminNavigation />
      <section className="empty-state" role="alert">
        <h1>{isNotFound ? 'Pedido não encontrado.' : 'Não foi possível carregar o pedido.'}</h1>
        <p>{getAdminOrderErrorMessage(state.error)}</p>
        <div className="admin-order-empty-actions">
          {!isNotFound && (
            <button className="admin-primary-button" type="button" onClick={() => void state.reload()}>
              Tentar novamente
            </button>
          )}
          <Link className="admin-secondary-button" to={returnUrl}>Voltar para pedidos</Link>
        </div>
      </section>
    </main>
  )
}

function InvalidOrderRoute({ returnUrl }) {
  return (
    <main className="admin-products-page admin-orders-page">
      <AdminNavigation />
      <section className="empty-state" role="alert">
        <h1>Endereço de pedido inválido.</h1>
        <p>Use a lista administrativa para abrir um pedido.</p>
        <Link className="admin-primary-button" to={returnUrl}>Voltar para pedidos</Link>
      </section>
    </main>
  )
}

function AdminOrderDetail({ orderId, returnUrl }) {
  const state = useAdminOrderDetail({ orderId })

  if (state.isLoading && !state.order) {
    return (
      <main className="admin-products-page admin-orders-page">
        <AdminNavigation />
        <section className="empty-state" role="status"><h1>Carregando pedido...</h1></section>
      </main>
    )
  }
  if (state.error && !state.order) return <DetailError state={state} returnUrl={returnUrl} />

  const { order } = state
  if (!order) return null
  const actions = getAdminOrderLifecycleActions(order.status)
  const lifecycleBlocked = state.isMutating || state.isRefreshing ||
    state.remoteStateUncertain || state.remoteConfirmationFailed || state.requiresReload
  const mutationMessage = state.remoteStateUncertain && state.refreshError
    ? 'Não foi possível confirmar o estado atual do pedido. Atualize antes de tentar outra ação.'
    : state.remoteStateUncertain
      ? 'Não foi possível confirmar o resultado da alteração. Estamos atualizando o pedido antes de permitir uma nova ação.'
      : state.lifecycleConflict?.reloadFailed
        ? 'O pedido mudou, mas não foi possível carregar o estado atual. Atualize antes de tentar outra ação.'
        : state.lifecycleConflict?.code === 'ORDER_STALE'
          ? 'Este pedido mudou em outra sessão.'
          : state.lifecycleConflict?.code === 'INVALID_ORDER_TRANSITION'
            ? 'A ação não é mais válida porque o pedido mudou. Os dados foram atualizados.'
            : state.remoteConfirmationFailed
              ? 'A alteração pode ter sido salva, mas o estado remoto não foi confirmado. Atualize antes de tentar outra ação.'
              : state.mutationError
                ? getAdminOrderErrorMessage(state.mutationError)
                : null

  return (
    <main className="admin-products-page admin-orders-page admin-order-detail-page">
      <AdminNavigation />
      <header className="admin-products-header admin-order-detail-header">
        <div>
          <p className="admin-eyebrow">Administração Cloud</p>
          <h1>Pedido {order.orderCode}</h1>
          <p className="admin-local-notice">Os dados operacionais e totais exibidos são snapshots do backend.</p>
        </div>
        <div className="admin-list-actions">
          <button
            className="admin-secondary-button"
            type="button"
            disabled={state.isMutating || state.isRefreshing}
            onClick={() => void state.reload()}
          >
            {state.isRefreshing ? 'Atualizando...' : 'Atualizar'}
          </button>
          <Link className="admin-secondary-button" to={returnUrl}>Voltar para pedidos</Link>
        </div>
      </header>

      {state.successMessage && <p className="admin-action-success" role="status">{state.successMessage}</p>}
      {mutationMessage && <p className="admin-order-action-error" role="alert">{mutationMessage}</p>}
      {state.refreshError && !state.lifecycleConflict?.reloadFailed && !state.remoteStateUncertain && (
        <p className="admin-order-action-error" role="alert">{getAdminOrderErrorMessage(state.refreshError)}</p>
      )}

      <section className="admin-order-summary" aria-labelledby="order-summary-title">
        <h2 id="order-summary-title">Resumo</h2>
        <dl className="admin-order-detail-grid">
          <div><dt>Código</dt><dd>{order.orderCode}</dd></div>
          <div><dt>Status</dt><dd><span className={`admin-status-badge admin-status-${order.status}`}>{ADMIN_ORDER_STATUS_LABELS[order.status]}</span></dd></div>
          <div><dt>Criado em</dt><dd>{formatAdminOrderDate(order.createdAt)}</dd></div>
          <div><dt>Atualizado em</dt><dd>{formatAdminOrderDate(order.updatedAt)}</dd></div>
          <div><dt>Total</dt><dd>{formatCurrencyFromCents(order.totalCents)}</dd></div>
        </dl>
      </section>

      <div className="admin-order-section-grid">
        <section className="admin-order-detail-section" aria-labelledby="order-customer-title">
          <h2 id="order-customer-title">Cliente</h2>
          <dl className="admin-order-detail-grid">
            <div><dt>Nome</dt><dd>{order.customer.name}</dd></div>
            <div><dt>Telefone</dt><dd>{formatBrazilianPhoneForDisplay(order.customer.phone)}</dd></div>
          </dl>
        </section>

        <section className="admin-order-detail-section" aria-labelledby="order-fulfillment-title">
          <h2 id="order-fulfillment-title">Recebimento</h2>
          {order.fulfillment.type === 'pickup' ? (
            <p>Retirada</p>
          ) : (
            <dl className="admin-order-detail-grid">
              <div><dt>Rua/Avenida</dt><dd>{order.fulfillment.street}</dd></div>
              <div><dt>Número</dt><dd>{order.fulfillment.number}</dd></div>
              <div><dt>Bairro</dt><dd>{order.fulfillment.neighborhood}</dd></div>
              {order.fulfillment.complement && <div><dt>Complemento</dt><dd>{order.fulfillment.complement}</dd></div>}
            </dl>
          )}
        </section>
      </div>

      {order.notes !== null && (
        <section className="admin-order-detail-section" aria-labelledby="order-notes-title">
          <h2 id="order-notes-title">Observações</h2>
          <p className="admin-order-notes">{order.notes}</p>
        </section>
      )}

      <section className="admin-products-panel admin-order-items" aria-labelledby="order-items-title">
        <h2 id="order-items-title">Itens</h2>
        <div className="admin-table-scroll">
          <table className="admin-products-table admin-order-items-table">
            <thead><tr><th scope="col">Produto</th><th scope="col">SKU</th><th scope="col">Venda</th><th scope="col">Peso</th><th scope="col">Quantidade</th><th scope="col">Preço da seleção</th><th scope="col">Total da linha</th><th scope="col">Estoque</th></tr></thead>
            <tbody>{order.items.map((item) => (
              <tr key={item.id}>
                <th scope="row">{item.productName}</th>
                <td>{item.productSku}</td>
                <td>{item.saleType === 'bulk' ? 'A granel' : 'Por unidade'}</td>
                <td>{item.saleType === 'bulk' ? `${item.weightGrams} g` : ''}</td>
                <td>{item.quantity}</td>
                <td className="admin-price-cell">{formatCurrencyFromCents(item.selectionPriceCents)}</td>
                <td className="admin-price-cell">{formatCurrencyFromCents(item.lineTotalCents)}</td>
                <td>{item.inventoryTrackingMode === 'tracked' ? 'Controlado' : item.inventoryTrackingMode === 'untracked' ? 'Não controlado' : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </section>

      <section className="admin-order-lifecycle" aria-labelledby="order-actions-title">
        <h2 id="order-actions-title">Ações do pedido</h2>
        {actions.length === 0 ? (
          <p>Este pedido não possui ações de status disponíveis.</p>
        ) : state.confirmationIntent ? (
          <div className="admin-order-confirmation" role="alert">
            <p>{state.confirmationIntent.warning}</p>
            <div className="admin-order-lifecycle-buttons">
              <button className="admin-primary-button" type="button" disabled={state.isMutating} onClick={() => void state.executeLifecycle(state.confirmationIntent.action)}>
                {state.isMutating ? 'Processando...' : CONFIRM_ACTION_LABELS[state.confirmationIntent.action]}
              </button>
              <button className="admin-secondary-button" type="button" disabled={state.isMutating} onClick={state.cancelConfirmation}>Voltar</button>
            </div>
          </div>
        ) : (
          <div className="admin-order-lifecycle-buttons">
            {actions.map((action) => (
              <button key={action} className={action === 'cancel' ? 'admin-secondary-button' : 'admin-primary-button'} type="button" disabled={lifecycleBlocked} onClick={() => state.startConfirmation(action)}>
                {ACTION_LABELS[action]}
              </button>
            ))}
          </div>
        )}
      </section>
    </main>
  )
}

function AdminOrderDetailPage() {
  const { id } = useParams()
  const { search } = useLocation()
  const orderId = parseAdminOrderIdParam(id)
  const returnUrl = buildAdminOrderListReturnUrl(search)
  return orderId === null
    ? <InvalidOrderRoute returnUrl={returnUrl} />
    : <AdminOrderDetail orderId={orderId} returnUrl={returnUrl} />
}

export default AdminOrderDetailPage
