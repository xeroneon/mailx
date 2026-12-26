import { describe, expect, it } from 'vitest'
import { parseRawMail } from '../src/mail/parse.ts'
import { htmlToText, sanitizeMailHtml } from '../src/mail/html.ts'
import { toAddresses } from '../src/mail/parse.ts'

const RAW = [
  'From: Clinic <noreply@clinic.example.com>',
  'To: Xeroneon <xeroneon@xeroneon.dev>',
  'Subject: Your appointment confirmation',
  'Date: Fri, 25 Dec 2026 18:30:00 +0000',
  'Message-ID: <abc123@clinic.example.com>',
  'MIME-Version: 1.0',
  'Content-Type: multipart/mixed; boundary="outer"',
  '',
  '--outer',
  'Content-Type: multipart/alternative; boundary="inner"',
  '',
  '--inner',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Your appointment is confirmed for Friday at 9:00 AM.',
  'Bring your insurance card.',
  '',
  '--inner',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<html><body><p>Your appointment is <b>confirmed</b> for Friday at 9:00 AM.</p><script>alert(1)</script><img src="https://tracker.example.com/pixel.gif"><a href="https://clinic.example.com/visit">Details</a><a href="javascript:alert(1)">bad</a></body></html>',
  '',
  '--inner--',
  '--outer',
  'Content-Type: application/pdf; name="visit-summary.pdf"',
  'Content-Disposition: attachment; filename="visit-summary.pdf"',
  'Content-Transfer-Encoding: base64',
  '',
  'JVBERi0xLjQKJcOkw7zDtsOfCg==',
  '--outer--',
  '',
].join('\r\n')

describe('mail html sanitizing', () => {
  it('drops scripts, remote images and javascript links, keeps safe links', () => {
    const out = sanitizeMailHtml(
      '<p onclick="x()">Hi <b>there</b></p><script>alert(1)</script><img src="https://t.example/p.gif"><a href="https://ok.example">ok</a><a href="javascript:alert(1)">bad</a>',
    )
    expect(out).not.toContain('<script')
    expect(out).not.toContain('onclick')
    expect(out).not.toContain('<img')
    expect(out).not.toContain('javascript:')
    expect(out).toContain('rel="noopener noreferrer nofollow"')
    expect(out).toContain('target="_blank"')
    expect(out).toContain('>ok</a>')
  })

  it('renders text from sanitized html with line breaks', () => {
    expect(htmlToText('<p>Hello&nbsp;<b>world</b></p><p>Second</p>')).toBe('Hello world\nSecond')
    expect(htmlToText('a<br>b')).toBe('a\nb')
  })
})

describe('parseRawMail', () => {
  it('extracts text, sanitized html, snippet source and attachments from MIME', async () => {
    const body = await parseRawMail(Buffer.from(RAW, 'utf8'))
    expect(body.text).toContain('Your appointment is confirmed for Friday at 9:00 AM.')
    expect(body.html).not.toBeNull()
    expect(body.html).not.toContain('<script')
    expect(body.html).not.toContain('<img')
    expect(body.html).not.toContain('javascript:')
    expect(body.html).toContain('<b>confirmed</b>')
    expect(body.snippetSource).toContain('appointment')
    expect(body.attachments).toHaveLength(1)
    const att = body.attachments[0]
    expect(att?.filename).toBe('visit-summary.pdf')
    expect(att?.contentType).toBe('application/pdf')
    expect(att?.content.subarray(0, 4).toString()).toBe('%PDF')
  })

  it('falls back to html text when no plain part exists', async () => {
    const htmlOnly = [
      'From: A <a@example.com>',
      'Subject: HTML only',
      'MIME-Version: 1.0',
      'Content-Type: text/html; charset=utf-8',
      '',
      '<div>Hello <b>HTML</b></div>',
      '',
    ].join('\r\n')
    const body = await parseRawMail(Buffer.from(htmlOnly, 'utf8'))
    expect(body.text).toBe('Hello HTML')
    expect(body.snippetSource).toBe('Hello HTML')
    expect(body.attachments).toEqual([])
  })

  it('normalizes mailparser address fields', () => {
    expect(
      toAddresses({
        value: [
          { name: 'Clinic', address: 'Noreply@Clinic.example.com' },
          { name: '', address: '' },
        ],
      }),
    ).toEqual([{ name: 'Clinic', email: 'noreply@clinic.example.com' }])
    expect(toAddresses(undefined)).toEqual([])
  })
})
