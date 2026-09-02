import { Link } from 'react-router-dom'
import { buildAdminOrderDetailUrl } from '../../domain/adminOrderListQuery.js'
import { ADMIN_ORDER_STATUS_LABELS } from '../../domain/adminOrderLifecycle.js'
import {
  formatAdminOrderItemCount,
  getAdminOrderFulfillmentLabel,
} from '../../domain/adminOrderListView.js'
import { formatAdminOrderDate } from '../../utils/adminOrderFormatters.js'
import { formatCurrencyFromCents } from '../../utils/currency.js'

function AdminOrderListTable({ orders, listSearch, label }) {
  return (
    <div className="admin-table-scroll">
      <table className="admin-products-table admin-orders-table" aria-label={label}>
        <thead>
          <tr>
            <th scope="col">Código</th><th scope="col">Cliente</th><th scope="col">Status</th>
            <th scope="col">Recebimento</th><th scope="col">Total</th><th scope="col">Itens</th>
            <th scope="col">Data</th><th scope="col">Ação</th>
          </tr>
        </thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td className="admin-order-code">{order.orderCode}</td>
              <th scope="row">{order.customerName}</th>
              <td><span className={`admin-status-badge admin-status-${order.status}`}>{ADMIN_ORDER_STATUS_LABELS[order.status]}</span></td>
              <td>{getAdminOrderFulfillmentLabel(order.fulfillmentType)}</td>
              <td className="admin-price-cell">{formatCurrencyFromCents(order.totalCents)}</td>
              <td>{formatAdminOrderItemCount(order.itemCount)}</td>
              <td>{formatAdminOrderDate(order.createdAt)}</td>
              <td><Link className="admin-edit-link" to={buildAdminOrderDetailUrl(order.id, listSearch)}>Abrir</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export default AdminOrderListTable
