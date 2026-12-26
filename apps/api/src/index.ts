import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { bootstrap, openDatabase } from '@mailx/db'
import type { FastifyInstance } from 'fastify'
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { ImapflowGateway } from './mail/gateway.ts'
import { SyncEngine } from './mail/sync.ts'

const config = loadConfig()
mkdirSync(config.dataDir, { recursive: true })

const db = openDatabase(join(config.dataDir, 'mailx.db'))
bootstrap(db)

const gateway = new ImapflowGateway()
let logApp: FastifyInstance | null = null
const engine = new SyncEngine({
  db,
  gateway,
  initialLimit: config.initialSyncLimit,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
})

const app = buildApp({ config, db, gateway, engine })
logApp = app

let closing = false
async function shutdown(signal: string): Promise<void> {
  if (closing) return
  closing = true
  app.log.info({ signal }, 'shutting down')
  try {
    engine.stop()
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
  if (process.env.MAILX_SYNC_ENABLED !== 'false') {
    engine.start(config.syncIntervalMs)
  }
} catch (err) {
  app.log.error({ err }, 'failed to start mailx api')
  process.exit(1)
}
