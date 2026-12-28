'use client'

import { useEffect, useState } from 'react'
import QuickSignup from './newsletter/QuickSignup'
import { isSubscribed } from '@/lib/newsletter-signup'

/**
 * Inline signup card below every blog post. Hidden for visitors who already
 * subscribed (the shared localStorage flag the other forms set).
 */
interface EndOfPostNewsletterCardProps {
  source?: 'end-of-post' | 'videos'
  heading?: string
}

export default function EndOfPostNewsletterCard({
  source = 'end-of-post',
  heading = 'Get posts like this in your inbox.',
}: EndOfPostNewsletterCardProps) {
  // Read once on load. A signup made in this card must not hide its own confirmation.
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    setHidden(isSubscribed())
  }, [])

  if (hidden) return null

  return (
    <section aria-labelledby="endofpost-newsletter-heading" className="inline-sub not-prose">
      <div>
        <h2 id="endofpost-newsletter-heading" className="h3">{heading}</h2>
        <p style={{ marginTop: 6 }}>
          New posts on AI engineering, automation, and building products — no fluff. This is the
          email newsletter, not YouTube.
        </p>
      </div>
      <QuickSignup
        source={source}
        consent="No spam. One email per post. Unsubscribe anytime."
      />
    </section>
  )
}
