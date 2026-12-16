'use client'

import { useState } from 'react'
import Turnstile from '@/components/Turnstile'
import TopicSelector from '@/components/newsletter/TopicSelector'
import { siteKey, useNewsletterSignup } from '@/components/newsletter/useNewsletterSignup'
import s from './Home.module.css'

export default function InlineSignup() {
  const { formData, setFormData, topics, setTopics, pending, error, submit, attempt, verification } =
    useNewsletterSignup(true)
  const [started, setStarted] = useState(false)
  const selection = [
    topics.productivity && 'Productivity',
    topics.ai && 'AI',
    topics.marketing && 'Marketing',
  ].filter(Boolean).join(', ')

  return (
    <form
      method="post"
      aria-labelledby="invitation"
      aria-describedby="signup-consent"
      onFocus={() => setStarted(true)}
      onSubmit={event => {
        setStarted(true)
        submit(event)
      }}
    >
      <div className={s.fields}>
        <label htmlFor="firstName">
          Name <span>(optional)</span>
          <input
            id="firstName"
            type="text"
            autoComplete="given-name"
            value={formData.firstName}
            onChange={event => setFormData({ ...formData, firstName: event.target.value })}
          />
        </label>
        <label htmlFor="email">
          Email
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={formData.email}
            onChange={event => setFormData({ ...formData, email: event.target.value })}
          />
        </label>
        <button type="submit" disabled={pending || !siteKey}>{pending ? 'Subscribing…' : 'Subscribe'}</button>
      </div>
      <div className={s.notes}>
        <p id="signup-consent">By subscribing, you agree to receive emails from me. Unsubscribe anytime.</p>
        <details>
          <summary>Topics · {selection || 'Select at least one'}</summary>
          <div className={s.choices}>
            <TopicSelector compact selectedTopics={topics} onChange={setTopics} />
            <p>Already subscribed? Your current preferences will stay the same.</p>
          </div>
        </details>
      </div>
      {started && siteKey && (
        <div className={s.verification}>
          <Turnstile key={attempt} {...verification} />
        </div>
      )}
      <p role="status" className={s.status}>{pending && 'Submitting your subscription…'}</p>
      {(!siteKey || error) && (
        <p role="alert" className={s.error}>
          {error || 'Verification is unavailable. Please try again later.'}
        </p>
      )}
    </form>
  )
}
