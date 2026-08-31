import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useCatalog } from '../context/CatalogContext'
import { useCart } from '../context/CartContext'
import { useInventory } from '../context/InventoryContext'
import { BULK_SALE_CONFIG } from '../domain/bulkSaleConfig'
import { calculateBulkPriceCents } from '../domain/pricing'
import { canAddCartSelection } from '../domain/cartInventory'
import {
  isProductPubliclyVisible,
  isProductPurchasable,
} from '../domain/productAvailability'
import { formatCurrencyFromCents } from '../utils/currency'
import UnitPurchaseControls from '../components/UnitPurchaseControls'

function ProductDetail() {
  const { slug } = useParams()
  const {
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
    reloadCatalog,
    getProductBySlug,
    getCategoryNameById,
  } = useCatalog()
  const product = getProductBySlug(slug)
  const {
    addItem,
    cartItems,
    cartActionError,
    clearCartActionError,
  } = useCart()
  const {
    error: inventoryError,
    isLoading: isInventoryLoading,
    isReady: isInventoryReady,
    reloadInventory,
    getInventoryRecord,
  } = useInventory()

  const [selectedWeight, setSelectedWeight] = useState(BULK_SALE_CONFIG.minWeightGrams)
  const [showCustomWeight, setShowCustomWeight] = useState(false)
  const [customWeightValue, setCustomWeightValue] = useState('')
  const [customWeightError, setCustomWeightError] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalProductName, setModalProductName] = useState('')
  const [modalWeight, setModalWeight] = useState(null)
  const [modalQuantity, setModalQuantity] = useState(null)
  const [modalSaleType, setModalSaleType] = useState(null)
  const [modalUnitPriceCents, setModalUnitPriceCents] = useState(null)

  useEffect(() => {
    if (!isModalOpen) {
      return undefined
    }

    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsModalOpen(false)
      }
    }

    window.addEventListener('keydown', handleEscape)

    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [isModalOpen])

  if (!isCatalogReady) {
    return (
      <main className="product-detail-page">
        <section className="product-not-found" role={catalogError ? 'alert' : 'status'}>
          <h1>{catalogError ? 'Não foi possível carregar o catálogo.' : 'Carregando produto...'}</h1>
          {catalogError && (
            <button className="primary-button" type="button" onClick={reloadCatalog}>
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  if (!product || !isProductPubliclyVisible(product)) {
    return (
      <main className="product-detail-page">
        <section className="product-not-found">
          <h1>Produto não encontrado</h1>
          <p>O produto solicitado não está disponível no catálogo.</p>
          <Link className="back-link" to="/">
            Voltar ao catálogo
          </Link>
        </section>
      </main>
    )
  }

  const isBulkProduct = product.saleType === 'bulk'
  const hasValidBulkPrice =
    isBulkProduct && product.pricePolicy.mode === 'per_kg'
  const hasValidUnitPrice =
    product.saleType === 'unit' && product.pricePolicy.mode === 'per_unit'
  const inventoryRecord = getInventoryRecord(product.id)
  const canUseInventory =
    isInventoryReady && !isInventoryLoading && !inventoryError
  const purchaseDataReady =
    canUseInventory && !isCatalogLoading && !catalogError
  const isPurchasable =
    purchaseDataReady &&
    isProductPurchasable(product, inventoryRecord)
  const categoryName = getCategoryNameById(product.categoryId)

  const selectedWeightValue = showCustomWeight
    ? Number(customWeightValue)
    : selectedWeight

  const validCustomWeight =
    Number.isInteger(selectedWeightValue) &&
    selectedWeightValue >= BULK_SALE_CONFIG.minWeightGrams &&
    selectedWeightValue % BULK_SALE_CONFIG.stepGrams === 0

  const calculatedPriceCents =
    hasValidBulkPrice && validCustomWeight
      ? calculateBulkPriceCents(product.pricePolicy, selectedWeightValue)
      : null

  const closeModal = () => {
    setIsModalOpen(false)
  }

  const handleQuickWeight = (weight) => {
    clearCartActionError()
    setShowCustomWeight(false)
    setCustomWeightError('')
    setSelectedWeight(weight)
  }

  const handleAddToCart = () => {
    if (!isProductPurchasable(product, inventoryRecord)) {
      return
    }

    if (!isBulkProduct) {
      return
    }

    const weightToAdd = showCustomWeight
      ? Number(customWeightValue)
      : selectedWeight

    if (!Number.isInteger(weightToAdd)) {
      setCustomWeightError('Informe um peso válido.')
      return
    }

    if (weightToAdd < BULK_SALE_CONFIG.minWeightGrams) {
      setCustomWeightError(
        `O peso mínimo é de ${BULK_SALE_CONFIG.minWeightGrams} g.`,
      )
      return
    }

    if (weightToAdd % BULK_SALE_CONFIG.stepGrams !== 0) {
      setCustomWeightError(
        `O peso deve ser múltiplo de ${BULK_SALE_CONFIG.stepGrams} g.`,
      )
      return
    }

    const added = addItem(product.id, { weightGrams: weightToAdd })

    if (added) {
      const calculatedPriceForWeightCents = calculateBulkPriceCents(
        product.pricePolicy,
        weightToAdd,
      )

      setModalProductName(product.name)
      setModalWeight(weightToAdd)
      setModalQuantity(1)
      setModalSaleType('bulk')
      setModalUnitPriceCents(calculatedPriceForWeightCents)
      setIsModalOpen(true)
    }
  }

  const handleAddUnitToCart = (quantity) => {
    const added = addItem(product.id, { quantity })

    if (added) {
      setModalProductName(product.name)
      setModalWeight(null)
      setModalQuantity(quantity)
      setModalSaleType('unit')
      setModalUnitPriceCents(product.pricePolicy.priceCents)
      setIsModalOpen(true)
    }
  }

  const handleCustomWeight = (event) => {
    clearCartActionError()
    const rawValue = event.target.value
    setCustomWeightValue(rawValue)

    if (rawValue === '') {
      setCustomWeightError('Informe um peso válido.')
      return
    }

    const numericValue = Number(rawValue)

    if (!Number.isInteger(numericValue)) {
      setCustomWeightError('O peso deve ser um número inteiro em gramas.')
      return
    }

    if (numericValue < BULK_SALE_CONFIG.minWeightGrams) {
      setCustomWeightError(
        `O peso mínimo é de ${BULK_SALE_CONFIG.minWeightGrams} g.`,
      )
      return
    }

    if (numericValue % BULK_SALE_CONFIG.stepGrams !== 0) {
      setCustomWeightError(
        `O peso deve ser múltiplo de ${BULK_SALE_CONFIG.stepGrams} g.`,
      )
      return
    }

    setCustomWeightError('')
    setSelectedWeight(numericValue)
  }

  return (
    <main className="product-detail-page">
      <section className="product-detail-layout">
        <div className="detail-back">
          <Link className="back-link" to="/">
            ← Voltar ao catálogo
          </Link>
        </div>

        <section className="detail-content">
          <div className="detail-image-area">
            <div className="detail-image-frame">
              <img
                className="detail-image"
                src={product.imagePrimary}
                alt={product.name}
                onError={(event) => {
                  event.currentTarget.style.display = 'none'
                  event.currentTarget.nextSibling.style.display = 'flex'
                }}
              />
              <div className="detail-image-fallback">
                <span>{product.name}</span>
              </div>
            </div>
          </div>

          <article className="detail-info">
            <div className="detail-title-row">
              <div>
                <span className="detail-category">{categoryName}</span>
                <h1>{product.name}</h1>
              </div>
              <span className="detail-sale-type">
                {product.saleType === 'bulk' ? 'A granel' : 'Por unidade'}
              </span>
            </div>

            <p className="detail-description">{product.description}</p>

            {!purchaseDataReady && (
              <div className="detail-unavailable-notice" role="status">
                <p>
                  {catalogError || inventoryError
                    ? 'Não foi possível atualizar a disponibilidade.'
                    : 'Carregando disponibilidade...'}
                </p>
                {(catalogError || inventoryError) && (
                  <button
                    type="button"
                    onClick={catalogError ? reloadCatalog : reloadInventory}
                  >
                    Tentar novamente
                  </button>
                )}
              </div>
            )}

            {purchaseDataReady && !isPurchasable && (
              <p className="detail-unavailable-notice">Indisponível</p>
            )}

            <div className="detail-section">
              <h2>Uso sugerido</h2>
              <p>{product.usageSuggestion}</p>
            </div>

            {Array.isArray(product.ingredients) &&
              product.ingredients.length > 0 && (
                <div className="detail-section">
                  <h2>Ingredientes</h2>
                  <p>
                    {product.ingredients.join(', ')}
                    {/[.!?]$/.test(product.ingredients.at(-1)) ? '' : '.'}
                  </p>
                </div>
              )}

            {typeof product.glutenStatement === 'string' &&
              product.glutenStatement.trim().length > 0 && (
                <div className="detail-section">
                  <h2>Informação sobre glúten</h2>
                  <p>{product.glutenStatement}</p>
                </div>
              )}

            {product.properties.length > 0 && (
              <div className="detail-section">
                <h2>Benefícios e propriedades</h2>
                <ul className="detail-list">
                  {product.properties.map((property) => (
                    <li key={property}>{property}</li>
                  ))}
                </ul>
              </div>
            )}

            {product.cautions && product.cautions.length > 0 && (
              <div className="detail-section">
                <h2>Cuidados</h2>
                <ul className="detail-list">
                  {product.cautions.map((caution) => (
                    <li key={caution}>{caution}</li>
                  ))}
                </ul>
              </div>
            )}

            {hasValidBulkPrice && (
              <div className="price-per-kg">
                <span>Preço por kg:</span>
                <strong>
                  {formatCurrencyFromCents(
                    product.pricePolicy.priceCents,
                    product.pricePolicy.currency,
                  )}
                </strong>
              </div>
            )}

            {hasValidUnitPrice && (
              <div className="price-per-kg">
                <span>Preço por unidade:</span>
                <strong>
                  {formatCurrencyFromCents(
                    product.pricePolicy.priceCents,
                    product.pricePolicy.currency,
                  )}
                </strong>
              </div>
            )}

            {hasValidBulkPrice && (
              <section className="bulk-area">
                <div className="bulk-header">
                  <h2>Escolha o peso</h2>
                  <span className="bulk-rule">
                    Mínimo: {BULK_SALE_CONFIG.minWeightGrams} g
                  </span>
                </div>

                <div className="weight-shortcuts">
                  {BULK_SALE_CONFIG.quickWeightsGrams.map((weight) => (
                    <button
                      key={weight}
                      type="button"
                      className={`weight-button ${
                        selectedWeight === weight && !showCustomWeight ? 'selected' : ''
                      }`}
                      onClick={() => handleQuickWeight(weight)}
                    >
                      {weight} g
                    </button>
                  ))}

                  <button
                    type="button"
                    className={`weight-button ${showCustomWeight ? 'selected' : ''}`}
                    onClick={() => {
                      setShowCustomWeight(true)
                      setCustomWeightError('')
                    }}
                  >
                    Outro peso
                  </button>
                </div>

                {showCustomWeight && (
                  <div className="custom-weight-area">
                    <label htmlFor="custom-weight">Outro peso em gramas</label>
                    <input
                      id="custom-weight"
                      className="custom-weight-input"
                      type="number"
                      min={BULK_SALE_CONFIG.minWeightGrams}
                      step={BULK_SALE_CONFIG.stepGrams}
                      value={customWeightValue}
                      onChange={handleCustomWeight}
                      placeholder="Ex.: 150"
                    />
                    {customWeightError && (
                      <span className="error-message">{customWeightError}</span>
                    )}
                  </div>
                )}

                <div className="price-summary">
                  <span className="price-label">Preço estimado</span>
                  {validCustomWeight || showCustomWeight === false ? (
                    <span className="price-total">
                      {formatCurrencyFromCents(
                        calculatedPriceCents ??
                          calculateBulkPriceCents(product.pricePolicy, selectedWeight),
                        product.pricePolicy.currency,
                      )}
                    </span>
                  ) : (
                    <span className="price-total unavailable">--</span>
                  )}
                </div>

                <div className="add-cart-row">
                  <button
                    type="button"
                    className="add-cart-button"
                    onClick={handleAddToCart}
                    disabled={
                      !isPurchasable ||
                      (showCustomWeight && Boolean(customWeightError))
                    }
                  >
                    Adicionar ao carrinho
                  </button>
                </div>
              </section>
            )}

            {hasValidUnitPrice && (
              <UnitPurchaseControls
                product={product}
                isPurchasable={isPurchasable}
                onAdd={handleAddUnitToCart}
                onSelectionChange={clearCartActionError}
                canSelectQuantity={(quantity) =>
                  canUseInventory &&
                  canAddCartSelection({
                    cartItems,
                    product,
                    selection: { quantity },
                    inventoryRecord,
                  }).allowed
                }
              />
            )}

            {cartActionError && (
              <p className="detail-purchase-error" role="alert">
                {cartActionError}
              </p>
            )}

            {isModalOpen && (
              <div className="modal-overlay" onClick={closeModal}>
                <section
                  className="cart-modal"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="cart-modal-title"
                  onClick={(event) => event.stopPropagation()}
                >
                  <button
                    type="button"
                    className="modal-close-button"
                    aria-label="Fechar modal"
                    onClick={closeModal}
                  >
                    ×
                  </button>

                  <div className="modal-icon" aria-hidden="true">
                    ✓
                  </div>

                  <h2 id="cart-modal-title">Produto adicionado ao carrinho!</h2>

                  <div className="modal-product-details">
                    <div className="modal-detail-row">
                      <span className="modal-label">Produto</span>
                      <span className="modal-value">{modalProductName}</span>
                    </div>
                    {modalSaleType === 'bulk' && (
                      <div className="modal-detail-row">
                        <span className="modal-label">Peso selecionado</span>
                        <span className="modal-value">{modalWeight} g</span>
                      </div>
                    )}
                    {modalSaleType === 'unit' && (
                      <div className="modal-detail-row">
                        <span className="modal-label">Quantidade adicionada</span>
                        <span className="modal-value">
                          {modalQuantity}{' '}
                          {modalQuantity === 1 ? 'unidade' : 'unidades'}
                        </span>
                      </div>
                    )}
                    <div className="modal-detail-row">
                      <span className="modal-label">Preço correspondente</span>
                      <span className="modal-value">
                        {formatCurrencyFromCents(
                          modalUnitPriceCents,
                          product.pricePolicy.currency,
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="modal-actions">
                    <button
                      type="button"
                      className="modal-continue-button"
                      onClick={closeModal}
                    >
                      Continuar comprando
                    </button>
                    <Link className="modal-cart-link" to="/carrinho">
                      Ver carrinho
                    </Link>
                  </div>
                </section>
              </div>
            )}
          </article>
        </section>
      </section>
    </main>
  )
}

export default ProductDetail
