import AdminAnalyticsPage from './pages/admin/AdminAnalyticsPage.jsx'
import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, Route, Routes } from 'react-router-dom'
import './App.css'
import ProductDetail from './pages/ProductDetail'
import CartPage from './pages/CartPage'
import CheckoutPage from './pages/CheckoutPage'
import ProductListPage from './pages/admin/ProductListPage'
import CloudProductCreatePage from './pages/admin/CloudProductCreatePage'
import CloudProductEditPage from './pages/admin/CloudProductEditPage'
import AdminOrderListPage from './pages/admin/AdminOrderListPage'
import AdminOrderDetailPage from './pages/admin/AdminOrderDetailPage'
import AdminLoginPage from './pages/admin/AdminLoginPage'
import AdminUnauthorizedPage from './pages/admin/AdminUnauthorizedPage'
import { useCatalog } from './context/CatalogContext'
import { useCart } from './context/CartContext'
import { CartProvider } from './context/CartProvider'
import { useInventory } from './context/InventoryContext'
import { PublicCatalogDataProvider } from './context/PublicCatalogDataProvider'
import { BULK_SALE_CONFIG } from './domain/bulkSaleConfig'
import { calculateBulkPriceCents } from './domain/pricing'
import {
  getPublicCatalogCategories,
  sortProductsByDisplayOrder,
} from './domain/productCatalog'
import {
  isProductPubliclyVisible,
  isProductPurchasable,
} from './domain/productAvailability'
import { getPublicCatalogRepository } from './repositories'
import { formatCurrencyFromCents } from './utils/currency'
import AdminRouteGuard from './components/AdminRouteGuard'

