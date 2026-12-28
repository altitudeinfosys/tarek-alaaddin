'use client'

import { Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import Turnstile from '@/components/Turnstile'
import TopicSelector from './TopicSelector'
import Button from '@/components/ui/Button'
import { siteKey, useNewsletterSignup } from './useNewsletterSignup'

export default function NewsletterForm() {
  // Keep the default form in the static HTML while Next resolves the query.
  return (
    <Suspense fallback={<SignupForm aiOnly={false} />}>
      <FormWithTopic />
    </Suspense>
  )
}

function FormWithTopic() {
  const aiOnly = useSearchParams().get('topic') === 'ai'
  return <SignupForm key={aiOnly ? 'ai' : 'default'} aiOnly={aiOnly} />
}

function SignupForm({ aiOnly }: { aiOnly: boolean }) {
  const { formData, setFormData, topics, setTopics, pending, error, submit, attempt, verification } =
    useNewsletterSignup(aiOnly)

  return (
    <form onSubmit={submit} method="post" className="space-y-6">
      {/* Email */}
      <div>
        <label htmlFor="email" className="block font-bold text-[15px] mb-1.5">
          Email
        </label>
        <input
          type="email"
          id="email"
          required
          value={formData.email}
          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          className="field"
          placeholder="you@example.com"
          autoComplete="email"
        />
      </div>

      {/* First Name */}
      <div>
        <label htmlFor="firstName" className="block font-bold text-[15px] mb-1.5">
          First name <span className="font-normal text-muted">(optional)</span>
        </label>
        <input
          type="text"
          id="firstName"
          value={formData.firstName}
          onChange={(e) => setFormData({ ...formData, firstName: e.target.value })}
          className="field"
          autoComplete="given-name"
        />
      </div>

      {/* Topic Selector */}
      <TopicSelector selectedTopics={topics} onChange={setTopics} />

      {/* Error Message */}
      {error && (
        <div
          role="alert"
          aria-live="polite"
          className="p-4 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 rounded-md text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {siteKey && <Turnstile key={attempt} {...verification} />}

      {/* Submit Button */}
      <Button
        type="submit"
        disabled={pending}
        fullWidth
        size="lg"
      >
        {pending ? (
          <span className="flex items-center justify-center">
            Subscribing...
            <svg className="ml-2 h-5 w-5 animate-spin" fill="none" viewBox="0 0 24 24">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
          </span>
        ) : (
          'Subscribe'
        )}
      </Button>

      <p className="consent">
        By subscribing, you agree to receive emails from me. You can unsubscribe at any time. This is the email newsletter; YouTube is a separate subscription.
      </p>
    </form>
  )
}
