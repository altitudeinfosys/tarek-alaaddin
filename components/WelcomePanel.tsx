'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { usePathname } from 'next/navigation'
import QuickSignup from './newsletter/QuickSignup'
import { SUBSCRIBED_EVENT, isSubscribed } from '@/lib/newsletter-signup'

// The site's only newsletter invitation. It appears once, after a delay, in a
// corner: it never covers the page, never takes focus, and closes with the
// button, "No thanks" or Escape. Once seen it stays away on later visits.
const SEEN_KEY = 'newsletter-welcome-seen'
// Earlier versions stored a dismissal under these keys; honour them.
const LEGACY_DISMISSED_KEYS = ['newsletter-popup-dismissed', 'newsletter-sticky-bar-dismissed']
const DELAY_MS = 9_000
const RETRY_MS = 5_000
const MAX_RETRIES = 8
// Pages that already are a form, or that follow a signup.
const QUIET_PATHS = ['/subscribe', '/contact', '/thank-you']

function isQuietPath(pathname: string) {
  return QUIET_PATHS.includes(pathname) || pathname.startsWith('/admin')
}

function alreadyHandled(): boolean {
  try {
    if (isSubscribed()) return true
    if (localStorage.getItem(SEEN_KEY)) return true
    return LEGACY_DISMISSED_KEYS.some((key) => localStorage.getItem(key))
  } catch {
    // Without storage the panel could not remember a dismissal, so it stays away.
    return true
  }
}

function markSeen() {
  try {
    localStorage.setItem(SEEN_KEY, String(Date.now()))
  } catch {
    // Storage is blocked; nothing to remember.
  }
}

// Don't interrupt someone typing or using a dialog.
function visitorIsBusy(): boolean {
  if (document.querySelector('dialog[open]')) return true
  const active = document.activeElement
  return !!active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)
}

export default function WelcomePanel() {
  const pathname = usePathname() ?? '/'
  const [open, setOpen] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const panelRef = useRef<HTMLElement>(null)
  const pathRef = useRef(pathname)
  pathRef.current = pathname

  // One timer for the whole visit, not one per page.
  useEffect(() => {
    if (alreadyHandled()) return
    let tries = 0
    let timer: ReturnType<typeof setTimeout>

    const attempt = () => {
      if (alreadyHandled()) return
      if (isQuietPath(pathRef.current) || visitorIsBusy()) {
        if (++tries < MAX_RETRIES) timer = setTimeout(attempt, RETRY_MS)
        return
      }
      markSeen()
      setOpen(true)
      setAnnouncement('Newsletter invitation shown at the end of the page. Press Escape to dismiss it.')
    }

    timer = setTimeout(attempt, DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  const close = useCallback((message = 'Newsletter invitation dismissed.') => {
    // If focus is inside, hand it back to the page before the panel unmounts.
    if (panelRef.current?.contains(document.activeElement)) {
      document.getElementById('main')?.focus({ preventScroll: true })
    }
    setOpen(false)
    setAnnouncement(message)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !document.querySelector('dialog[open]')) close()
    }
    // A signup, here or in any other form on the page, ends the invitation.
    // The pause leaves this panel's own confirmation readable.
    let closing: ReturnType<typeof setTimeout>
    const onSubscribed = () => {
      closing = setTimeout(() => close(''), 2600)
    }
    document.addEventListener('keydown', onKey)
    window.addEventListener(SUBSCRIBED_EVENT, onSubscribed)
    return () => {
      clearTimeout(closing)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener(SUBSCRIBED_EVENT, onSubscribed)
    }
  }, [open, close])

  const visible = open && !isQuietPath(pathname)

  return (
    <>
      {visible && (
        <aside className="welcome" ref={panelRef} aria-labelledby="welcome-title">
          <button
            className="x-btn"
            type="button"
            aria-label="Close newsletter invitation"
            onClick={() => close()}
          >
            ×
          </button>
          <div className="w-top">
            <Image src="/images/tarek.jpg" alt="" width={52} height={52} />
            <h2 id="welcome-title">New here? I’ll email you the next post.</h2>
          </div>
          <p>
            Practical notes on building with AI — tools I actually use, and what only demos well.
            Every new post, as it publishes.
          </p>
          <QuickSignup source="popup" flat />
          <div className="w-foot">
            <span className="consent">Email newsletter. Free, unsubscribe anytime.</span>
            <button type="button" onClick={() => close()}>No thanks</button>
          </div>
        </aside>
      )}
      <div className="sr-only" role="status" aria-live="polite">{announcement}</div>
    </>
  )
}
