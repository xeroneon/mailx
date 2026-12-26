# Security Policy

MailX stores your **mailbox credentials server-side** (Zoho IMAP/SMTP app
password) so the web app and Android client never see it. The server stores
account passwords and revocable session tokens in its data directory
(`MAILX_DATA_DIR`, file mode 0600, keep that directory private — it is the
same trust boundary as your mail itself). Session tokens are stored only as
SHA-256 hashes; user passwords are hashed with scrypt.

- Never commit `.env`, `data/`, keystores or signing secrets.
- Report security issues privately to the maintainer, not in a public issue.
- Self-hosters: serve MailX behind HTTPS (the public origin must be `https://`)
  and keep `MAILX_ALLOW_SIGNUP=false` once your account exists.
