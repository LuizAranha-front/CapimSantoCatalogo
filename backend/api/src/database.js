import pg from 'pg'

export function createDatabase(config, options = {}) {
  const Pool = options.Pool ?? pg.Pool
  const pool = new Pool({
    connectionString: config.databaseUrl,
    application_name: 'capim-santo-local-http-api',
    max: 5,
    connectionTimeoutMillis: config.dbConnectionTimeoutMs,
    statement_timeout: config.dbStatementTimeoutMs,
    query_timeout: config.dbStatementTimeoutMs + 500,
    idleTimeoutMillis: 10_000,
    allowExitOnIdle: false,
  })

  return {
    query(text, values = []) {
      return pool.query(text, values)
    },
    end() {
      return pool.end()
    },
  }
}

