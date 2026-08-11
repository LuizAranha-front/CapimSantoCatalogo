import { useState } from 'react'
import { Link } from 'react-router-dom'
import { PRODUCTS } from '../data/products'
import { useCart } from '../context/CartContext'
import { WHATSAPP_STORE_CONFIG } from '../config/whatsapp'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function buildCartMessage(cartItems, orderNote, cartTotal) {
  const lines = []

  lines.push('Olá! Gostaria de fazer este pedido na Capim Santo:\n')

  cartItems.forEach((item) => {
    const product = PRODUCTS.find((candidate) => candidate.id === item.productId)

    if (!product) {
      return
    }

    const itemSubtotal = item.quantity * item.unitPrice

    lines.push(
      `• ${product.name} — ${item.weightGrams} g`,
      `Quantidade: ${item.quantity}`,
      `Subtotal: ${currencyFormatter.format(itemSubtotal)}`,
      '',
    )
  })

  lines.push(`Total: ${currencyFormatter.format(cartTotal)}`)

  if (orderNote.trim()) {
    lines.push('', 'Observação:', orderNote.trim())
  }

  return lines.join('\n')
}

function CartPage() {
  const { cartItems, increaseQuantity, decreaseQuantity, removeItem, cartTotal } =
    useCart()
  const [orderNote, setOrderNote] = useState('')

  const hasPhone = Boolean(
    WHATSAPP_STORE_CONFIG.phone && String(WHATSAPP_STORE_CONFIG.phone).trim(),
  )

  const handleFinalizeWhatsApp = () => {
    if (cartItems.length === 0 || !hasPhone) {
      return
    }

    const message = buildCartMessage(cartItems, orderNote, cartTotal)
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
              const product = PRODUCTS.find((candidate) => candidate.id === item.productId)

              if (!product) {
                return null
              }

              const itemSubtotal = item.quantity * item.unitPrice

              return (
                <article className="cart-line" key={item.itemKey}>
                  <div className="cart-product-name">
                    <span className="cart-product-title">{product.name}</span>
                    <span className="cart-product-weight">{item.weightGrams} g</span>
                  </div>

                  <div className="cart-price-block">
                    <span className="cart-label">Preço unitário</span>
                    <span className="cart-value">
                      {currencyFormatter.format(item.unitPrice)}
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
                      <span className="cart-quantity">{item.quantity}</span>
                      <button
                        type="button"
                        className="quantity-button"
                        onClick={() => increaseQuantity(item.itemKey)}
                        aria-label="Aumentar quantidade"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="cart-subtotal-block">
                    <span className="cart-label">Subtotal</span>
                    <span className="cart-value">
                      {currencyFormatter.format(itemSubtotal)}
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
                <button
                  type="button"
                  className="whatsapp-button"
                  onClick={handleFinalizeWhatsApp}
                  disabled={cartItems.length === 0 || !hasPhone}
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
              <strong>{currencyFormatter.format(cartTotal)}</strong>
            </div>
          </aside>
        </section>
      )}
    </main>
  )
}

export default CartPage
