import { useCallback, useEffect, useRef, useState } from 'react'
import { createCheckoutAnalyticsComposition } from '../composition/createCheckoutAnalyticsComposition.js'
import { Link } from 'react-router-dom'
import { WHATSAPP_STORE_CONFIG } from '../config/whatsapp'
import { useCatalog } from '../context/CatalogContext'
import { useCart } from '../context/CartContext'
import { useInventory } from '../context/InventoryContext'
import { getCartInventoryIssues } from '../domain/cartInventory'
import { BrazilianPhoneError } from '../domain/brazilianPhone'
import { createCheckoutReviewInput } from '../domain/checkoutReview'
import { isProductPurchasable } from '../domain/productAvailability'
import { getOrderRepository } from '../repositories'
import { createCheckoutController } from '../services/checkoutController'
import {
  buildWhatsAppOrderUrl,
  CheckoutSubmission,
  getCheckoutErrorMessage,
} from '../services/publicCheckout'
import { formatCurrencyFromCents } from '../utils/currency'
import { getBackendConfig } from '../config/backendConfig'
import TurnstileChallenge from '../components/TurnstileChallenge'

function OrderItems({ items, serverValues = false }) {
  return (
    <div className="checkout-review-items">
      {items.map((item) => (
        <article className="checkout-review-line" key={item.itemKey ?? `${item.productId}:${item.weightGrams ?? 'unit'}`}>
          <div>
            <strong>{item.productName}</strong>
            <span>
              {item.saleType === 'bulk' ? `${item.weightGrams} g` : 'Por unidade'} · quantidade {item.quantity}
            </span>
            {serverValues && (
              <span>Preço da seleção: {formatCurrencyFromCents(item.selectionPriceCents)}</span>
            )}
          </div>
          <span>
            {formatCurrencyFromCents(
              serverValues ? item.lineTotalCents : item.quantity * item.unitPriceCents,
            )}
          </span>
        </article>
      ))}
    </div>
  )
}

function CheckoutSuccess({ order }) {
  const whatsappUrl = buildWhatsAppOrderUrl(order, WHATSAPP_STORE_CONFIG.phone)

  const handleWhatsApp = () => {
    if (!whatsappUrl) return
    try {
      window.open(whatsappUrl, '_blank', 'noopener,noreferrer')
    } catch {
      // The order is already stored; a blocked popup must not change its state.
    }
  }

  return (
    <main className="checkout-page">
      <section className="checkout-success" aria-live="polite">
        <p className="checkout-eyebrow">Solicitação recebida</p>
        <h1>Recebemos sua solicitação de pedido.</h1>
        <p>Ela está pendente e ainda será confirmada pela loja.</p>
        <dl className="checkout-order-data">
          <div><dt>Código do pedido</dt><dd>{order.orderCode}</dd></div>
          <div><dt>Cliente</dt><dd>{order.customer.name}</dd></div>
          <div><dt>Telefone</dt><dd>{order.customer.phone}</dd></div>
          <div>
            <dt>Recebimento</dt>
            <dd>{order.fulfillment.type === 'pickup' ? 'Retirada' : 'Entrega'}</dd>
          </div>
          {order.fulfillment.type === 'delivery' && (
            <div>
              <dt>Endereço</dt>
              <dd>
                {order.fulfillment.street}, {order.fulfillment.number} — {order.fulfillment.neighborhood}
                {order.fulfillment.complement ? ` — ${order.fulfillment.complement}` : ''}
              </dd>
            </div>
          )}
          {order.notes && <div><dt>Observações</dt><dd>{order.notes}</dd></div>}
        </dl>
        <OrderItems items={order.items} serverValues />
        <div className="checkout-server-total">
          <span>Total calculado pela loja</span>
          <strong>{formatCurrencyFromCents(order.totalCents)}</strong>
        </div>
        <div className="checkout-actions">
          <button className="whatsapp-button" type="button" onClick={handleWhatsApp} disabled={!whatsappUrl}>
            Abrir WhatsApp
          </button>
          <Link className="continue-shopping-link" to="/">Voltar ao catálogo</Link>
        </div>
      </section>
    </main>
  )
}

