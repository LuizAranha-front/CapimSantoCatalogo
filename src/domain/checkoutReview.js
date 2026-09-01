import { BrazilianPhoneError } from './brazilianPhone.js'
import { buildOrderMaterial } from './orderPayload.js'

export class CheckoutReviewError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'CheckoutReviewError'
    this.code = code
  }
}

function required(value) {
  return typeof value === 'string' && value.trim().length > 0
}

export function createCheckoutReviewInput(form, cartItems) {
  if (!required(form?.name) || !required(form?.phone) || !required(form?.fulfillmentType)) {
    throw new CheckoutReviewError(
      'REQUIRED_FIELDS',
      'Preencha nome, telefone e escolha a forma de recebimento.',
    )
  }
  if (
    form.fulfillmentType === 'delivery' &&
    (!required(form.street) || !required(form.number) || !required(form.neighborhood))
  ) {
    throw new CheckoutReviewError(
      'DELIVERY_FIELDS',
      'Preencha rua/avenida, número e bairro para entrega.',
    )
  }

  const fulfillment = form.fulfillmentType === 'pickup'
    ? { type: 'pickup' }
    : {
        type: 'delivery',
        street: form.street,
        number: form.number,
        neighborhood: form.neighborhood,
        complement: form.complement,
      }

  let material
  try {
    material = buildOrderMaterial({
      customer: { name: form.name, phone: form.phone },
      fulfillment,
      cartItems,
      notes: form.notes,
    })
  } catch (error) {
    if (error instanceof BrazilianPhoneError) throw error
    throw new CheckoutReviewError('INVALID_CHECKOUT', 'Revise os dados da solicitação.')
  }

  return {
    customer: material.customer,
    fulfillment: material.fulfillment,
    cartItems: cartItems.map((item) => ({ ...item })),
    notes: material.notes ?? '',
  }
}