function normalizeText(value = '') {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

function CatalogPage() {
  const {
    products,
    categories,
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
    reloadCatalog,
    getCategoryNameById,
  } = useCatalog()
  const {
    error: inventoryError,
    isLoading: isInventoryLoading,
    isReady: isInventoryReady,
    reloadInventory,
    getInventoryRecord,
  } = useInventory()
  const { cartTotalQuantity, isHydrated: isCartHydrated } = useCart()
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedCategoryId, setSelectedCategoryId] = useState('all')

  const normalizedSearchTerm = normalizeText(searchTerm)
  const publicCatalogCategories = useMemo(
    () => getPublicCatalogCategories(categories, products),
    [categories, products],
  )

  useEffect(() => {
    if (
      selectedCategoryId !== 'all' &&
      !publicCatalogCategories.some(
        (category) => category.id === selectedCategoryId,
      )
    ) {
      setSelectedCategoryId('all')
    }
  }, [publicCatalogCategories, selectedCategoryId])

  const filteredProducts = useMemo(() => {
    const matchingProducts = products.filter((product) => {
      if (!isProductPubliclyVisible(product)) {
        return false
      }

      const matchesCategory =
        selectedCategoryId === 'all' || product.categoryId === selectedCategoryId

      const productNameMatches = normalizeText(product.name).includes(
        normalizedSearchTerm,
      )

      return matchesCategory && productNameMatches
    })

    return sortProductsByDisplayOrder(matchingProducts)
  }, [products, selectedCategoryId, normalizedSearchTerm])

  if (!isCatalogReady) {
    return (
      <main className="catalog-page">
        <section className="empty-state" role={catalogError ? 'alert' : 'status'}>
          <h1>{catalogError ? 'Não foi possível carregar o catálogo.' : 'Carregando produtos...'}</h1>
          {catalogError && (
            <button className="primary-button" type="button" onClick={reloadCatalog}>
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  if (!isInventoryReady) {
    return (
      <main className="catalog-page">
        <section className="empty-state" role={inventoryError ? 'alert' : 'status'}>
          <h1>{inventoryError ? 'Não foi possível carregar o estoque.' : 'Carregando disponibilidade...'}</h1>
          {inventoryError && (
            <button className="primary-button" type="button" onClick={reloadInventory}>
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  return (
    <main className="catalog-page">
      <header className="catalog-header">
        <div className="brand-block">
          <p className="brand-tag">Capim Santo</p>
          <h1>Capim Santo</h1>
          <h2>Produtos Naturais</h2>
        </div>

        <Link to="/carrinho" className="cart-area" aria-label="Carrinho visual">
          <span className="cart-icon" aria-hidden="true">
            🛒
          </span>
          <span className="cart-count">
            {isCartHydrated ? cartTotalQuantity : '…'}
          </span>
        </Link>
      </header>

      <section className="catalog-content">
        {(isCatalogLoading || catalogError || isInventoryLoading || inventoryError) && (
          <section className="empty-state" role="status">
            <p>
              {catalogError || inventoryError
                ? 'Os dados exibidos podem estar desatualizados.'
                : 'Atualizando dados...'}
            </p>
            {(catalogError || inventoryError) && (
              <button
                className="primary-button"
                type="button"
                onClick={catalogError ? reloadCatalog : reloadInventory}
              >
                Tentar novamente
              </button>
            )}
          </section>
        )}
        <section className="search-section">
          <label className="search-label" htmlFor="product-search">
            <span className="visually-hidden">Pesquisa de produtos</span>
          </label>
          <div className="search-field-wrap">
            <span className="search-icon" aria-hidden="true">
              🔍
            </span>
            <input
              id="product-search"
              className="search-input"
              type="search"
              placeholder="Pesquisar produtos..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>
        </section>

        <section className="category-section">
          <div className="category-list" aria-label="Categorias de produtos">
            <button
              type="button"
              className={`category-button ${selectedCategoryId === 'all' ? 'active' : ''}`}
              onClick={() => setSelectedCategoryId('all')}
            >
              Todos
            </button>

            {publicCatalogCategories.map((category) => (
              <button
                key={category.id}
                type="button"
                className={`category-button ${selectedCategoryId === category.id ? 'active' : ''}`}
                onClick={() => setSelectedCategoryId(category.id)}
              >
                {category.name}
              </button>
            ))}
          </div>
        </section>

        <section className="products-section">
          <div className="section-title-row">
            <h2>Nossos Produtos</h2>
          </div>

          <div className="product-grid">
            {filteredProducts.map((product) => {
              const isPurchasable = isProductPurchasable(
                product,
                getInventoryRecord(product.id),
              )
              const hasValidBulkPrice =
                product.saleType === 'bulk' &&
                product.pricePolicy.mode === 'per_kg'
              const hasValidUnitPrice =
                product.saleType === 'unit' &&
                product.pricePolicy.mode === 'per_unit'
              const firstPriceCents = hasValidBulkPrice
                ? calculateBulkPriceCents(
                    product.pricePolicy,
                    BULK_SALE_CONFIG.minWeightGrams,
                  )
                : null

              return (
                <article
                  className={`product-card ${!isPurchasable ? 'product-card-unavailable' : ''}`}
                  key={product.id}
                >
                  <div className="product-image-wrap">
                    <img
                      className="product-image"
                      src={product.imagePrimary}
                      alt=""
                      onError={(event) => {
                        event.currentTarget.style.display = 'none'
                        event.currentTarget.nextSibling.style.display = 'flex'
                      }}
                    />
                    <div className="image-fallback">
                      <span>Capim Santo</span>
                    </div>
                  </div>

                  <div className="product-details">
                    <div className="product-title-row">
                      <h3>{product.name}</h3>
                      <span className="category-badge">
                        {getCategoryNameById(product.categoryId)}
                      </span>
                    </div>

                    <div className="sale-row">
                      <span className="sale-type">
                        {product.saleType === 'bulk' ? 'A granel' : 'Por unidade'}
                      </span>
                      {!isPurchasable && (
                        <span className="unavailable-badge">Indisponível</span>
                      )}
                    </div>

                    {hasValidBulkPrice && (
                      <p className="price-line">
                        <span className="price-prefix">A partir de</span>{' '}
                        <span className="price-highlight">
                          {formatCurrencyFromCents(
                            firstPriceCents,
                            product.pricePolicy.currency,
                          )}
                        </span>{' '}
                        <span className="price-unit">
                          / {BULK_SALE_CONFIG.minWeightGrams} g
                        </span>
                      </p>
                    )}

                    {hasValidUnitPrice && (
                      <p className="price-line">
                        <span className="price-highlight">
                          {formatCurrencyFromCents(
                            product.pricePolicy.priceCents,
                            product.pricePolicy.currency,
                          )}
                        </span>
                        <span className="price-unit">/un.</span>
                      </p>
                    )}

                    <Link to={`/produto/${product.slug}`} className="product-button">
                      Ver produto
                    </Link>
                  </div>
                </article>
              )
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div className="empty-state">
              <p>Nenhum produto encontrado.</p>
            </div>
          )}
        </section>
      </section>
    </main>
  )
}

function App() {
  return (
    <PublicCatalogDataProvider repositoryLoader={getPublicCatalogRepository}>
      <CartProvider>
          <Routes>
            <Route path="/" element={<CatalogPage />} />
            <Route path="/produto/:slug" element={<ProductDetail />} />
            <Route path="/carrinho" element={<CartPage />} />
            <Route path="/checkout" element={<CheckoutPage />} />
            <Route element={<AdminRouteGuard />}>
              <Route path="/admin/analytics" element={<AdminAnalyticsPage />} />
              <Route path="/admin/products" element={<ProductListPage />} />
              <Route path="/admin/products/new" element={<CloudProductCreatePage />} />
              <Route path="/admin/products/:id" element={<CloudProductEditPage />} />
              <Route path="/admin/orders" element={<AdminOrderListPage />} />
              <Route path="/admin/orders/:id" element={<AdminOrderDetailPage />} />
            </Route>
            <Route path="/admin/login" element={<AdminLoginPage />} />
            <Route path="/admin/mfa/setup" element={<Navigate to="/admin/login" replace />} />
            <Route path="/admin/mfa" element={<Navigate to="/admin/login" replace />} />
            <Route path="/admin/unauthorized" element={<AdminUnauthorizedPage />} />
          </Routes>
      </CartProvider>
    </PublicCatalogDataProvider>
  )
}

export default App
