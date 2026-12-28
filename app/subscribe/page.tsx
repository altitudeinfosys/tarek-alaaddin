import { Metadata } from 'next'
import NewsletterForm from '@/components/newsletter/NewsletterForm'
import PostRow from '@/components/blog/PostRow'
import { getAllPosts } from '@/lib/mdx'
import { absoluteUrl } from '@/lib/site'
import { YOUTUBE_CHANNELS, subscribeUrl } from '@/lib/youtube-channels'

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

const GETS = [
  ['Every new post, as it publishes:', 'AI engineering, automation, and productivity — no digests, no filler'],
  ['Tools I actually use:', 'Claude, agents, MCP, n8n — what works and what only demos well'],
  ['Build notes:', 'What it takes to ship apps solo, from idea to the App Store'],
]

export default function SubscribePage() {
  const recent = getAllPosts().slice(0, 4)

  return (
    <>
      <div className="wrap page-top">
        <p className="eyebrow">Subscribe</p>
        <h1 className="h-page">Get new posts by email.</h1>
        <p className="lede">
          Practical notes on AI tooling, automation, and building software that ships —
          straight from what I learn shipping Taskitos, ExpandNote, SayCopy, and PropertyPulse360.
        </p>

        <div className="split" style={{ margin: '34px 0 60px' }}>
          <div className="panel panel-pad panel-shadow">
            <h2 className="h3" style={{ marginBottom: 18 }}>Email newsletter</h2>
            <NewsletterForm />
            <p className="consent">
              No spam. Unsubscribe anytime — every email has a one-click link. I respect your
              privacy and will never share your email.
            </p>
          </div>

          <div>
            <h2 className="h3">What you’ll get</h2>
            <ul className="gets" style={{ marginTop: 8 }}>
              {GETS.map(([title, body]) => (
                <li key={title}>
                  <span className="tick" aria-hidden="true">✓</span>
                  <span><strong>{title}</strong> {body}</span>
                </li>
              ))}
            </ul>
            {recent.length > 0 && (
              <>
                <h2 className="h3" style={{ marginTop: 30 }}>Recent posts subscribers received</h2>
                <div className="rows" style={{ marginTop: 12 }}>
                  {recent.map((post) => <PostRow key={post.slug} post={post} longDate={false} />)}
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      <section className="sec tint rule-top" aria-labelledby="youtube-title">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <p className="eyebrow">Prefer video?</p>
              <h2 className="h2" id="youtube-title">YouTube is a separate subscription.</h2>
              <p className="lede" style={{ marginTop: 10 }}>
                The email list sends you posts. To get the videos, subscribe on YouTube — it opens
                youtube.com and uses your YouTube account, not your email.
              </p>
            </div>
          </div>
          <div className="chan-cards">
            <div className="chan chan-ai">
              <span className="mono" style={{ color: 'var(--hot-d)' }}>AI tools and workflows</span>
              <h3 className="h3">{YOUTUBE_CHANNELS.ai.name}</h3>
              <a className="btn btn-hot ext" href={subscribeUrl(YOUTUBE_CHANNELS.ai)} target="_blank" rel="noopener noreferrer">
                <span className="play-ico" aria-hidden="true" />
                Subscribe on YouTube<span className="sr-only">: {YOUTUBE_CHANNELS.ai.name}</span>
              </a>
            </div>
            <div className="chan chan-un">
              <span className="mono" style={{ color: 'var(--blue)' }}>Habits, money, mindset</span>
              <h3 className="h3">{YOUTUBE_CHANNELS.selfDevelopment.name}</h3>
              <a className="btn btn-blue ext" href={subscribeUrl(YOUTUBE_CHANNELS.selfDevelopment)} target="_blank" rel="noopener noreferrer">
                <span className="play-ico" aria-hidden="true" />
                Subscribe on YouTube<span className="sr-only">: {YOUTUBE_CHANNELS.selfDevelopment.name}</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
