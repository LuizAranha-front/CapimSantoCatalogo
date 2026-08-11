import { Link } from 'react-router-dom'
import { PRODUCTS } from '../data/products'
import { useCart } from '../context/CartContext'

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function CartPage() {
  const { cartItems, increaseQuantity, decreaseQuantity, removeItem, cartTotal } =
    useCart()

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
