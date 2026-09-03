export class HttpAuthRepositoryError extends Error {
  constructor(code, status = null) {
    super('NÃ£o foi possÃ­vel concluir a operaÃ§Ã£o de autenticaÃ§Ã£o.')
    this.name = 'HttpAuthRepositoryError'
    this.code = code
    this.technical = { status }
  }
}

function defaultFetch(...args) {
  return globalThis.fetch(...args)
}

function browserCsrfCookie() {
  if (typeof document === 'undefined') return null
  const value = document.cookie.split('; ').find((part) => part.startsWith('capim_admin_csrf='))
  return value?.slice('capim_admin_csrf='.length) || null
}

function normalize(value) {
  if (!value?.authenticated) return null
  if (typeof value.user?.id !== 'string' || typeof value.user?.email !== 'string') {
    throw new HttpAuthRepositoryError('INVALID_AUTH_RESPONSE')
  }
  return {
    user: { id: value.user.id, email: value.user.email },
    expiresAt: Number.isFinite(value.expiresAt) ? value.expiresAt : null,
    adminAccessContext: value.adminAccessContext,
  }
}

export class HttpAuthRepository {
  constructor({ apiBaseUrl, fetchImpl = defaultFetch, readCsrfToken = browserCsrfCookie }) {
    this.url = `${apiBaseUrl}/api/admin/session`
    this.fetchImpl = fetchImpl
    this.readCsrfToken = readCsrfToken
    this.listeners = new Set()
    this.session = null
    this.csrfToken = null
  }

  async request(method, body, headers = {}) {
    let response
    try {
      response = await this.fetchImpl(this.url, {
        method, credentials: 'include',
        headers: { Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
    } catch {
      throw new HttpAuthRepositoryError('NETWORK_ERROR', 0)
    }
    let payload
    try { payload = await response.json() } catch { throw new HttpAuthRepositoryError('INVALID_AUTH_RESPONSE', response.status) }
    if (!response.ok) throw new HttpAuthRepositoryError(payload?.error?.code ?? 'AUTH_OPERATION_FAILED', response.status)
    return payload
  }

  emit(event) {
    for (const listener of this.listeners) listener(event, this.session)
  }

  async signIn(email, password) {
    const payload = await this.request('POST', { email, password })
    this.session = normalize(payload)
    this.csrfToken = payload.csrfToken ?? this.readCsrfToken()
    this.emit('SIGNED_IN')
    return { user: this.session.user, session: this.session }
  }

  async signOut() {
    const csrfToken = this.csrfToken ?? this.readCsrfToken()
    await this.request('DELETE', null, csrfToken ? { 'X-CSRF-Token': csrfToken } : {})
    this.session = null
    this.csrfToken = null
    this.emit('SIGNED_OUT')
  }

  async getSession() {
    this.session = normalize(await this.request('GET'))
    this.csrfToken = this.readCsrfToken()
    return this.session
  }

  subscribeToAuthChanges(callback) {
    this.listeners.add(callback)
    return () => this.listeners.delete(callback)
  }

  async getAdminAccessContext() {
    if (!this.session) await this.getSession()
    return this.session?.adminAccessContext ?? { isAdmin: false, isActive: false, role: null }
  }

  async requestPasswordReset() {
    throw new HttpAuthRepositoryError('PASSWORD_RESET_OFFLINE_ONLY')
  }

  async updatePassword() {
    throw new HttpAuthRepositoryError('PASSWORD_ROTATION_OFFLINE_ONLY')
  }
}
