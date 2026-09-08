import {
  buildOrderMaterial,
  buildOrderPayload,
  fingerprintOrderMaterial,
  generateOrderIdempotencyKey,
} from '../domain/orderPayload.js'

export class CheckoutControllerError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'CheckoutControllerError'
    this.kind = 'state'
    this.code = code
  }
}

export class CheckoutController {
  constructor({ orderRepository, generateIdempotencyKey = generateOrderIdempotencyKey }) {
    if (!orderRepository || typeof orderRepository.createOrder !== 'function') {
      throw new TypeError('orderRepository é obrigatório.')
    }
    if (typeof generateIdempotencyKey !== 'function') {
      throw new TypeError('generateIdempotencyKey é obrigatório.')
    }
    this.orderRepository = orderRepository
    this.generateIdempotencyKey = generateIdempotencyKey
    this.attempt = null
  }

  submit(input, transport = {}) {
    const material = buildOrderMaterial(input)
    const fingerprint = fingerprintOrderMaterial(material)

    if (this.attempt?.inFlight) {
      if (this.attempt.fingerprint === fingerprint) return this.attempt.inFlight
      return Promise.reject(new CheckoutControllerError(
        'CHECKOUT_IN_PROGRESS', 'A tentativa atual ainda está em andamento.',
      ))
    }
    if (this.attempt?.fingerprint === fingerprint && this.attempt.result) {
      return Promise.resolve(this.attempt.result)
    }
    if (!this.attempt || this.attempt.fingerprint !== fingerprint) {
      this.attempt = {
        fingerprint,
        idempotencyKey: this.generateIdempotencyKey(),
        result: null,
        inFlight: null,
      }
    }

    const payload = buildOrderPayload(input, this.attempt.idempotencyKey)
    const request = Promise.resolve()
      .then(() => this.orderRepository.createOrder(payload, transport))
      .then((order) => {
        this.attempt.result = order
        return order
      })
      .finally(() => {
        this.attempt.inFlight = null
      })
    this.attempt.inFlight = request
    return request
  }

  resetAttempt() {
    if (this.attempt?.inFlight) {
      throw new CheckoutControllerError(
        'CHECKOUT_IN_PROGRESS', 'A tentativa atual ainda está em andamento.',
      )
    }
    this.attempt = null
  }
}

export function createCheckoutController(options) {
  return new CheckoutController(options)
}
