import { Metadata } from 'next'
import NewsletterForm from '@/components/newsletter/NewsletterForm'
import { absoluteUrl } from '@/lib/site'

export const metadata: Metadata = {
  title: 'Subscribe | Tarek Alaaddin',
  description: 'Get new posts by email — practical notes on AI tooling, automation, and building software that ships.',
  alternates: {
    canonical: absoluteUrl('/subscribe'),
  },
  openGraph: {
    title: 'Subscribe to Newsletter | Tarek Alaaddin',
    description: 'Get new posts by email — AI tooling, automation, and building software that ships.',
    url: absoluteUrl('/subscribe'),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
}

export default function SubscribePage() {
  return (
    <div className="site-width page-intro">
      <div className="max-w-[40rem] mx-auto">
        <header>
          <h1 className="page-title mb-4">
            Get new posts by email
          </h1>

          <p className="text-lg text-copy mb-8">
            Practical notes on AI tooling, automation, and building software that ships —
            straight from what I learn shipping Taskitos, ExpandNote, SayCopy, and PropertyPulse360.
          </p>
        </header>

        <NewsletterForm />

        {/* Trust Signals */}
        <div className="mt-5 text-center text-sm text-gray-500 dark:text-gray-400">
          <p>Join the newsletter. No spam. Unsubscribe anytime.</p>
          <p className="mt-2">I respect your privacy and will never share your email.</p>
        </div>

        {/* What You'll Get */}
        <div className="border-t border-rule mt-10 pt-8">
          <h2 className="font-display text-2xl font-medium mb-4">
            What you’ll get
          </h2>
          <ul className="space-y-3">
            <li className="flex items-start">
              <svg className="w-5 h-5 text-primary-600 dark:text-primary-400 mr-3 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-gray-700 dark:text-gray-300">
                <strong>Every new post, as it publishes:</strong> AI engineering, automation, and productivity — no digests, no filler
              </span>
            </li>
            <li className="flex items-start">
              <svg className="w-5 h-5 text-primary-600 dark:text-primary-400 mr-3 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-gray-700 dark:text-gray-300">
                <strong>Tools I actually use:</strong> Claude, agents, MCP, n8n — what works and what only demos well
              </span>
            </li>
            <li className="flex items-start">
              <svg className="w-5 h-5 text-primary-600 dark:text-primary-400 mr-3 mt-0.5 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <span className="text-gray-700 dark:text-gray-300">
                <strong>Build notes:</strong> What it takes to ship apps solo, from idea to the App Store
              </span>
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
