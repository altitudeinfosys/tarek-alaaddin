'use client'

import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import Turnstile from '@/components/Turnstile'

const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || ''

export default function ContactPageClient() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    subject: '',
    message: '',
  })
  const [status, setStatus] = useState<'idle' | 'loading' | 'success' | 'error'>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null)
  const [verificationAttempt, setVerificationAttempt] = useState(0)
  const [touched, setTouched] = useState({
    name: false,
    email: false,
    subject: false,
    message: false,
  })

  const trimmedFormData = {
    name: formData.name.trim(),
    email: formData.email.trim(),
    subject: formData.subject.trim(),
    message: formData.message.trim(),
  }
  const isEmailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedFormData.email)
  const isFormComplete =
    Boolean(trimmedFormData.name) &&
    isEmailValid &&
    Boolean(trimmedFormData.subject) &&
    Boolean(trimmedFormData.message)
  const isVerificationComplete = !TURNSTILE_SITE_KEY || Boolean(turnstileToken)
  const isSubmitDisabled = status === 'loading' || !isFormComplete || !isVerificationComplete

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target
    setFormData((prev) => ({ ...prev, [name]: value }))
  }

  const handleBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>
  ) => {
    const { name } = e.target
    setTouched((prev) => ({ ...prev, [name]: true }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    setTouched({ name: true, email: true, subject: true, message: true })

    if (!isFormComplete) {
      setStatus('error')
      setErrorMessage('Please complete the required fields before sending.')
      return
    }

    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setStatus('error')
      setErrorMessage('Please complete the verification.')
      return
    }

    setStatus('loading')
    setErrorMessage('')

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ ...formData, turnstileToken }),
      })

      if (!response.ok) {
        throw new Error('Failed to send message')
      }

      setStatus('success')
      setFormData({ name: '', email: '', subject: '', message: '' })
      setTouched({ name: false, email: false, subject: false, message: false })
    } catch {
      setStatus('error')
      setErrorMessage('Failed to send message. Please try again later.')
    } finally {
      // A verification token is single-use, including after a delivery failure.
      setTurnstileToken(null)
      setVerificationAttempt((attempt) => attempt + 1)
    }
  }

  return (
    <div>
      {/* Main Content */}
      <div className="wrap page-top">
        <div>
          {/* Page Header */}
          <div className="mb-8">
            <p className="eyebrow">Contact</p>
            <h1 className="h-page">Get in touch.</h1>
            <p className="lede" style={{ marginTop: 16 }}>
              Have an opportunity or want to connect? I&apos;d love to hear from you.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            {/* Contact Form */}
            <div className="lg:col-span-2 min-w-0">
              <div className="panel panel-pad panel-shadow">
                <h2 className="h3 mb-6">
                  Send a message
                </h2>
                <form onSubmit={handleSubmit} noValidate className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <label
                        htmlFor="name"
                        className="block text-sm font-medium mb-2"
                      >
                        Full Name
                      </label>
                      <input
                        type="text"
                        id="name"
                        name="name"
                        required
                        aria-invalid={touched.name && !trimmedFormData.name}
                        aria-describedby="name-error"
                        value={formData.name}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className="field"
                        placeholder="John Doe"
                      />
                      {touched.name && !trimmedFormData.name && (
                        <p id="name-error" className="mt-2 text-sm text-red-600 dark:text-red-400">
                          Enter your name.
                        </p>
                      )}
                    </div>
                    <div>
                      <label
                        htmlFor="email"
                        className="block text-sm font-medium mb-2"
                      >
                        Email Address
                      </label>
                      <input
                        type="email"
                        id="email"
                        name="email"
                        required
                        aria-invalid={touched.email && !isEmailValid}
                        aria-describedby="email-error"
                        value={formData.email}
                        onChange={handleChange}
                        onBlur={handleBlur}
                        className="field"
                        placeholder="Your email address"
                      />
                      {touched.email && !isEmailValid && (
                        <p id="email-error" className="mt-2 text-sm text-red-600 dark:text-red-400">
                          Enter a valid email address.
                        </p>
                      )}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="subject"
                      className="block text-sm font-medium mb-2"
                    >
                      Subject
                    </label>
                    <select
                      id="subject"
                      name="subject"
                      required
                      aria-invalid={touched.subject && !trimmedFormData.subject}
                      aria-describedby="subject-error"
                      value={formData.subject}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      className="field"
                    >
                      <option value="" disabled>
                        Select a topic...
                      </option>
                      <option value="job-opportunity">Job Opportunity</option>
                      <option value="consulting">Consulting Inquiry</option>
                      <option value="collaboration">Collaboration</option>
                      <option value="other">Other</option>
                    </select>
                    {touched.subject && !trimmedFormData.subject && (
                      <p id="subject-error" className="mt-2 text-sm text-red-600 dark:text-red-400">
                        Choose a subject.
                      </p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="message"
                      className="block text-sm font-medium mb-2"
                    >
                      Message
                    </label>
                    <textarea
                      id="message"
                      name="message"
                      rows={6}
                      required
                      aria-invalid={touched.message && !trimmedFormData.message}
                      aria-describedby="message-error"
                      value={formData.message}
                      onChange={handleChange}
                      onBlur={handleBlur}
                      className="field"
                      placeholder="Tell me about the opportunity or what you'd like to discuss..."
                    ></textarea>
                    {touched.message && !trimmedFormData.message && (
                      <p id="message-error" className="mt-2 text-sm text-red-600 dark:text-red-400">
                        Enter a message.
                      </p>
                    )}
                  </div>

                  {status === 'success' && (
                    <div role="status" className="p-4 bg-green-50 dark:bg-green-900/30 border border-green-200 dark:border-green-800 rounded-md flex items-center text-green-700 dark:text-green-300">
                      <svg
                        className="h-5 w-5 mr-2"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                      Thank you for your message! I&apos;ll get back to you shortly.
                    </div>
                  )}

                  {status === 'error' && (
                    <div role="alert" className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-md text-red-700 dark:text-red-300">
                      {errorMessage}
                    </div>
                  )}

                  {/* Cloudflare Turnstile */}
                  {TURNSTILE_SITE_KEY && (
                    <Turnstile
                      key={verificationAttempt}
                      siteKey={TURNSTILE_SITE_KEY}
                      onExpire={() => setTurnstileToken(null)}
                      onVerify={(token) => setTurnstileToken(token)}
                      onError={() => setTurnstileToken(null)}
                    />
                  )}

                  <div className="pt-4">
                    <button
                      type="submit"
                      disabled={isSubmitDisabled}
                      className="btn-flat btn-flat-primary w-full md:w-auto disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {status === 'loading' ? (
                        <>
                          Sending...
                          <svg
                            className="ml-2 h-5 w-5 animate-spin"
                            fill="none"
                            viewBox="0 0 24 24"
                          >
                            <circle
                              className="opacity-25"
                              cx="12"
                              cy="12"
                              r="10"
                              stroke="currentColor"
                              strokeWidth="4"
                            ></circle>
                            <path
                              className="opacity-75"
                              fill="currentColor"
                              d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                            ></path>
                          </svg>
                        </>
                      ) : (
                        <>
                          Send Message
                          <svg
                            className="ml-2 h-5 w-5"
                            fill="none"
                            stroke="currentColor"
                            viewBox="0 0 24 24"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                            />
                          </svg>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            </div>

            {/* Contact Info */}
            <div className="lg:col-span-1 space-y-6">
              <div className="side-photo">
                <Image
                  src="/images/tarek-presenter.jpg"
                  alt="Tarek presenting a platform architecture to a team"
                  width={1536}
                  height={1024}
                  sizes="(max-width: 1024px) 100vw, 380px"
                />
              </div>
              <div className="border-t border-rule pt-6">
                <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-gray-900 dark:text-white mb-5">
                  Contact info
                </h2>

                <div className="space-y-6">
                  {/* Location */}
                  <div className="flex items-start">
                    <div className="bg-primary-50 dark:bg-primary-900/30 p-2.5 rounded-md mr-4">
                      <svg
                        className="h-6 w-6 text-primary-600 dark:text-primary-400"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
                        />
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={2}
                          d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
                        />
                      </svg>
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide">
                        Location
                      </p>
                      <p className="text-gray-900 dark:text-white font-medium">
                        Round Rock, Texas
                      </p>
                      <p className="text-gray-600 dark:text-gray-400 text-sm mt-1">
                        Austin Metro Area
                      </p>
                    </div>
                  </div>

                </div>
              </div>

              {/* Social Links Card */}
              <div className="border-t border-rule pt-6">
                <h2 className="font-display text-2xl font-medium tracking-[-0.02em] text-gray-900 dark:text-white mb-2">Let&apos;s connect</h2>
                <p className="text-[0.95rem] text-gray-700 dark:text-gray-300 mb-5">
                  Find me on LinkedIn, X, or check out my work on GitHub. Not hiring, just curious?{' '}
                  <Link className="link" href="/subscribe">Get new posts by email</Link> or{' '}
                  <Link className="link" href="/videos">watch the videos</Link>.
                </p>
                <div className="flex gap-2">
                  <a
                    href="https://www.linkedin.com/in/tarekalaaddin/"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="LinkedIn"
                    className="w-10 h-10 flex items-center justify-center rounded-md border border-gray-300 dark:border-gray-700 text-gray-600 hover:text-primary-600 hover:border-primary-600 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:border-primary-400 transition-colors"
                  >
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                    </svg>
                  </a>
                  <a
                    href="https://github.com/altitudeinfosys"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="GitHub"
                    className="w-10 h-10 flex items-center justify-center rounded-md border border-gray-300 dark:border-gray-700 text-gray-600 hover:text-primary-600 hover:border-primary-600 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:border-primary-400 transition-colors"
                  >
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M12 0c-6.626 0-12 5.373-12 12 0 5.302 3.438 9.8 8.207 11.387.599.111.793-.261.793-.577v-2.234c-3.338.726-4.033-1.416-4.033-1.416-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23.957-.266 1.983-.399 3.003-.404 1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222v3.293c0 .319.192.694.801.576 4.765-1.589 8.199-6.086 8.199-11.386 0-6.627-5.373-12-12-12z" />
                    </svg>
                  </a>
                  <a
                    href="https://x.com/tarekalaaddin"
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label="X"
                    className="w-10 h-10 flex items-center justify-center rounded-md border border-gray-300 dark:border-gray-700 text-gray-600 hover:text-primary-600 hover:border-primary-600 dark:text-gray-400 dark:hover:text-primary-400 dark:hover:border-primary-400 transition-colors"
                  >
                    <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
                    </svg>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
