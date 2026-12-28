'use client'

import { useState } from 'react'
import Turnstile from '@/components/Turnstile'
import { siteKey, useNewsletterSignup } from '@/components/newsletter/useNewsletterSignup'

// The hero's email lane. Same verified signup the home page already had:
// the check loads once the visitor reaches for the form, and a successful
// signup lands on /thank-you.
export default function HeroSignup() {
  const { formData, setFormData, pending, error, submit, attempt, verification } =
    useNewsletterSignup(true)
  const [started, setStarted] = useState(false)
  const message = error || (started && !siteKey ? 'Verification is unavailable. Please try again later.' : '')

  return (
    <form
      method="post"
      aria-label="Subscribe to the email newsletter"
      aria-describedby="hero-consent"
      onFocus={() => setStarted(true)}
      onSubmit={(event) => {
        setStarted(true)
        submit(event)
      }}
    >
      <div className="subform">
        <label className="sr-only" htmlFor="hero-email">Email address</label>
        <input
          id="hero-email"
          type="email"
          name="email"
          autoComplete="email"
          placeholder="you@example.com"
          required
          value={formData.email}
          onChange={(event) => setFormData({ ...formData, email: event.target.value })}
        />
        <button className="btn btn-hot" type="submit" disabled={pending || !siteKey}>
          {pending ? 'Subscribing…' : 'Get posts by email'}
        </button>
      </div>
      {started && siteKey && (
        <div className="mt-3">
          <Turnstile key={attempt} {...verification} theme="light" />
        </div>
      )}
      <p role="status" className="sr-only">{pending && 'Submitting your subscription…'}</p>
      {message && (
        <p role="alert" className="form-msg err">{message}</p>
      )}
      <p className="consent" id="hero-consent">
        By subscribing, you agree to receive emails from me. Unsubscribe anytime. This is separate
        from subscribing on YouTube.
      </p>
    </form>
  )
}
