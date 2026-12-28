'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { isSubscribed } from '@/lib/newsletter-signup'

/**
 * Mid-article CTA block that authors (or the content pipeline) can drop into an
 * MDX post with <InlineNewsletterCTA />. Hidden for known subscribers so loyal
 * readers aren't hassled.
 */
export default function InlineNewsletterCTA() {
  const [isSubscriber, setIsSubscriber] = useState<boolean | null>(null)

  useEffect(() => {
    setIsSubscriber(isSubscribed())
  }, [])

  if (isSubscriber) return null

  return (
    <aside className="not-prose note my-10">
      <p><b>Enjoying this?</b></p>
      <p className="mt-1">
        I write about AI engineering and shipping real products. Get each new
        post by email. No fluff.
      </p>
      <Link href="/subscribe" className="link mt-3 inline-block">
        Subscribe by email →
      </Link>
    </aside>
  )
}
