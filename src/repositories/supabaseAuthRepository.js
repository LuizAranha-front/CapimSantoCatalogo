export class AuthRepositoryError extends Error {
  constructor(code, message, technical = {}) {
    super(message)
    this.name = 'AuthRepositoryError'
    this.code = code
    this.technical = technical
  }
}

function normalizeError(error, fallbackCode = 'AUTH_OPERATION_FAILED') {
  if (error instanceof AuthRepositoryError) return error

  return new AuthRepositoryError(
    typeof error?.code === 'string' ? error.code : fallbackCode,
    'Não foi possível concluir a operação de autenticação.',
    {
      code: typeof error?.code === 'string' ? error.code : null,
      status: Number.isInteger(error?.status) ? error.status : null,
      name: typeof error?.name === 'string' ? error.name : null,
    },
  )
}

function unwrap(result, fallbackCode) {
  if (result?.error) throw normalizeError(result.error, fallbackCode)
  return result?.data
}

function normalizeUser(user) {
  if (!user) return null

  return {
    id: typeof user.id === 'string' ? user.id : null,
    email: typeof user.email === 'string' ? user.email : null,
  }
}

function normalizeSession(session) {
  if (!session) return null

  return {
    user: normalizeUser(session.user),
    expiresAt: Number.isFinite(session.expires_at) ? session.expires_at : null,
  }
}

function normalizeAdminAccessContext(value) {
  const isValid =
    value &&
    typeof value === 'object' &&
    typeof value.isAdmin === 'boolean' &&
    typeof value.isActive === 'boolean' &&
    (value.role === null || value.role === 'admin')

  if (!isValid) {
    throw new AuthRepositoryError(
      'INVALID_ADMIN_ACCESS_CONTEXT',
      'O contexto de acesso administrativo retornado é inválido.',
    )
  }

  return {
    isAdmin: value.isAdmin,
    isActive: value.isActive,
    role: value.role,
  }
}

export class SupabaseAuthRepository {
  constructor(client) {
    if (!client?.auth || typeof client.schema !== 'function') {
      throw new TypeError('Um client Supabase válido é obrigatório.')
    }

    this.client = client
  }

  async signIn(email, password) {
    try {
      const data = unwrap(
        await this.client.auth.signInWithPassword({ email, password }),
        'SIGN_IN_FAILED',
      )
      return {
        user: normalizeUser(data?.user),
        session: normalizeSession(data?.session),
      }
    } catch (error) {
      throw normalizeError(error, 'SIGN_IN_FAILED')
    }
  }

  async signOut(options) {
    try {
      const result = options === undefined
        ? await this.client.auth.signOut()
        : await this.client.auth.signOut(options)
      unwrap(result, 'SIGN_OUT_FAILED')
    } catch (error) {
      throw normalizeError(error, 'SIGN_OUT_FAILED')
    }
  }

  async getSession() {
    try {
      const data = unwrap(await this.client.auth.getSession(), 'SESSION_READ_FAILED')
      return normalizeSession(data?.session)
    } catch (error) {
      throw normalizeError(error, 'SESSION_READ_FAILED')
    }
  }

  subscribeToAuthChanges(callback) {
    const { data } = this.client.auth.onAuthStateChange((event, session) => {
      callback(event, normalizeSession(session))
    })
    const unsubscribe = data?.subscription?.unsubscribe

    if (typeof unsubscribe !== 'function') {
      throw new AuthRepositoryError(
        'AUTH_SUBSCRIPTION_FAILED',
        'Não foi possível observar mudanças de autenticação.',
      )
    }

    return () => unsubscribe.call(data.subscription)
  }

  async requestPasswordReset(email) {
    try {
      unwrap(
        await this.client.auth.resetPasswordForEmail(email),
        'PASSWORD_RESET_FAILED',
      )
    } catch (error) {
      throw normalizeError(error, 'PASSWORD_RESET_FAILED')
    }
  }

  async updatePassword(password) {
    try {
      const data = unwrap(
        await this.client.auth.updateUser({ password }),
        'PASSWORD_UPDATE_FAILED',
      )
      return { user: normalizeUser(data?.user) }
    } catch (error) {
      throw normalizeError(error, 'PASSWORD_UPDATE_FAILED')
    }
  }

  async getAdminAccessContext() {
    try {
      const data = unwrap(
        await this.client.schema('api').rpc('admin_get_access_context'),
        'ADMIN_ACCESS_CONTEXT_FAILED',
      )
      return normalizeAdminAccessContext(data)
    } catch (error) {
      throw normalizeError(error, 'ADMIN_ACCESS_CONTEXT_FAILED')
    }
  }
}
