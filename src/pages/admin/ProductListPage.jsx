import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../../context/CatalogContext'
import { useInventory } from '../../context/InventoryContext'
import { sortProductsByDisplayOrder } from '../../domain/productCatalog'
import {
  createBackupData,
  createBackupFilename,
  serializeBackup,
} from '../../services/administrativeBackup'
import { formatCurrencyFromCents } from '../../utils/currency'
import { downloadJson } from '../../utils/downloadJson'

const SALE_TYPE_LABELS = {
  bulk: 'A granel',
  unit: 'Unidade',
}

const PRICE_UNIT_LABELS = {
  bulk: '/kg',
  unit: '/un.',
}

const STATUS_LABELS = {
  draft: 'Rascunho',
  active: 'Ativo',
  inactive: 'Inativo',
  archived: 'Arquivado',
}

function ProductListPage() {
  const {
    products,
    categories,
    getCategoryNameById,
    publishProduct,
    deactivateProduct,
    reactivateProduct,
    archiveProduct,
    restoreDefaultCatalog,
  } = useCatalog()
  const {
    inventoryRecords,
    getInventoryRecord,
    restoreDefaultInventory,
  } = useInventory()
  const [actionError, setActionError] = useState('')
  const [actionSuccess, setActionSuccess] = useState('')
  const sortedProducts = useMemo(
    () => sortProductsByDisplayOrder(products),
    [products],
  )

  const handleLifecycleAction = (productId, action, confirmationMessage) => {
    if (confirmationMessage && !window.confirm(confirmationMessage)) {
      return
    }

    const result = action(productId)

    if (!result.ok) {
      setActionSuccess('')
      setActionError(result.message ?? 'Não foi possível alterar o produto.')
      return
    }

    setActionError('')
    setActionSuccess('')
  }

  const handleRestoreDefaultCatalog = () => {
    const confirmed = window.confirm(
      'Restaurar o catálogo padrão? Todos os produtos criados e todas as alterações locais serão substituídos pelos dados padrão. Esta ação não pode ser desfeita nesta versão.',
    )

    if (!confirmed) {
      return
    }

    const result = restoreDefaultCatalog()

    if (!result.ok) {
      setActionSuccess('')
      setActionError(result.message)
      return
    }

    const inventoryResult = restoreDefaultInventory(result.products)

    if (!inventoryResult.ok) {
      setActionSuccess('')
      setActionError(inventoryResult.message)
      return
    }

    setActionError('')
    setActionSuccess('Catálogo padrão restaurado.')
  }

  const handleExportBackup = () => {
    try {
      const exportedAt = new Date()
      const backup = createBackupData({
        products,
        categories,
        inventoryRecords,
        exportedAt: exportedAt.toISOString(),
      })

      downloadJson(
        serializeBackup(backup),
        createBackupFilename(exportedAt),
      )
      setActionError('')
      setActionSuccess('Backup exportado com sucesso.')
    } catch {
      setActionSuccess('')
      setActionError('Não foi possível exportar o backup.')
    }
  }

  return (
    <main className="admin-products-page">
      <header className="admin-products-header">
        <div>
          <p className="admin-eyebrow">Administração local</p>
          <h1>Produtos</h1>
          <p className="admin-local-notice">
            Ferramenta administrativa local para desenvolvimento e testes. Ainda
            não possui autenticação.
          </p>
        </div>

        <div className="admin-list-actions">
          <p className="admin-product-count">
            Produtos cadastrados: <strong>{products.length}</strong>
          </p>
          <Link className="admin-primary-button" to="/admin/products/new">
            Novo produto
          </Link>
          <button
            className="admin-secondary-button"
            type="button"
            onClick={handleExportBackup}
          >
            Exportar backup
          </button>
          <button
            className="admin-restore-button"
            type="button"
            onClick={handleRestoreDefaultCatalog}
          >
            Restaurar catálogo padrão
          </button>
        </div>
      </header>

      {actionError && (
        <p className="admin-form-error admin-action-error" role="alert">
          {actionError}
        </p>
      )}
      {actionSuccess && (
        <p className="admin-action-success" role="status">
          {actionSuccess}
        </p>
      )}

      <section className="admin-products-panel" aria-labelledby="products-table-title">
        <h2 id="products-table-title" className="visually-hidden">
          Lista de produtos cadastrados
        </h2>

        <div className="admin-table-scroll">
          <table className="admin-products-table">
            <thead>
              <tr>
                <th scope="col">ID</th>
                <th scope="col">Produto</th>
                <th scope="col">SKU</th>
                <th scope="col">Categoria</th>
                <th scope="col">Venda</th>
                <th scope="col">Preço</th>
                <th scope="col">Estoque</th>
                <th scope="col">Status</th>
                <th scope="col">Disponível</th>
                <th scope="col">Destaque</th>
                <th scope="col">Ordem</th>
                <th scope="col">Ação</th>
              </tr>
            </thead>
            <tbody>
              {sortedProducts.map((product) => {
                const inventoryRecord = getInventoryRecord(product.id)
                const inventoryLabel =
                  inventoryRecord?.trackingMode === 'tracked'
                    ? `${inventoryRecord.availableQuantity.toLocaleString('pt-BR')} ${
                        inventoryRecord.stockUnit === 'gram' ? 'g' : 'un.'
                      }`
                    : 'Não controlado'

                return (
                <tr key={product.id}>
                  <td>{product.id}</td>
                  <th scope="row">{product.name}</th>
                  <td>{product.sku}</td>
                  <td>
                    {getCategoryNameById(product.categoryId) ||
                      'Categoria desconhecida'}
                  </td>
                  <td>{inventoryLabel}</td>
                  <td>{SALE_TYPE_LABELS[product.saleType] ?? product.saleType}</td>
                  <td className="admin-price-cell">
                    {formatCurrencyFromCents(
                      product.pricePolicy.priceCents,
                      product.pricePolicy.currency,
                    )}
                    {PRICE_UNIT_LABELS[product.saleType] ?? ''}
                  </td>
                  <td>{STATUS_LABELS[product.status] ?? product.status}</td>
                  <td>{product.isAvailable ? 'Disponível' : 'Indisponível'}</td>
                  <td>{product.isFeatured ? 'Sim' : 'Não'}</td>
                  <td>{product.sortOrder ?? '—'}</td>
                  <td className="admin-row-actions">
                    <Link
                      className="admin-edit-link"
                      to={`/admin/products/${product.id}`}
                    >
                      Editar
                    </Link>
                    {product.status === 'draft' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        onClick={() =>
                          handleLifecycleAction(product.id, publishProduct)
                        }
                      >
                        Publicar
                      </button>
                    )}
                    {product.status === 'active' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        onClick={() =>
                          handleLifecycleAction(
                            product.id,
                            deactivateProduct,
                            'Inativar este produto? Ele deixará de aparecer no catálogo até ser reativado.',
                          )
                        }
                      >
                        Inativar
                      </button>
                    )}
                    {product.status === 'inactive' && (
                      <button
                        className="admin-lifecycle-button"
                        type="button"
                        onClick={() =>
                          handleLifecycleAction(product.id, reactivateProduct)
                        }
                      >
                        Reativar
                      </button>
                    )}
                    {product.status !== 'archived' && (
                      <button
                        className="admin-lifecycle-button admin-archive-button"
                        type="button"
                        onClick={() =>
                          handleLifecycleAction(
                            product.id,
                            archiveProduct,
                            'Arquivar este produto? Ele deixará de aparecer no catálogo e não poderá ser reativado nesta versão.',
                          )
                        }
                      >
                        Arquivar
                      </button>
                    )}
                  </td>
                </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  )
}

export default ProductListPage
