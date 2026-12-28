'use client'

import { useId, useState } from 'react'
import { track } from '@vercel/analytics'
import { markSubscribed } from '@/lib/newsletter-signup'

export type SignupSource = 'popup' | 'footer' | 'end-of-post' | 'videos' | 'home' | 'blog'

interface QuickSignupProps {
  /** Recorded with the subscriber; the endpoint only accepts known values. */
  source: SignupSource
  button?: string
  /** Shown under the field. Omit where the surrounding copy already says it. */
  consent?: string
  flat?: boolean
  onSuccess?: () => void
}

type Status = 'idle' | 'submitting' | 'success'

// One-field email signup. Posts to the honeypot-protected endpoint the footer
// and popup already used, so it needs no verification widget on every page.
export default function QuickSignup({
  source,
  button = 'Subscribe',
  consent,
  flat = false,
  onSuccess,
}: QuickSignupProps) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [honeypot, setHoneypot] = useState('')
  const [status, setStatus] = useState<Status>('idle')
  const [error, setError] = useState('')

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (status === 'submitting') return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address.')
      return
    }
    setError('')
    setStatus('submitting')
    try {
      const response = await fetch('/api/newsletter/popup-subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), honeypot, source }),
      })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Something went wrong')
      setStatus('success')
      markSubscribed()
      track('newsletter_quick_submit', { source })
      onSuccess?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
      setStatus('idle')
    }
  }

  if (status === 'success') {
    return (
      <div className="form-done" role="status">
        <span className="tick" aria-hidden="true">✓</span>
        <div>
          <b>You’re in.</b>
          <span className="small">Check your inbox for a welcome note.</span>
        </div>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-label="Subscribe to the email newsletter">
      <div className={flat ? 'subform subform-flat' : 'subform'}>
        {/* Honeypot: hidden from people, filled by bots */}
        <input
          type="text"
          name="company"
          value={honeypot}
          onChange={(event) => setHoneypot(event.target.value)}
          className="hidden"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
        />
        <label className="sr-only" htmlFor={`${id}-email`}>Email address</label>
        <input
          id={`${id}-email`}
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button className="btn btn-hot" type="submit" disabled={status === 'submitting'}>
          {status === 'submitting' ? 'Subscribing…' : button}
        </button>
      </div>
      {error && (
        <p className="form-msg err" role="alert" id={`${id}-error`}>
          {error}
        </p>
      )}
      {consent && <p className="consent">{consent}</p>}
    </form>
  )
}
