import { useState } from 'react'
import { formatCurrencyFromCents } from '../utils/currency'

function UnitPurchaseControls({ product, isPurchasable, onAdd }) {
  const [quantity, setQuantity] = useState(1)
  const subtotalCents = quantity * product.pricePolicy.priceCents

  return (
    <section className="unit-purchase-area">
      <div className="unit-quantity-row">
        <span className="unit-quantity-label">Quantidade</span>
        <div className="unit-quantity-controls">
          <button
            type="button"
            className="quantity-button"
            aria-label="Diminuir quantidade"
            onClick={() => setQuantity((current) => Math.max(1, current - 1))}
            disabled={quantity === 1}
          >
            −
          </button>
          <span className="unit-quantity-value">{quantity}</span>
          <button
            type="button"
            className="quantity-button"
            aria-label="Aumentar quantidade"
            onClick={() => setQuantity((current) => current + 1)}
          >
            +
          </button>
        </div>
      </div>

      <div className="price-summary">
        <span className="price-label">Subtotal</span>
        <span className="price-total">
          {formatCurrencyFromCents(
            subtotalCents,
            product.pricePolicy.currency,
          )}
        </span>
      </div>

      <div className="add-cart-row">
        <button
          type="button"
          className="add-cart-button"
          onClick={() => onAdd(quantity)}
          disabled={!isPurchasable}
        >
          Adicionar ao carrinho
        </button>
      </div>
    </section>
  )
}

export default UnitPurchaseControls
