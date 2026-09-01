export class BrazilianPhoneError extends Error {
  constructor() {
    super('Informe um telefone válido com DDD.')
    this.name = 'BrazilianPhoneError'
    this.code = 'INVALID_CUSTOMER'
  }
}

export const BRAZILIAN_DDDS = Object.freeze([
  '11', '12', '13', '14', '15', '16', '17', '18', '19',
  '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38',
  '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55',
  '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79',
  '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
])
const BRAZILIAN_DDD_SET = new Set(BRAZILIAN_DDDS)
const NATIONAL_PHONE_PATTERN = /^[0-9]{2}(?:9[0-9]{8}|[2-5][0-9]{7})$/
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
  const ddd = nationalPhone.slice(0, 2)
  const subscriber = nationalPhone.slice(2)

  if (
    !NATIONAL_PHONE_PATTERN.test(nationalPhone) ||
    !BRAZILIAN_DDD_SET.has(ddd) ||
    new Set(subscriber).size === 1
  ) {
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
