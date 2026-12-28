import Image from 'next/image'
import Link from 'next/link'
import HeroSignup from '@/components/home/HeroSignup'
import PortraitLens from '@/components/home/PortraitLens'
import HomeVideos from '@/components/home/HomeVideos'
import BlogPostsSection from '@/components/home/BlogPostsSection'
import PhotoReel from '@/components/home/PhotoReel'
import AppsGrid from '@/components/home/AppsGrid'
import TrackedLink from '@/components/home/TrackedLink'
import TwoWays from '@/components/TwoWays'
import { apps } from '@/data/apps'
import { getAllPosts } from '@/lib/mdx'
import { YOUTUBE_CHANNELS, subscribeUrl } from '@/lib/youtube-channels'

// Refresh the video rows every 6 hours. Keep in step with CACHE_SECONDS in lib/youtube.ts.
export const revalidate = 21600

export default function Home() {
  const postCount = getAllPosts().length
  const channelCount = Object.keys(YOUTUBE_CHANNELS).length

  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <p className="eyebrow">Software engineer · Round Rock, Texas</p>
            <h1 className="h1" style={{ marginTop: 18 }}>
              I build the software. Then I <em>show the work.</em>
            </h1>
            <p className="lede">
              I’m Tarek. I build apps, then show how on YouTube and in writing — practical videos
              and notes on building with AI, from someone who ships.
            </p>
            <div className="lanes">
              <div>
                <p className="mono lane-l"><span className="way-n">1</span>Watch · YouTube</p>
                <div className="btn-row">
                  <Link className="btn btn-ink" href="/videos">
                    <span className="play-ico" aria-hidden="true" />
                    Watch the videos
                  </Link>
                  <a
                    className="btn ext"
                    href={subscribeUrl(YOUTUBE_CHANNELS.ai)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Subscribe on YouTube
                  </a>
                </div>
              </div>
              <div>
                <p className="mono lane-l"><span className="way-n">2</span>Read · email newsletter</p>
                <HeroSignup />
              </div>
            </div>
          </div>
          <div className="hero-fig">
            <PortraitLens appCount={apps.length} postCount={postCount} />
          </div>
        </div>
      </section>

      <div className="facts">
        <ul className="wrap" aria-label="At a glance">
          <li><b>20+</b><span>years building enterprise systems</span></li>
          <li><b>{apps.length}</b><span>apps built and run solo</span></li>
          <li><b>{postCount}</b><span>posts on building with AI</span></li>
          <li><b>{channelCount}</b><span>YouTube channels</span></li>
        </ul>
      </div>

      <HomeVideos />
      <BlogPostsSection />

      <section className="sec ink-band on-dark">
        <div className="wrap">
          <PhotoReel />
        </div>
      </section>

      <AppsGrid />

      <section className="sec tint rule-top" aria-labelledby="follow-title">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <p className="eyebrow">Two ways to follow</p>
              <h2 className="h2" id="follow-title">Read it or watch it. They’re separate subscriptions.</h2>
            </div>
          </div>
          <TwoWays source="home" />
        </div>
      </section>

      <section className="sec-tight rule-top" aria-labelledby="hire-title">
        <div className="wrap fit">
          <div className="side-photo shadow-blue">
            <Image
              src="/images/tarek-presenter.jpg"
              alt="Tarek presenting a platform architecture to a team"
              width={1536}
              height={1024}
              sizes="(max-width: 820px) 100vw, 580px"
            />
          </div>
          <div>
            <p className="eyebrow">The day job</p>
            <h2 className="h2" id="hire-title" style={{ marginTop: 12 }}>Hiring, or want to connect?</h2>
            <p className="lede" style={{ marginTop: 10 }}>
              20+ years building large-scale, mission-critical systems in Java/Spring, React, and
              cloud. Have an opportunity or want to connect? I’d love to hear from you.
            </p>
            <div className="btn-row">
              <TrackedLink className="btn btn-ink" href="/contact" event="contact_click_cta">Get in touch</TrackedLink>
              <TrackedLink className="btn" href="/resume" event="resume_click_cta">View resume</TrackedLink>
            </div>
          </div>
        </div>
      </section>
    </>
  )
}
