import { mkdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { API_PREFIX, ERROR_CODES } from '@mailx/contract'
import { newId } from '@mailx/core'
import {
  createUpload,
  deleteUpload,
  listExpiredUploads,
  type Db,
} from '@mailx/db'
import type { FastifyInstance } from 'fastify'
import { fail, requireAuth, type AuthDeps } from '../auth.ts'
import { iso } from '../serialize-util.ts'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const UPLOAD_TTL_MS = 24 * 60 * 60 * 1000

export type UploadsRouteDeps = {
  db: Db
  now: () => number
  authDeps: AuthDeps
  dataDir: string
}

function cleanFilename(raw: string | undefined): string {
  const base = (raw ?? '')
    .replace(/[\\/]/g, '_')
    .split('')
    .filter((char) => {
      const code = char.charCodeAt(0)
      return code >= 32 && code !== 127
    })
    .join('')
    .trim()
  return (base || 'attachment').slice(0, 200)
}

function cleanContentType(raw: string | undefined): string {
  const value = (raw ?? '').trim().toLowerCase()
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(value)
    ? value
    : 'application/octet-stream'
}

/** Staged raw-body uploads for outgoing mail attachments (M7). */
export function registerUploadRoutes(app: FastifyInstance, deps: UploadsRouteDeps): void {
  const { db, now, dataDir } = deps

  app.post(
    `${API_PREFIX}/uploads`,
    { bodyLimit: MAX_UPLOAD_BYTES + 1024 },
    async (req, reply) => {
      const auth = requireAuth(req, reply, deps.authDeps)
      if (!auth) return
      const query = req.query as { filename?: string; type?: string } | undefined
      const body = req.body
      if (!Buffer.isBuffer(body)) {
        return fail(reply, 400, ERROR_CODES.validation, 'Send the file as application/octet-stream.')
      }
      if (body.length === 0) {
        return fail(reply, 400, ERROR_CODES.validation, 'The attached file is empty.')
      }
      if (body.length > MAX_UPLOAD_BYTES) {
        return fail(reply, 413, ERROR_CODES.validation, 'Attachments are limited to 10 MB each.')
      }
      const ts = now()
      // Opportunistic cleanup of expired staged uploads.
      for (const expired of listExpiredUploads(db, ts - UPLOAD_TTL_MS, 25)) {
        try {
          unlinkSync(expired.storedPath)
        } catch {
          // Already gone.
        }
        deleteUpload(db, expired.id, expired.userId)
      }
      const id = newId('upl')
      const dir = join(dataDir, 'uploads')
      mkdirSync(dir, { recursive: true })
      const storedPath = join(dir, `${id}.bin`)
      writeFileSync(storedPath, body)
      const upload = createUpload(db, {
        id,
        userId: auth.user.id,
        filename: cleanFilename(query?.filename),
        contentType: cleanContentType(query?.type ?? req.headers['x-content-type'] as string | undefined),
        sizeBytes: body.length,
        storedPath,
        createdAt: ts,
      })
      return reply.code(201).send({
        ok: true,
        data: {
          upload: {
            id: upload.id,
            filename: upload.filename,
            contentType: upload.contentType,
            sizeBytes: upload.sizeBytes,
            createdAt: iso(upload.createdAt),
          },
        },
      })
    },
  )
}
