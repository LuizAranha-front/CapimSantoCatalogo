export class ApiError extends Error {
  constructor(code, kind, statusCode, publicMessage) {
    super(publicMessage)
    this.name = 'ApiError'
    this.code = code
    this.kind = kind
    this.statusCode = statusCode
    this.publicMessage = publicMessage
  }
}

export function errorEnvelope(error) {
  const safe = error instanceof ApiError
    ? error
    : new ApiError('INTERNAL_API_ERROR', 'unexpected', 500, 'Não foi possível carregar o catálogo público.')
  return {
    statusCode: safe.statusCode,
    body: {
      error: {
        code: safe.code,
        kind: safe.kind,
        message: safe.publicMessage,
      },
    },
  }
}

