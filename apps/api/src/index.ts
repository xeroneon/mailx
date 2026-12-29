import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { bootstrap, openDatabase } from '@mailx/db'
import type { FastifyInstance } from 'fastify'
import { buildApp } from './app.ts'
import { loadConfig } from './config.ts'
import { pruneAttachmentCache } from './mail/attachment-cache.ts'
import { MessageBodyService } from './mail/body-cache.ts'
import { ImapflowGateway } from './mail/gateway.ts'
import { PushNotifier } from './mail/push.ts'
import { SnoozeEngine } from './mail/snooze.ts'
import { ScheduledSendService } from './mail/scheduled.ts'
import { SyncEngine } from './mail/sync.ts'

const config = loadConfig()
mkdirSync(config.dataDir, { recursive: true })

const db = openDatabase(join(config.dataDir, 'mailx.db'))
bootstrap(db)

const gateway = new ImapflowGateway()
const bodyCache = new MessageBodyService({
  db,
  config,
  gateway,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
})
let logApp: FastifyInstance | null = null
const notifier = new PushNotifier({
  db,
  timeoutMs: config.pushTimeoutMs,
  publicUrl: config.publicUrl,
  timeZone: config.timeZone,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
})
const engine = new SyncEngine({
  db,
  gateway,
  initialLimit: config.initialSyncLimit,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
  onNewMail: async (events) => {
    const result = await notifier.notifyNewMail(events)
    if (logApp) logApp.log.info(result, 'new mail push fan-out')
  },
  onSynced: (accountId) => {
    bodyCache.prefetchAccount(accountId)
  },
})

const snoozeEngine = new SnoozeEngine({
  db,
  gateway,
  notifier,
  maxAttempts: config.snoozeMaxAttempts,
  backoffMs: config.snoozeBackoffMs,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
  onRestored: async (accountId) => {
    await engine.syncAccount(accountId).catch(() => undefined)
  },
})

const scheduledSends = new ScheduledSendService({
  db,
  gateway,
  dataDir: config.dataDir,
  log: (fields, message) => {
    if (logApp) logApp.log.info(fields, message)
  },
  onSent: async (accountId) => {
    await engine.syncAccount(accountId).catch(() => undefined)
  },
})
const pruneAttachments = () => {
  try {
    const result = pruneAttachmentCache({
      db,
      maxBytes: config.attachmentCacheMaxBytes,
      maxAgeMs: config.attachmentCacheTtlMs,
      attachmentsDir: join(config.dataDir, 'attachments'),
      log: (fields, message) => {
        if (logApp) logApp.log.info(fields, message)
      },
    })
    if (result.removed > 0 && logApp) logApp.log.info(result, 'attachment cache pruned')
  } catch (err) {
    if (logApp) logApp.log.warn({ err }, 'attachment cache prune failed')
  }
}
if (process.env.MAILX_SYNC_ENABLED !== 'false') {
  pruneAttachments()
  const cacheTimer = setInterval(pruneAttachments, 60 * 60_000)
  cacheTimer.unref?.()
}
const app = buildApp({ config, db, gateway, bodyCache, engine, notifier, scheduled: scheduledSends })
logApp = app

let closing = false
async function shutdown(signal: string): Promise<void> {
  if (closing) return
  closing = true
  app.log.info({ signal }, 'shutting down')
  try {
    engine.stop()
    snoozeEngine.stop()
    scheduledSends.stop()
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
    snoozeEngine.start(60_000)
  }
  scheduledSends.start(2000)
} catch (err) {
  app.log.error({ err }, 'failed to start mailx api')
  process.exit(1)
}
