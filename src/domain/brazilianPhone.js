export class BrazilianPhoneError extends Error {
  constructor() {
    super('Informe um telefone válido com DDD.')
    this.name = 'BrazilianPhoneError'
    this.code = 'INVALID_CUSTOMER'
  }
}

const NATIONAL_PHONE_PATTERN = /^[1-9][0-9](?:9[0-9]{8}|[2-5][0-9]{7})$/
const NATIONAL_PRESENTATION_PATTERN = /^[0-9 ()-]+$/
const COUNTRY_PREFIX_PRESENTATION_PATTERN = /^\+55[0-9 ()-]+$/

export function normalizeBrazilianPhone(value) {
  if (typeof value !== 'string') throw new BrazilianPhoneError()

  let presentedPhone = value.trim()

  if (COUNTRY_PREFIX_PRESENTATION_PATTERN.test(presentedPhone)) {
    presentedPhone = presentedPhone.slice(3)
  } else if (!NATIONAL_PRESENTATION_PATTERN.test(presentedPhone)) {
    throw new BrazilianPhoneError()
  }

  const nationalPhone = presentedPhone.replace(/[ ()-]/g, '')

  if (!NATIONAL_PHONE_PATTERN.test(nationalPhone)) {
    throw new BrazilianPhoneError()
  }

  return nationalPhone
}

export function isValidBrazilianPhone(value) {
  try {
    normalizeBrazilianPhone(value)
    return true
  } catch {
    return false
  }
}
