import { NextRequest, NextResponse } from 'next/server'
import { setAiEnabled, notifySwitchChanged, aiSwitchUpdatedAt } from '@/lib/ai-guard'
import { db, appSettings } from '@/lib/db'
import { blogWake, recordBlogDelivery, verifyAckPushSignature, switchActionFrom, occurredAtFrom, isStaleSwitchEvent } from '@/lib/notify/ackpush'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function wakeMini(delivery: string) {
  const url = process.env.BLOG_APPROVAL_WAKE_URL
  const secret = process.env.BLOG_APPROVAL_WAKE_SECRET
  if (!url || !secret || new URL(url).protocol !== 'https:') return
  const { body, signature } = blogWake(delivery, secret)
  await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Blog-Signature': `sha256=${signature}` },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  })
}

// AckPush calls this when Tarek answers a push from this site's AckPush app.
// "Turn off AI" / "Turn AI back on" flip the AI switch. Every request must carry
// a valid AckPush-Signature made with ACKPUSH_WEBHOOK_SECRET.
// Delivery is at-least-once; setting the switch is idempotent.
export async function POST(request: NextRequest) {
  const secret = process.env.ACKPUSH_WEBHOOK_SECRET
  if (!secret) {
    return NextResponse.json({ error: 'not_configured' }, { status: 503 })
  }

  const raw = Buffer.from(await request.arrayBuffer())
  const valid = verifyAckPushSignature(secret, request.headers.get('ackpush-signature'), raw, Math.floor(Date.now() / 1000))
  if (!valid) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 })
  }

  let payload: unknown
  try {
    payload = JSON.parse(raw.toString('utf8'))
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 })
  }

  const receipt = await recordBlogDelivery(
    payload,
    request.headers.get('ackpush-delivery'),
    process.env.BLOG_APPROVAL_WEBHOOK === '1' && !!process.env.DATABASE_URL,
    async (key, value) => {
      const rows = await db.insert(appSettings).values({ key, value })
        .onConflictDoNothing({ target: appSettings.key }).returning({ key: appSettings.key })
      return rows.length === 1
    },
    wakeMini,
  )
  if (receipt !== null) return new NextResponse(null, { status: receipt })

  const action = switchActionFrom(payload)
  if (!action) {
    // Snoozes, expiries, and other answers need nothing from the site.
    return NextResponse.json({ ok: true, ignored: true })
  }

  if (isStaleSwitchEvent(occurredAtFrom(payload), await aiSwitchUpdatedAt())) {
    return NextResponse.json({ ok: true, ignored: 'stale' })
  }

  const enabled = action === 'enable'
  await setAiEnabled(enabled, 'ackpush')
  // A retried delivery keeps its AckPush-Delivery id, so the confirmation isn't sent twice.
  const delivery = request.headers.get('ackpush-delivery')
  notifySwitchChanged(enabled, 'your phone', delivery ? `switch:${delivery}` : undefined)
  return NextResponse.json({ ok: true, aiEnabled: enabled })
}