function CheckoutPage() {
  const backendConfig = getBackendConfig()
  const challengeRequired = backendConfig.driver === 'http'
  const { products, error: catalogError, isLoading: catalogLoading, isReady: catalogReady, getProductById } = useCatalog()
  const { inventoryRecords, error: inventoryError, isLoading: inventoryLoading, isReady: inventoryReady, getInventoryRecord } = useInventory()
  const { cartItems, cartTotalCents, clearCart, isHydrated } = useCart()
  const [form, setForm] = useState({
    name: '', phone: '', fulfillmentType: '', street: '', number: '', neighborhood: '', complement: '', notes: '',
  })
  const [status, setStatus] = useState('EDIT')
  const [errorMessage, setErrorMessage] = useState('')
  const [reviewInput, setReviewInput] = useState(null)
  const [order, setOrder] = useState(null)
  const [challengeToken, setChallengeToken] = useState('')
  const [challengeGeneration, setChallengeGeneration] = useState(0)
  const sessionPromiseRef = useRef(null)
  const submittingRef = useRef(false)
  const [checkoutAnalytics] = useState(() => createCheckoutAnalyticsComposition())
  const handleChallengeToken = useCallback((token) => { setChallengeToken(token); setErrorMessage('') }, [])
  const handleChallengeUnavailable = useCallback(() => {
    setErrorMessage('A validaÃ§Ã£o estÃ¡ temporariamente indisponÃ­vel. Tente novamente.')
  }, [])

  const dataReady = catalogReady && !catalogLoading && !catalogError &&
    inventoryReady && !inventoryLoading && !inventoryError && isHydrated
  const inventoryIssues = dataReady
    ? getCartInventoryIssues(cartItems, products, inventoryRecords)
    : []
  const hasUnpurchasableItems = dataReady && cartItems.some((item) =>
    !isProductPurchasable(getProductById(item.productId), getInventoryRecord(item.productId)))
  const canSubmit = dataReady && cartItems.length > 0 && inventoryIssues.length === 0 && !hasUnpurchasableItems
  useEffect(() => {
    if (status !== 'SUCCESS') checkoutAnalytics.start(canSubmit)
  }, [checkoutAnalytics, canSubmit, status])

  const getSubmission = () => {
    sessionPromiseRef.current ??= getOrderRepository()
      .then((orderRepository) => new CheckoutSubmission(
        createCheckoutController({ orderRepository }),
      ))
      .catch((error) => {
        sessionPromiseRef.current = null
        throw error
      })
    return sessionPromiseRef.current
  }

  const updateField = (field) => (event) => {
    const value = event.target.value
    setForm((current) => ({ ...current, [field]: value }))
    setErrorMessage('')
  }

  const changeFulfillment = (event) => {
    const fulfillmentType = event.target.value
    setForm((current) => fulfillmentType === 'pickup'
      ? { ...current, fulfillmentType, street: '', number: '', neighborhood: '', complement: '' }
      : { ...current, fulfillmentType })
    setErrorMessage('')
  }

  const handleReview = (event) => {
    event.preventDefault()
    if (!canSubmit) return

    try {
      setReviewInput(createCheckoutReviewInput(form, cartItems))
      setErrorMessage('')
      setStatus('REVIEW')
    } catch (error) {
      setErrorMessage(
        error instanceof BrazilianPhoneError
          ? 'Informe um telefone válido com DDD.'
          : error.message,
      )
    }
  }

  const handleBackToEdit = () => {
    if (submittingRef.current) return
    setStatus('EDIT')
    setErrorMessage('')
  }

  const handleSubmit = async () => {
    if (submittingRef.current || !canSubmit || !reviewInput || (challengeRequired && !challengeToken)) return

    submittingRef.current = true
    setStatus('SUBMITTING')
    setErrorMessage('')

    try {
      const submission = await getSubmission()
      await submission.submit(reviewInput, {
        storeOrder: setOrder,
        clearCart,
        challengeToken,
        checkoutAttemptId: checkoutAnalytics.start(canSubmit),
      })
      checkoutAnalytics.complete()
      setStatus('SUCCESS')
    } catch (error) {
      setErrorMessage(getCheckoutErrorMessage(error))
      setStatus('REVIEW')
    } finally {
      if (challengeRequired) {
        setChallengeToken('')
        setChallengeGeneration((value) => value + 1)
      }
      submittingRef.current = false
    }
  }

  if (order && status === 'SUCCESS') return <CheckoutSuccess order={order} />

  if (!dataReady) {
    return (
      <main className="checkout-page"><section className="cart-empty" role="status">
        <h1>{catalogError || inventoryError ? 'Não foi possível carregar o checkout.' : 'Carregando checkout...'}</h1>
        <Link className="continue-shopping-link" to="/carrinho">Voltar ao carrinho</Link>
      </section></main>
    )
  }

  if (cartItems.length === 0 && !reviewInput) {
    return (
      <main className="checkout-page"><section className="cart-empty">
        <h1>Não há itens para finalizar.</h1>
        <p>Esta página não mantém os dados da solicitação após ser atualizada.</p>
        <p>Se você já enviou a solicitação, ela continua registrada na loja.</p>
        <Link className="primary-button" to="/">Voltar ao catálogo</Link>
      </section></main>
    )
  }

  const previewItems = cartItems.map((item) => ({
    ...item,
    productName: getProductById(item.productId)?.name ?? 'Produto indisponível',
  }))
  const disabled = status === 'SUBMITTING'

  if (reviewInput && (status === 'REVIEW' || status === 'SUBMITTING')) {
    const reviewItems = reviewInput.cartItems.map((item) => ({
      ...item,
      productName: getProductById(item.productId)?.name ?? 'Produto indisponível',
    }))
    const reviewTotalCents = reviewInput.cartItems.reduce(
      (total, item) => total + item.quantity * item.unitPriceCents,
      0,
    )

    return (
      <main className="checkout-page">
        <header className="cart-page-header">
          <div><h1>Revisar solicitação</h1><p className="cart-subtitle">Confira os dados antes do envio</p></div>
          {!disabled && <Link className="continue-shopping-link" to="/carrinho">Voltar ao carrinho</Link>}
        </header>
        <section className="checkout-review-before-submit">
          <div className="checkout-form-card checkout-review-details">
            <section>
              <h2>Dados do cliente</h2>
              <dl className="checkout-order-data">
                <div><dt>Nome</dt><dd>{reviewInput.customer.name}</dd></div>
                <div><dt>Telefone</dt><dd>{reviewInput.customer.phone}</dd></div>
              </dl>
            </section>
            <section>
              <h2>Forma de recebimento</h2>
              <dl className="checkout-order-data">
                <div><dt>Tipo</dt><dd>{reviewInput.fulfillment.type === 'pickup' ? 'Retirada' : 'Entrega'}</dd></div>
                {reviewInput.fulfillment.type === 'delivery' && (
                  <>
                    <div><dt>Rua/Avenida</dt><dd>{reviewInput.fulfillment.street}</dd></div>
                    <div><dt>Número</dt><dd>{reviewInput.fulfillment.number}</dd></div>
                    <div><dt>Bairro</dt><dd>{reviewInput.fulfillment.neighborhood}</dd></div>
                    {reviewInput.fulfillment.complement && <div><dt>Complemento</dt><dd>{reviewInput.fulfillment.complement}</dd></div>}
                  </>
                )}
              </dl>
            </section>
            {reviewInput.notes && (
              <section><h2>Observações</h2><p>{reviewInput.notes}</p></section>
            )}
          </div>
          <aside className="checkout-review-card">
            <h2>Pedido</h2>
            <p className="checkout-preview-note">O valor final será validado pela loja no envio da solicitação.</p>
            <OrderItems items={reviewItems} />
            <div className="checkout-server-total"><span>Total atual</span><strong>{formatCurrencyFromCents(reviewTotalCents)}</strong></div>
            {errorMessage && <p className="cart-availability-warning" role="alert">{errorMessage}</p>}
            {challengeRequired && (
              <TurnstileChallenge key={challengeGeneration} siteKey={backendConfig.turnstileSiteKey}
                onToken={handleChallengeToken} onUnavailable={handleChallengeUnavailable} />
            )}
            <div className="checkout-review-actions">
              <button className="continue-shopping-link" type="button" onClick={handleBackToEdit} disabled={disabled}>
                Voltar e corrigir
              </button>
              <button className="whatsapp-button" type="button" onClick={handleSubmit} disabled={disabled || !canSubmit || (challengeRequired && !challengeToken)}>
                {disabled ? 'Enviando solicitação...' : 'Confirmar e enviar solicitação'}
              </button>
            </div>
          </aside>
        </section>
      </main>
    )
  }

  return (
    <main className="checkout-page">
      <header className="cart-page-header">
        <div><h1>Checkout</h1><p className="cart-subtitle">Revise e envie sua solicitação</p></div>
        <Link className="continue-shopping-link" to="/carrinho">Voltar ao carrinho</Link>
      </header>
      <form className="checkout-layout" onSubmit={handleReview}>
        <div className="checkout-form-card">
          <fieldset disabled={disabled}>
            <legend>Seus dados</legend>
            <label className="checkout-field" htmlFor="checkout-name">Nome *</label>
            <input id="checkout-name" autoComplete="name" value={form.name} onChange={updateField('name')} required />
            <label className="checkout-field" htmlFor="checkout-phone">Telefone *</label>
            <input id="checkout-phone" type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={updateField('phone')} required />
          </fieldset>
          <fieldset disabled={disabled}>
            <legend>Forma de recebimento *</legend>
            <div className="checkout-radio-group">
              <label><input type="radio" name="fulfillment" value="pickup" checked={form.fulfillmentType === 'pickup'} onChange={changeFulfillment} /> Retirada</label>
              <label><input type="radio" name="fulfillment" value="delivery" checked={form.fulfillmentType === 'delivery'} onChange={changeFulfillment} /> Entrega</label>
            </div>
            {form.fulfillmentType === 'delivery' && (
              <div className="checkout-address-grid">
                <label className="checkout-field" htmlFor="checkout-street">Rua/Avenida *</label>
                <input id="checkout-street" autoComplete="address-line1" value={form.street} onChange={updateField('street')} required />
                <label className="checkout-field" htmlFor="checkout-number">Número *</label>
                <input id="checkout-number" autoComplete="address-line2" value={form.number} onChange={updateField('number')} required />
                <label className="checkout-field" htmlFor="checkout-neighborhood">Bairro *</label>
                <input id="checkout-neighborhood" value={form.neighborhood} onChange={updateField('neighborhood')} required />
                <label className="checkout-field" htmlFor="checkout-complement">Complemento</label>
                <input id="checkout-complement" value={form.complement} onChange={updateField('complement')} />
              </div>
            )}
          </fieldset>
          <fieldset disabled={disabled}>
            <legend>Observações</legend>
            <label className="visually-hidden" htmlFor="checkout-notes">Observações</label>
            <textarea id="checkout-notes" maxLength={500} value={form.notes} onChange={updateField('notes')} />
          </fieldset>
        </div>
        <aside className="checkout-review-card">
          <h2>Revisão do pedido</h2>
          <p className="checkout-preview-note">Valores atuais para revisão. O total final será calculado pela loja.</p>
          <OrderItems items={previewItems} />
          <div className="checkout-server-total"><span>Total atual</span><strong>{formatCurrencyFromCents(cartTotalCents)}</strong></div>
          {(inventoryIssues.length > 0 || hasUnpurchasableItems) && (
            <p className="cart-availability-warning" role="alert">Revise o carrinho: há itens indisponíveis ou acima do estoque atual.</p>
          )}
          {errorMessage && <p className="cart-availability-warning" role="alert">{errorMessage}</p>}
          <button className="whatsapp-button" type="submit" disabled={!canSubmit || disabled}>
            Revisar solicitação
          </button>
        </aside>
      </form>
    </main>
  )
}

export default CheckoutPage
