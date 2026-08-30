import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AdminToast from '../../components/AdminToast'
import { sortProductsByDisplayOrder } from '../../domain/productCatalog'
import { useAdminCatalogList } from '../../hooks/useAdminCatalogList'
import { formatCurrencyFromCents } from '../../utils/currency'

const SALE_TYPE_LABELS = { bulk: 'A granel', unit: 'Unidade' }
const PRICE_UNIT_LABELS = { bulk: '/kg', unit: '/un.' }
const STATUS_LABELS = {
  draft: 'Rascunho', active: 'Ativo', inactive: 'Inativo', archived: 'Arquivado',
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
  } = useAdminCatalogList()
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

  if (isLoading) {
    return (
      <main className="admin-products-page">
        <section className="empty-state" role="status">
          <h1>Carregando catálogo administrativo...</h1>
        </section>
      </main>
    )
  }

  if (error) {
    return (
      <main className="admin-products-page">
        <section className="empty-state" role="alert">
          <h1>Não foi possível carregar os produtos</h1>
          <p>{getAdminCatalogErrorMessage(error)}</p>
          <button className="admin-primary-button" type="button" onClick={reload}>
            Atualizar
          </button>
        </section>
      </main>
    )
  }

  return (
    <main className="admin-products-page">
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
          <button className="admin-primary-button" type="button" onClick={openCategoryForm}>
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

      <section className="admin-form-section" aria-labelledby="categories-title">
        <h2 id="categories-title">Categorias cadastradas: {categories.length}</h2>
        {categories.length === 0 ? (
          <p>Nenhuma categoria cadastrada.</p>
        ) : (
          <ul>
            {categories.map((category) => (
              <li key={category.id}>
                {category.name} — ordem {category.sortOrder}
              </li>
            ))}
          </ul>
        )}
      </section>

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
                      <td>{inventoryLabel}</td><td>{STATUS_LABELS[product.status]}</td>
                      <td>{product.isAvailable ? 'Disponível' : 'Indisponível'}</td>
                      <td>{product.isFeatured ? 'Sim' : 'Não'}</td>
                      <td>{product.sortOrder ?? '—'}</td>
                      <td><Link to={`/admin/products/${product.id}`}>Editar</Link></td>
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
