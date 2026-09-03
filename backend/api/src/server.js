import { buildApp } from './app.js'
import { loadApiConfig } from './config.js'

const config = loadApiConfig()
const app = await buildApp({ config })
let stopping = false

async function shutdown(signal) {
  if (stopping) return
  stopping = true
  app.log.info({ signal }, 'shutdown started')
  try {
    await app.close()
    process.exitCode = 0
  } catch {
    process.exitCode = 1
  }
}

process.once('SIGINT', () => { void shutdown('SIGINT') })
process.once('SIGTERM', () => { void shutdown('SIGTERM') })

try {
  await app.listen({ host: config.host, port: config.port })
} catch (error) {
  app.log.error({ code: 'API_START_FAILED' }, 'API failed to start')
  await app.close().catch(() => {})
  throw error
}

