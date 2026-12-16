import { NextRequest, NextResponse } from 'next/server'
import { markUnsubscribed } from '@/lib/db/subscribers'
import { syncContactUnsubscribe } from '@/lib/email/audience'

async function unsubscribe(token: string) {
  const result = await markUnsubscribed(token).catch((error) => {
    console.error('[unsubscribe] Error:', error)
    return null
  })

  if (result?.changed) {
    await syncContactUnsubscribe(result.subscriber.email)
  }

  return result
}

// One-click unsubscribe from mail clients (RFC 8058), via the List-Unsubscribe headers.
export async function POST(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')
  const result = token ? await unsubscribe(token) : null
  return new NextResponse(null, { status: result ? 200 : 400 })
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token')
  if (!token) {
    return renderHtml('Missing token', 'No unsubscribe token was provided.', false)
  }

  const result = await unsubscribe(token)

  if (!result) {
    return renderHtml(
      'Link expired',
      "We couldn't find that subscription. It may have already been cancelled.",
      false
    )
  }

  return renderHtml(
    'Unsubscribed',
    `You've been removed from the list. You won't receive any more emails from this newsletter.`,
    true
  )
}

function renderHtml(title: string, message: string, success: boolean) {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<script>try{if(localStorage.getItem('theme-choice')==='dark')document.documentElement.classList.add('dark')}catch(e){}</script>
<style>
  @font-face { font-family:Archivo; src:url(/fonts/archivo-var.woff2) format('woff2'); font-display:swap }
  @font-face { font-family:Newsreader; src:url(/fonts/newsreader-var.woff2) format('woff2'); font-display:swap }
  :root { --paper:#faf9f5; --text:#272723; --accent:#984429; --error:#9f2929 }
  .dark { --paper:#1d1e1c; --text:#f5f0e5; --accent:#efab7c; --error:#fda4a4 }
  body { margin:0; background:var(--paper); color:var(--text); font:17px/1.6 Archivo,system-ui,sans-serif }
  .card { margin:16vh auto; padding:24px; max-width:30rem }
  h1 { margin:0; font:480 2.25rem/1.15 Newsreader,Georgia,serif; letter-spacing:-.035em; color:${success ? 'var(--text)' : 'var(--error)'} }
  p { margin:16px 0 24px }
  a { color:var(--accent); text-underline-offset:4px }
</style>
</head>
<body>
  <div class="card">
    <h1>${title}</h1>
    <p>${message}</p>
    <a href="https://www.tarekalaaddin.com">← Back to site</a>
  </div>
</body>
</html>`
  return new NextResponse(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  })
}
