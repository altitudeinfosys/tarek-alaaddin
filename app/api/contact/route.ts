import { NextRequest, NextResponse } from 'next/server'
import Mailgun from 'mailgun.js'
import formData from 'form-data'
import { contactRecipients } from '@/lib/email/mailbox'
import { notifyTarek } from '@/lib/notify/ackpush'
import { verifyTurnstile } from '@/lib/turnstile'

export const runtime = 'nodejs'

function field(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null)
  const name = field(body?.name)
  const email = field(body?.email)
  const subject = field(body?.subject)
  const message = field(body?.message)

  if (!name || !email || !subject || !message) {
    return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
  }
  if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email) || /[\r\n]/.test(name + subject)) {
    return NextResponse.json({ error: 'Invalid contact details' }, { status: 400 })
  }
  if (!field(body.turnstileToken)) {
    return NextResponse.json({ error: 'Verification required' }, { status: 400 })
  }
  const turnstile = await verifyTurnstile(body.turnstileToken)
  if (turnstile === 'not_configured') console.error('Missing TURNSTILE_SECRET_KEY')
  if (turnstile !== 'ok') {
    return NextResponse.json({ error: 'Verification failed' }, { status: 400 })
  }

  const { MAILGUN_API_KEY, MAILGUN_DOMAIN } = process.env
  const recipients = contactRecipients(process.env.CONTACT_RECIPIENT_EMAILS, process.env.RECIPIENT_EMAIL)
  if (!MAILGUN_API_KEY || !MAILGUN_DOMAIN || !recipients) {
    console.error(
      '[contact] Check MAILGUN_API_KEY, MAILGUN_DOMAIN and CONTACT_RECIPIENT_EMAILS (or RECIPIENT_EMAIL if absent)',
    )
    return NextResponse.json({ error: 'Server configuration error' }, { status: 500 })
  }

  try {
    // Keep the existing phone notification independent of Mailgun delivery.
    notifyTarek({
      title: `Contact form: ${subject}`,
      body: `${name} · ${email}\n\n${message.length > 600 ? `${message.slice(0, 599)}…` : message}`,
      priority: 1,
      thread_key: 'contact',
      metadata: { kind: 'contact' },
    })

    const mailgun = new Mailgun(formData)
    const mg = mailgun.client({ username: 'api', key: MAILGUN_API_KEY })
    await mg.messages.create(MAILGUN_DOMAIN, {
      from: `Website contact <postmaster@${MAILGUN_DOMAIN}>`,
      to: recipients,
      subject: `[Resume Contact] ${subject}`,
      text: `Name: ${name}\nEmail: ${email}\nSubject: ${subject}\n\nMessage:\n${message}`,
      'h:Reply-To': email,
    })
    return NextResponse.json({ success: true, message: 'Email sent successfully' })
  } catch {
    // The provider error can include the private recipient and submitted fields.
    console.error('[contact] Delivery failed')
    return NextResponse.json({ error: 'Failed to send email' }, { status: 500 })
  }
}
