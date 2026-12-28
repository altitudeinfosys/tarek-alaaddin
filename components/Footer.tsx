import Link from 'next/link'
import FooterNav from './FooterNav'
import QuickSignup from './newsletter/QuickSignup'
import { apps } from '@/data/apps'
import { SOCIAL_LINKS } from '@/lib/social'
import { YOUTUBE_CHANNELS } from '@/lib/youtube-channels'

export default function Footer() {
  const currentYear = new Date().getFullYear()
  const external = { target: '_blank', rel: 'noopener noreferrer', className: 'ext' }

  return (
    <footer className="site-foot on-dark">
      <div className="wrap">
        <FooterNav />
        <div className="foot-grid">
          <div>
            <h3>Watch &amp; read</h3>
            <ul>
              <li><a href={YOUTUBE_CHANNELS.ai.url} {...external}>YouTube — AI channel</a></li>
              <li><a href={YOUTUBE_CHANNELS.selfDevelopment.url} {...external}>YouTube — Unfiltered</a></li>
              <li><Link href="/writing">Writing archive</Link></li>
              <li><a href="/feed.xml">RSS feed</a></li>
            </ul>
          </div>
          <div>
            <h3>Apps</h3>
            <ul>
              {apps.map((app) => (
                <li key={app.id}><a href={app.url} {...external}>{app.name}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Follow</h3>
            <ul>
              {SOCIAL_LINKS.filter((link) => link.name !== 'YouTube').map((link) => (
                <li key={link.name}><a href={link.url} {...external}>{link.name}</a></li>
              ))}
            </ul>
          </div>
          <div>
            <h3>Email newsletter</h3>
            <p className="text-[15.5px]">
              Practical notes on AI tooling and engineering. No spam, unsubscribe any time.
            </p>
            <QuickSignup source="footer" flat />
          </div>
        </div>
        <div className="foot-base">
          <span>© {currentYear} Tarek Alaaddin · Round Rock, Texas</span>
          <span>Email and YouTube are separate subscriptions.</span>
        </div>
      </div>
    </footer>
  )
}
