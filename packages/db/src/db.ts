import Database from 'better-sqlite3'
import { SCHEMA_SQL } from './schema.ts'

export type Db = Database.Database

/** Open the SQLite database with the pragmas every MailX process expects. */
export function openDatabase(path: string): Db {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.pragma('foreign_keys = ON')
  db.pragma('busy_timeout = 5000')
  return db
}

/** Apply the idempotent boot DDL. Safe on every startup and against existing rows. */
export function bootstrap(db: Db): void {
  for (const sql of SCHEMA_SQL) db.exec(sql)
  // Additive column migrations for databases created by earlier milestones.
  ensureColumn(db, 'accounts', 'last_sync_at', 'INTEGER')
  ensureColumn(db, 'accounts', 'last_sync_error', 'TEXT')
  ensureColumn(db, 'attachments', 'stored_path', 'TEXT')
  ensureColumn(db, 'api_tokens', 'scope', "TEXT NOT NULL DEFAULT 'full'")
  ensureColumn(db, 'api_tokens', 'expires_at', 'INTEGER')
  ensureColumn(db, 'attachments', 'cached_at', 'INTEGER')
  ensureColumn(db, 'snoozes', 'subject', "TEXT NOT NULL DEFAULT ''")
  ensureColumn(db, 'snoozes', 'next_attempt_at', 'INTEGER')
  ensureColumn(db, 'snoozes', 'failed_at', 'INTEGER')
}

/** Additive column migration helper for databases created by earlier milestones. */
export function ensureColumn(db: Db, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>
  if (!columns.some((col) => col.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`)
  }
}
