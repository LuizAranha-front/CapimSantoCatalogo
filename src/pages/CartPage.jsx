import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useCatalog } from '../context/CatalogContext'
import { useCart } from '../context/CartContext'
import { useInventory } from '../context/InventoryContext'
import { WHATSAPP_STORE_CONFIG } from '../config/whatsapp'
import {
  canAddCartSelection,
  getCartInventoryIssues,
} from '../domain/cartInventory'
import { isProductPurchasable } from '../domain/productAvailability'
import { buildCartMessage } from '../utils/cartMessage'
import { formatCurrencyFromCents } from '../utils/currency'

function CartPage() {
  const {
    products,
    error: catalogError,
    isLoading: isCatalogLoading,
    isReady: isCatalogReady,
    reloadCatalog,
    getProductById,
  } = useCatalog()
  const {
    cartItems,
    increaseQuantity,
    decreaseQuantity,
    removeItem,
    cartTotalCents,
    cartActionError,
    isHydrated: isCartHydrated,
  } = useCart()
  const {
    inventoryRecords,
    error: inventoryError,
    isLoading: isInventoryLoading,
    isReady: isInventoryReady,
    reloadInventory,
    getInventoryRecord,
  } = useInventory()
  const [orderNote, setOrderNote] = useState('')

  const hasPhone = Boolean(
    WHATSAPP_STORE_CONFIG.phone && String(WHATSAPP_STORE_CONFIG.phone).trim(),
  )
  const dataReady =
    isCatalogReady &&
    !isCatalogLoading &&
    !catalogError &&
    isInventoryReady &&
    !isInventoryLoading &&
    !inventoryError &&
    isCartHydrated

  if (!isCatalogReady || !isInventoryReady || !isCartHydrated) {
    const loadError = catalogError || inventoryError

    return (
      <main className="cart-page">
        <section className="cart-empty" role={loadError ? 'alert' : 'status'}>
          <h1>{loadError ? 'Não foi possível carregar o carrinho.' : 'Carregando carrinho...'}</h1>
          {loadError && (
            <button
              className="primary-button"
              type="button"
              onClick={catalogError ? reloadCatalog : reloadInventory}
            >
              Tentar novamente
            </button>
          )}
        </section>
      </main>
    )
  }

  const inventoryIssues = getCartInventoryIssues(
    cartItems,
    products,
    inventoryRecords,
  )
  const inventoryIssuesByProductId = new Map(
    inventoryIssues.map((issue) => [issue.productId, issue]),
  )
  const hasInventoryIssues = inventoryIssues.length > 0
  const hasUnpurchasableItems = cartItems.some((item) => {
    const product = getProductById(item.productId)

    return (
      !inventoryIssuesByProductId.has(item.productId) &&
      !isProductPurchasable(product, getInventoryRecord(item.productId))
    )
  })

  const handleFinalizeWhatsApp = () => {
    if (
      cartItems.length === 0 ||
      !dataReady ||
      !hasPhone ||
      hasUnpurchasableItems ||
      hasInventoryIssues
    ) {
      return
    }

    const message = buildCartMessage(
      cartItems,
      products,
      orderNote,
      cartTotalCents,
    )
    const phone = String(WHATSAPP_STORE_CONFIG.phone).trim().replace(/\D/g, '')

    if (!phone) {
      return
    }

    const whatsappUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`
    window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
  }

  return (
    <main className="cart-page">
      <div className="cart-page-header">
        <div>
          <h1>Carrinho</h1>
          <p className="cart-subtitle">Produtos selecionados</p>
        </div>
        <Link className="continue-shopping-link" to="/">
          Continuar comprando
        </Link>
      </div>

      {!dataReady && (
        <section className="cart-empty" role="status">
          <p>
            {catalogError || inventoryError
              ? 'Os dados do carrinho podem estar desatualizados.'
              : 'Atualizando dados do carrinho...'}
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

      {cartItems.length === 0 && (
        <section className="cart-empty">
          <p>Seu carrinho está vazio.</p>
          <Link className="primary-button" to="/">
            Voltar ao catálogo
          </Link>
        </section>
      )}

      {cartItems.length > 0 && (
        <section className="cart-content">
          <div className="cart-list">
            {cartItems.map((item) => {
              const product = getProductById(item.productId)

              if (!product) {
                return null
              }

              const isPurchasable = isProductPurchasable(
                product,
                getInventoryRecord(item.productId),
              )
              const inventoryIssue = inventoryIssuesByProductId.get(
                item.productId,
              )
              const increaseSelection =
                item.saleType === 'bulk'
                  ? { weightGrams: item.weightGrams }
                  : { quantity: 1 }
              const canIncrease = canAddCartSelection({
                cartItems,
                product,
                selection: increaseSelection,
                inventoryRecord: getInventoryRecord(item.productId),
              }).allowed
              const itemSubtotalCents = item.quantity * item.unitPriceCents

              return (
                <article
                  className={`cart-line ${
                    !isPurchasable || inventoryIssue
                      ? 'cart-line-unavailable'
                      : ''
                  }`}
                  key={item.itemKey}
                >
                  <div className="cart-product-name">
                    <span className="cart-product-title">{product.name}</span>
                    {item.saleType === 'bulk' && (
                      <span className="cart-product-weight">
                        {item.weightGrams} g
                      </span>
                    )}
                    {item.saleType === 'unit' && (
                      <span className="cart-product-weight">
                        {item.quantity} un.
                      </span>
                    )}
                    {!isPurchasable && (
                      <span className="cart-unavailable-badge">Indisponível</span>
                    )}
                    {inventoryIssue && (
                      <span className="cart-inventory-warning">
                        O total deste produto no carrinho excede o estoque
                        disponível:{' '}
                        {inventoryIssue.availableQuantity.toLocaleString('pt-BR')}{' '}
                        {inventoryIssue.stockUnit === 'gram' ? 'g' : 'un.'}
                      </span>
                    )}
                  </div>

                  <div className="cart-price-block">
                    <span className="cart-label">
                      {item.saleType === 'unit'
                        ? 'Preço por unidade'
                        : 'Preço unitário'}
                    </span>
                    <span className="cart-value">
                      {formatCurrencyFromCents(item.unitPriceCents)}
                      {item.saleType === 'unit' ? '/un.' : ''}
                    </span>
                  </div>

                  <div className="cart-quantity-block">
                    <span className="cart-label">Quantidade</span>
                    <div className="quantity-controls">
                      <button
                        type="button"
                        className="quantity-button"
                        onClick={() => decreaseQuantity(item.itemKey)}
                        aria-label="Diminuir quantidade"
                      >
                        −
                      </button>
                      <span className="cart-quantity">
                        {item.quantity}
                        {item.saleType === 'unit' ? ' un.' : ''}
                      </span>
                      <button
                        type="button"
                        className="quantity-button"
                        onClick={() => increaseQuantity(item.itemKey)}
                        aria-label="Aumentar quantidade"
                        disabled={!dataReady || !isPurchasable || !canIncrease}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="cart-subtotal-block">
                    <span className="cart-label">Subtotal</span>
                    <span className="cart-value">
                      {formatCurrencyFromCents(itemSubtotalCents)}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="remove-button"
                    onClick={() => removeItem(item.itemKey)}
                  >
                    Remover
                  </button>
                </article>
              )
            })}

            <section className="checkout-panel">
              <label className="order-notes-label" htmlFor="order-notes">
                Observações do pedido
              </label>
              <textarea
                id="order-notes"
                className="order-notes-textarea"
                placeholder="Ex.: Separar os produtos em embalagens individuais"
                value={orderNote}
                onChange={(event) => setOrderNote(event.target.value)}
              />

              <div className="whatsapp-action-block">
                {!hasPhone && (
                  <span className="whatsapp-config-warning">
                    WhatsApp da loja ainda não configurado.
                  </span>
                )}
                {hasUnpurchasableItems && (
                  <p className="cart-availability-warning">
                    Há produtos indisponíveis no carrinho. Remova-os ou ajuste o
                    pedido antes de finalizar.
                  </p>
                )}
                {hasInventoryIssues && (
                  <p className="cart-availability-warning">
                    Alguns itens ultrapassam o estoque disponível. Ajuste as
                    quantidades antes de finalizar.
                  </p>
                )}
                {cartActionError && (
                  <p className="cart-availability-warning" role="alert">
                    {cartActionError}
                  </p>
                )}
                <button
                  type="button"
                  className="whatsapp-button"
                  onClick={handleFinalizeWhatsApp}
                  disabled={
                    cartItems.length === 0 ||
                    !dataReady ||
                    !hasPhone ||
                    hasUnpurchasableItems ||
                    hasInventoryIssues
                  }
                >
                  Finalizar pedido pelo WhatsApp
                </button>
              </div>
            </section>
          </div>

          <aside className="cart-summary">
            <h2>Resumo</h2>
            <div className="summary-row">
              <span>Total</span>
              <strong>{formatCurrencyFromCents(cartTotalCents)}</strong>
            </div>
          </aside>
        </section>
      )}
    </main>
  )
}

export default CartPage
