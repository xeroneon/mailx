import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { bootstrap, openDatabase } from '@mailx/db'
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'

const config = loadConfig()
mkdirSync(config.dataDir, { recursive: true })

const db = openDatabase(join(config.dataDir, 'mailx.db'))
bootstrap(db)

const app = buildApp({ config, db })

let closing = false
async function shutdown(signal: string): Promise<void> {
  if (closing) return
  closing = true
  app.log.info({ signal }, 'shutting down')
  try {
    await app.close()
    db.close()
  } finally {
    process.exit(0)
  }
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))

try {
  await app.listen({ port: config.port, host: config.host })
  app.log.info({ dataDir: config.dataDir, publicUrl: config.publicUrl }, 'mailx api ready')
} catch (err) {
  app.log.error({ err }, 'failed to start mailx api')
  process.exit(1)
}
