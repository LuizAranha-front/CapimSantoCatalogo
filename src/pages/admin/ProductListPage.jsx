import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AdminToast from '../../components/AdminToast'
import AdminInventoryPanel from '../../components/AdminInventoryPanel'
import AdminNavigation from '../../components/AdminNavigation'
import { getProductLifecycleActions } from '../../domain/adminProductLifecycle'
import { sortProductsByDisplayOrder } from '../../domain/productCatalog'
import { useAdminCatalogList } from '../../hooks/useAdminCatalogList'
import { formatCurrencyFromCents } from '../../utils/currency'

const SALE_TYPE_LABELS = { bulk: 'A granel', unit: 'Unidade' }
const PRICE_UNIT_LABELS = { bulk: '/kg', unit: '/un.' }
const STATUS_LABELS = {
  draft: 'Rascunho', active: 'Ativo', inactive: 'Inativo', archived: 'Arquivado',
}
const LIFECYCLE_LABELS = {
  publish: 'Publicar', deactivate: 'Inativar', reactivate: 'Reativar', archive: 'Arquivar',
}
const LIFECYCLE_CONFIRMATIONS = {
  publish: 'Publicar este produto no catálogo?',
  deactivate: 'Inativar este produto?',
  reactivate: 'Reativar este produto?',
  archive: 'Arquivar este produto permanentemente? Esta ação é terminal.',
}

function getAdminCatalogErrorMessage(error) {
  if (error?.code === 'ACTIVE_ADMIN_REQUIRED') {
    return 'Seu acesso administrativo foi recusado. Entre novamente com um administrador ativo.'
  }
  if (error?.code === 'ADMIN_CATALOG_TRANSPORT_ERROR') {
    return 'O catálogo administrativo está indisponível. Verifique sua conexão e tente novamente.'
  }
  if (error?.code === 'MALFORMED_RESPONSE') {
    return 'O catálogo administrativo retornou uma resposta incompatível.'
  }
  return 'Não foi possível carregar o catálogo administrativo.'
}

function getCategoryMutationErrorMessage(error) {
  if (error?.code === 'INVALID_CATEGORY_NAME') {
    return error.message
  }
  if (error?.code === 'INVALID_CATEGORY_ID') {
    return 'O nome informado não pode gerar um identificador válido.'
  }
  if (error?.code === 'CATEGORY_ALREADY_EXISTS') {
    return 'Já existe uma categoria com esse nome.'
  }
  return getAdminCatalogErrorMessage(error)
}

function ProductListPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const [toast, setToast] = useState(() => location.state?.adminFlash ?? null)
  const [areCategoriesExpanded, setAreCategoriesExpanded] = useState(false)
  const closeToast = useCallback(() => setToast(null), [])
  useEffect(() => {
    if (!location.state?.adminFlash) return
    navigate(location.pathname, { replace: true, state: null })
  }, [location.pathname, location.state, navigate])
  const {
    categories,
    productEntries,
    isLoading,
    error,
    isCategoryFormOpen,
    categoryName,
    isCreatingCategory,
    categoryMutationError,
    categorySuccess,
    reload,
    openCategoryForm,
    cancelCategoryForm,
    setCategoryName,
    createCategory,
    lifecycleProductId,
    lifecycleError,
    lifecycleSuccess,
    lifecycleStaleProductIds,
    lifecycleConfirmationPending,
    changeProductLifecycle,
    inventoryProductId,
    inventoryQuantity,
    isUpdatingInventory,
    inventoryError,
    inventorySuccess,
    inventoryStaleProductId,
    inventoryConfirmationPending,
    openInventory,
    closeInventory,
    setInventoryQuantity,
    updateInventory,
    refreshInventory,
  } = useAdminCatalogList()
  useEffect(() => {
    if (lifecycleSuccess) setToast({ type: 'success', message: lifecycleSuccess })
  }, [lifecycleSuccess])
  useEffect(() => {
    if (!lifecycleError) return
    const messages = {
      STALE_PRODUCT_VERSION: 'Este produto mudou. Atualize os dados antes de tentar novamente.',
      INVALID_LIFECYCLE_TRANSITION: 'Esta transição de status não é permitida.',
      PUBLICATION_PRICE_REQUIRED: 'Informe um preço válido antes de publicar o produto.',
    }
    setToast({
      type: 'error',
      message: messages[lifecycleError.code] ?? 'Não foi possível alterar o status do produto.',
    })
  }, [lifecycleError])
  useEffect(() => {
    if (inventorySuccess) setToast({ type: 'success', message: inventorySuccess })
  }, [inventorySuccess])
  useEffect(() => {
    if (!inventoryError || inventoryError.code === 'INVALID_INVENTORY_QUANTITY') return
    const messages = {
      STALE_INVENTORY_VERSION: 'O estoque foi alterado desde que você abriu esta tela. Atualize os dados antes de tentar novamente.',
      PRODUCT_NOT_FOUND: 'O produto informado não foi encontrado.',
      INVALID_INVENTORY_DATA: 'Revise o modo de controle e a quantidade do estoque.',
    }
    setToast({
      type: 'error',
      message: messages[inventoryError.code] ?? 'Não foi possível atualizar o estoque.',
    })
  }, [inventoryError])
  const categoryNames = useMemo(
    () => new Map(categories.map((category) => [category.id, category.name])),
    [categories],
  )
  const inventoryByProductId = useMemo(
    () => new Map(productEntries.map(({ inventory }) => [inventory.productId, inventory])),
    [productEntries],
  )
  const products = useMemo(
    () => sortProductsByDisplayOrder(productEntries.map(({ product }) => product)),
    [productEntries],
  )
  const inventoryEntry = useMemo(
    () => productEntries.find(
      ({ product }) => String(product.id) === String(inventoryProductId),
    ) ?? null,
    [inventoryProductId, productEntries],
  )

  if (isLoading) {
    return (
      <main className="admin-products-page">
        <AdminNavigation />
        <section className="empty-state" role="status">
          <h1>Carregando catálogo administrativo...</h1>
        </section>
      </main>
    )
  }

  if (error) {
    return (
      <main className="admin-products-page">
        <AdminNavigation />
        <section className="empty-state" role="alert">
          <h1>{lifecycleConfirmationPending || inventoryConfirmationPending ? 'A alteração pode ter sido salva, mas não foi confirmada.' : 'Não foi possível carregar os produtos'}</h1>
          <p>{lifecycleConfirmationPending || inventoryConfirmationPending ? 'Atualize os dados antes de tentar outra ação.' : getAdminCatalogErrorMessage(error)}</p>
          <button className="admin-primary-button" type="button" onClick={reload}>
            Atualizar
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-products-page">
      <AdminNavigation />
      <AdminToast toast={toast} onClose={closeToast} />
      <header className="admin-products-header">
        <div>
          <p className="admin-eyebrow">Administração Cloud</p>
          <h1>Produtos</h1>
          <p className="admin-local-notice">
            Consulta do catálogo administrativo. Operações de alteração estarão
            disponíveis após a migração administrativa.
          </p>
        </div>
        <div className="admin-list-actions">
          <p className="admin-product-count">
            Produtos cadastrados: <strong>{products.length}</strong>
          </p>
          <button className="admin-secondary-button" type="button" onClick={reload}>
            Atualizar
          </button>
          <button className="admin-secondary-button admin-category-button" type="button" onClick={openCategoryForm}>
            Nova categoria
          </button>
          <Link className="admin-primary-button" to="/admin/products/new">Novo produto</Link>
        </div>
      </header>

      {categorySuccess && (
        <p className="admin-action-success" role="status">{categorySuccess}</p>
      )}

      {isCategoryFormOpen && (
        <form
          className="admin-form-section"
          onSubmit={(event) => {
            event.preventDefault()
            void createCategory()
          }}
        >
          <h2>Nova categoria</h2>
          <label htmlFor="admin-category-name">Nome da categoria</label>
          <input
            id="admin-category-name"
            type="text"
            value={categoryName}
            maxLength={160}
            disabled={isCreatingCategory}
            onChange={(event) => setCategoryName(event.target.value)}
          />
          {categoryMutationError && (
            <p className="admin-form-error" role="alert">
              {getCategoryMutationErrorMessage(categoryMutationError)}
            </p>
          )}
          <div className="admin-form-actions">
            <button
              className="admin-secondary-button"
              type="button"
              disabled={isCreatingCategory}
              onClick={cancelCategoryForm}
            >
              Cancelar
            </button>
            <button
              className="admin-primary-button"
              type="submit"
              disabled={isCreatingCategory}
            >
              {isCreatingCategory ? 'Criando...' : 'Criar categoria'}
            </button>
          </div>
        </form>
      )}

      <section className="admin-form-section admin-categories-section" aria-labelledby="categories-title">
        <div className="admin-categories-heading">
          <h2 id="categories-title">Categorias cadastradas: {categories.length}</h2>
          {categories.length > 0 && (
            <button
              className="admin-secondary-button"
              type="button"
              aria-expanded={areCategoriesExpanded}
              aria-controls="admin-categories-region"
              onClick={() => setAreCategoriesExpanded((current) => !current)}
            >
              {areCategoriesExpanded ? 'Ocultar categorias' : 'Mostrar categorias'}
            </button>
          )}
        </div>
        <div
          id="admin-categories-region"
          role="region"
          aria-labelledby="categories-title"
          hidden={!areCategoriesExpanded}
        >
          {categories.length === 0 ? (
            <p>Nenhuma categoria cadastrada.</p>
          ) : (
            <ul className="admin-categories-grid">
              {categories.map((category) => (
                <li key={category.id}>
                  <strong>{category.name}</strong>
                  <span>Ordem {category.sortOrder}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      <AdminInventoryPanel
        entry={inventoryEntry}
        quantity={inventoryQuantity}
        isUpdating={isUpdatingInventory}
        error={inventoryError}
        stale={String(inventoryStaleProductId) === String(inventoryProductId)}
        confirmationPending={inventoryConfirmationPending}
        onQuantityChange={setInventoryQuantity}
        onSaveTracked={() => void updateInventory(inventoryProductId, 'tracked')}
        onDisableTracking={() => void updateInventory(inventoryProductId, 'untracked')}
        onReload={() => void refreshInventory(inventoryProductId)}
        onClose={closeInventory}
      />

      {products.length === 0 ? (
        <section className="empty-state" role="status">
          <h2>Nenhum produto cadastrado</h2>
          <p>O catálogo administrativo está vazio.</p>
        </section>
      ) : (
        <section className="admin-products-panel" aria-labelledby="products-table-title">
          <h2 id="products-table-title" className="visually-hidden">
            Lista de produtos cadastrados
          </h2>
          <div className="admin-table-scroll">
            <table className="admin-products-table">
              <thead>
                <tr>
                  <th scope="col">ID</th><th scope="col">Produto</th>
                  <th scope="col">SKU</th><th scope="col">Categoria</th>
                  <th scope="col">Venda</th><th scope="col">Preço</th>
                  <th scope="col">Estoque</th><th scope="col">Status</th>
                  <th scope="col">Disponível</th><th scope="col">Destaque</th>
                  <th scope="col">Ordem</th><th scope="col">Ações</th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => {
                  const inventory = inventoryByProductId.get(product.id)
                  const inventoryLabel = inventory.trackingMode === 'tracked'
                    ? `${inventory.availableQuantity.toLocaleString('pt-BR')} ${
                        inventory.stockUnit === 'gram' ? 'g' : 'un.'
                      }`
                    : 'Não controlado'
                  const lifecycleActions = getProductLifecycleActions(product.status)
                  const isLifecyclePending = lifecycleProductId === product.id
                  const isLifecycleStale = lifecycleStaleProductIds.some(
                    (productId) => String(productId) === String(product.id),
                  )
                  return (
                    <tr key={product.id}>
                      <td>{product.id}</td><th scope="row">{product.name}</th>
                      <td>{product.sku}</td><td>{categoryNames.get(product.categoryId)}</td>
                      <td>{SALE_TYPE_LABELS[product.saleType]}</td>
                      <td className="admin-price-cell">
                        {formatCurrencyFromCents(
                          product.pricePolicy.priceCents,
                          product.pricePolicy.currency,
                        )}
                        {PRICE_UNIT_LABELS[product.saleType]}
                      </td>
                      <td className="admin-stock-cell">{inventoryLabel}</td>
                      <td><span className={`admin-status-badge admin-status-${product.status}`}>{STATUS_LABELS[product.status]}</span></td>
                      <td><span className={`admin-availability-badge ${product.isAvailable ? 'is-available' : 'is-unavailable'}`}>{product.isAvailable ? 'Disponível' : 'Indisponível'}</span></td>
                      <td>{product.isFeatured ? 'Sim' : 'Não'}</td>
                      <td>{product.sortOrder ?? '—'}</td>
                      <td>
                        <div className="admin-row-actions">
                          <Link className="admin-edit-link" to={`/admin/products/${product.id}`}>Editar</Link>
                          {product.status !== 'archived' && (
                            <button
                              type="button"
                              className="admin-row-button"
                              disabled={isUpdatingInventory || inventoryConfirmationPending}
                              onClick={() => openInventory(product.id)}
                            >
                              Estoque
                            </button>
                          )}
                          {lifecycleActions.map((action) => (
                            <button
                              key={action}
                              type="button"
                              className={`admin-lifecycle-button ${action === 'archive' ? 'admin-archive-button' : action === 'deactivate' ? 'admin-deactivate-button' : ''}`}
                              disabled={lifecycleProductId !== null || isLifecycleStale || lifecycleConfirmationPending || (action === 'publish' && product.pricePolicy.priceCents <= 0)}
                              onClick={() => {
                                if (!window.confirm(LIFECYCLE_CONFIRMATIONS[action])) return
                                void changeProductLifecycle(product.id, action)
                              }}
                            >
                              {isLifecyclePending ? 'Processando...' : LIFECYCLE_LABELS[action]}
                            </button>
                          ))}
                          {isLifecycleStale && (
                            <div className="admin-form-error" role="alert">
                              <p>Este produto foi alterado desde que você abriu a página.</p>
                              <button className="admin-secondary-button" type="button" onClick={reload}>
                                Atualizar dados
                              </button>
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </main>
  )
}

export default ProductListPage
