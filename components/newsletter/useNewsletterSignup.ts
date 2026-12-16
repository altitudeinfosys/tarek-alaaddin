'use client'

import { useRouter } from 'next/navigation'
import { useState, type FormEvent } from 'react'

export const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ''

// Both entry points submit the same consent and verification data. The initial
// topic belongs to this form only. Existing subscriptions are handled server-side.
export function useNewsletterSignup(aiOnly: boolean) {
  const router = useRouter()
  const [formData, setFormData] = useState({ email: '', firstName: '' })
  const [topics, setTopics] = useState({ productivity: !aiOnly, ai: aiOnly, marketing: false })
  const [token, setToken] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const [verificationError, setVerificationError] = useState('')

  function verify(value: string) {
    setToken(value)
    // A fresh automatic challenge must not dismiss an API failure.
    setVerificationError('')
  }

  function expire() {
    setToken(null)
    setVerificationError('Verification expired. Please complete the check again.')
  }

  function verificationFailed() {
    setToken(null)
    setVerificationError('Verification failed to load. Please refresh the page and try again.')
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    setError('')
    if (!Object.values(topics).some(Boolean)) {
      setError('Please select at least one topic.')
      return
    }
    if (!siteKey || !token) {
      if (!verificationError) {
        setVerificationError(!siteKey ? 'Verification is unavailable. Please try again later.' : 'Please complete the verification.')
      }
      return
    }

    setPending(true)
    try {
      const response = await fetch('/api/newsletter/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...formData, topics, turnstileToken: token }),
      })
      const result = await response.json()
      if (!response.ok || !result.success) {
        setError(result.error || 'Could not subscribe. Please try again.')
      } else {
        router.push('/thank-you')
        return
      }
    } catch {
      setError('Could not confirm your subscription. Please try again.')
    }
    // A failed request may already have consumed the single-use token.
    setPending(false)
    setToken(null)
    setAttempt(previous => previous + 1)
  }

  return {
    formData, setFormData, topics, setTopics, pending, submit, attempt,
    error: error || verificationError,
    verification: { siteKey, onVerify: verify, onError: verificationFailed, onExpire: expire },
  }
}
