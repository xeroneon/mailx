import type {
  Attachment as ContractAttachment,
  MailAccount as ContractAccount,
  MailFolder as ContractFolder,
  MessageDetail as ContractMessageDetail,
  MessageSummary as ContractMessageSummary,
} from '@mailx/contract'
import type { Attachment, Folder, MailAccount, Message } from '@mailx/db'
import { rewriteInlineCidImages } from './mail/html.ts'
import { iso } from './serialize-util.ts'

export function serializeAccount(account: MailAccount): ContractAccount {
  return {
    id: account.id,
    provider: account.provider,
    email: account.email,
    displayName: account.displayName,
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    lastSyncAt: account.lastSyncAt === null ? null : iso(account.lastSyncAt),
    lastSyncError: account.lastSyncError,
    createdAt: iso(account.createdAt),
  }
}

export function serializeFolder(folder: Folder): ContractFolder {
  return {
    id: folder.id,
    name: folder.name,
    path: folder.path,
    role: folder.role,
    delimiter: folder.delimiter,
    specialUse: folder.specialUse,
    unreadCount: folder.unreadCount,
    totalCount: folder.totalCount,
    lastSyncedAt: folder.lastSyncedAt === null ? null : iso(folder.lastSyncedAt),
  }
}

export function serializeAttachment(attachment: Attachment): ContractAttachment {
  return {
    id: attachment.id,
    filename: attachment.filename,
    contentType: attachment.contentType,
    sizeBytes: attachment.sizeBytes,
  }
}

export function serializeMessageSummary(message: Message): ContractMessageSummary {
  return {
    id: message.id,
    folderId: message.folderId,
    uid: message.uid,
    messageId: message.messageId,
    threadId: message.threadId,
    subject: message.subject,
    from: message.from,
    to: message.to,
    date: iso(message.dateMs),
    snippet: message.snippet,
    seen: message.seen,
    starred: message.starred,
    flagged: message.flagged,
    hasAttachments: message.hasAttachments,
    sizeBytes: message.sizeBytes,
  }
}

export function serializeMessageDetail(
  message: Message,
  attachments: Attachment[],
): ContractMessageDetail {
  const urlsByContentId = new Map<string, string>()
  for (const attachment of attachments) {
    const cid = attachment.contentId?.replace(/^<|>$/g, '').trim()
    if (!cid) continue
    const url = `/api/v1/attachments/${encodeURIComponent(attachment.id)}?inline=1`
    urlsByContentId.set(cid, url)
    urlsByContentId.set(cid.toLowerCase(), url)
  }
  const bodyHtml = message.bodyHtml
    ? rewriteInlineCidImages(message.bodyHtml, urlsByContentId)
    : message.bodyHtml
  return {
    ...serializeMessageSummary(message),
    cc: message.cc,
    bodyText: message.bodyText,
    bodyHtml,
    attachments: attachments.map(serializeAttachment),
  }
}
