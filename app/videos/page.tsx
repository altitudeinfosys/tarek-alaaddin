import { Metadata } from 'next'
import Link from 'next/link'
import JsonLd from '@/components/JsonLd'
import PostRow from '@/components/blog/PostRow'
import TwoWays from '@/components/TwoWays'
import VideoCard from '@/components/videos/VideoCard'
import { CHANNEL_EVENT, CHANNEL_LABEL } from '@/components/videos/ChannelLabel'
import { getAllPosts } from '@/lib/mdx'
import { absoluteUrl } from '@/lib/site'
import { pickFeatured, type ChannelKey } from '@/lib/video-select'
import {
  FEATURED_VIDEO_IDS,
  YOUTUBE_CHANNELS,
  loadVideos,
  subscribeUrl,
  type Video,
} from '@/lib/youtube'

const title = 'Videos | Tarek Alaaddin'
const description =
  'Videos on AI tools and workflows, plus short talks on habits, money, and mindset.'

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: absoluteUrl('/videos'),
  },
  openGraph: {
    title,
    description,
    url: absoluteUrl('/videos'),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
}

// Refresh the list every 6 hours. Keep in step with CACHE_SECONDS in lib/youtube.ts.
export const revalidate = 21600

function videoSchema(video: Video) {
  return {
    '@type': 'VideoObject',
    name: video.title,
    description: video.description.slice(0, 300) || video.title,
    thumbnailUrl: video.thumbnail,
    uploadDate: video.publishedAt,
    duration: video.duration,
    url: video.url,
    ...(video.embeddable ? { embedUrl: `https://www.youtube-nocookie.com/embed/${video.id}` } : {}),
  }
}

function VideoGrid({ videos, channel, badge }: { videos: Video[]; channel: ChannelKey; badge?: string }) {
  return (
    <div className="v-grid">
      {videos.map((video) => (
        <VideoCard
          key={video.id}
          video={video}
          channel={CHANNEL_EVENT[channel]}
          channelLabel={CHANNEL_LABEL[channel]}
          heading="h4"
          badge={badge}
        />
      ))}
    </div>
  )
}

function ShortsRow({ videos, channel, label }: { videos: Video[]; channel: ChannelKey; label: string }) {
  return (
    <ul className="shorts" tabIndex={0} aria-label={`${label}, scrollable`}>
      {videos.map((video) => (
        <li key={video.id}>
          <VideoCard video={video} channel={CHANNEL_EVENT[channel]} heading="h4" />
        </li>
      ))}
    </ul>
  )
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginTop: 38 }}>
      <h3 className="h3" style={{ marginBottom: 18 }}>{title}</h3>
      {children}
    </div>
  )
}

function Unavailable({ url }: { url: string }) {
  return (
    <p className="note" style={{ marginTop: 24 }}>
      <b>The video list isn’t available right now.</b> You can watch everything{' '}
      <a className="link ext" href={url} target="_blank" rel="noopener noreferrer">on YouTube</a>.
    </p>
  )
}

export default async function VideosPage() {
  const videos = await loadVideos()

  const allAiFull = videos?.ai.full ?? []
  const featured = pickFeatured(allAiFull, FEATURED_VIDEO_IDS)
  const aiFull = allAiFull.filter((video) => !FEATURED_VIDEO_IDS.includes(video.id))
  const aiShorts = videos?.ai.shorts ?? []
  const selfDevelopmentFull = videos?.selfDevelopment.full ?? []
  const selfDevelopmentShorts = videos?.selfDevelopment.shorts ?? []

  const everyVideo = [
    ...allAiFull,
    ...aiShorts,
    ...selfDevelopmentFull,
    ...selfDevelopmentShorts,
  ]
  const recentPosts = getAllPosts().slice(0, 5)

  return (
    <>
      {everyVideo.length > 0 && (
        <JsonLd
          data={{
            '@context': 'https://schema.org',
            '@type': 'ItemList',
            itemListElement: everyVideo.map((video, index) => ({
              '@type': 'ListItem',
              position: index + 1,
              item: videoSchema(video),
            })),
          }}
        />
      )}

      <div className="wrap page-top">
        <p className="eyebrow">Videos</p>
        <h1 className="h-page">Watch and learn.</h1>
        <p className="lede">
          Two channels: hands-on AI tools and workflows, plus short talks on habits, money, and
          mindset.
        </p>

        <div className="chan-cards" style={{ marginTop: 28 }}>
          <div className="chan chan-ai">
            <span className="mono" style={{ color: 'var(--hot-d)' }}>Channel 1 · AI</span>
            <h2 className="h3">{YOUTUBE_CHANNELS.ai.name}</h2>
            <span className="handle">youtube.com/@TarekAlaaddin</span>
            <p>How I use AI agents and coding tools in real work, what they cost, and where they go wrong.</p>
            <a className="btn btn-hot ext" href={subscribeUrl(YOUTUBE_CHANNELS.ai)} target="_blank" rel="noopener noreferrer">
              <span className="play-ico" aria-hidden="true" />
              Subscribe on YouTube<span className="sr-only">: {YOUTUBE_CHANNELS.ai.name}</span>
            </a>
          </div>
          <div className="chan chan-un">
            <span className="mono" style={{ color: 'var(--blue)' }}>Channel 2 · Self-development</span>
            <h2 className="h3">{YOUTUBE_CHANNELS.selfDevelopment.name}</h2>
            <span className="handle">youtube.com/@TarekAlaaddinUnfiltered</span>
            <p>Short, direct talks on habits, money, and mindset.</p>
            <a className="btn btn-blue ext" href={subscribeUrl(YOUTUBE_CHANNELS.selfDevelopment)} target="_blank" rel="noopener noreferrer">
              <span className="play-ico" aria-hidden="true" />
              Subscribe on YouTube<span className="sr-only">: {YOUTUBE_CHANNELS.selfDevelopment.name}</span>
            </a>
          </div>
        </div>
        <p className="small mute" style={{ marginTop: 14 }}>
          Subscribing on YouTube happens on youtube.com and is separate from the{' '}
          <Link className="link" href="/subscribe">email newsletter</Link>.
        </p>

        <nav className="filters" aria-label="On this page" style={{ marginTop: 24 }}>
          <a className="f-btn" href="#ai">AI</a>
          <a className="f-btn" href="#self-development">Self-development</a>
          <a className="f-btn" href="#reading">Related writing</a>
        </nav>
      </div>

      <section id="ai" aria-labelledby="ai-heading" className="sec rule-top" style={{ marginTop: 24 }}>
        <div className="wrap">
          <div className="sec-head" style={{ marginBottom: 0 }}>
            <div>
              <p className="eyebrow">AI</p>
              <h2 id="ai-heading" className="h2">AI tools and workflows</h2>
            </div>
            <a href={YOUTUBE_CHANNELS.ai.url} target="_blank" rel="noopener noreferrer" className="link ext">
              Open on YouTube
            </a>
          </div>

          {!videos && <Unavailable url={YOUTUBE_CHANNELS.ai.url} />}

          {featured.length > 0 && (
            <Group title="Start here">
              <VideoGrid videos={featured} channel="ai" badge="Start here" />
            </Group>
          )}
          {aiFull.length > 0 && (
            <Group title="Latest videos">
              <VideoGrid videos={aiFull} channel="ai" />
            </Group>
          )}
          {aiShorts.length > 0 && (
            <Group title="Shorts">
              <ShortsRow videos={aiShorts} channel="ai" label="AI channel Shorts" />
            </Group>
          )}
        </div>
      </section>

      <section
        id="self-development"
        aria-labelledby="self-development-heading"
        className="sec tint rule-top"
      >
        <div className="wrap">
          <div className="sec-head" style={{ marginBottom: 0 }}>
            <div>
              <p className="eyebrow">Self-development</p>
              <h2 id="self-development-heading" className="h2">Unfiltered</h2>
            </div>
            <a href={YOUTUBE_CHANNELS.selfDevelopment.url} target="_blank" rel="noopener noreferrer" className="link ext">
              Open on YouTube
            </a>
          </div>

          {!videos && <Unavailable url={YOUTUBE_CHANNELS.selfDevelopment.url} />}

          {selfDevelopmentFull.length > 0 && (
            <Group title="Videos">
              <VideoGrid videos={selfDevelopmentFull} channel="selfDevelopment" />
            </Group>
          )}
          {selfDevelopmentShorts.length > 0 && (
            <Group title="Shorts">
              <ShortsRow videos={selfDevelopmentShorts} channel="selfDevelopment" label="Unfiltered Shorts" />
            </Group>
          )}
        </div>
      </section>

      {recentPosts.length > 0 && (
        <section id="reading" aria-labelledby="reading-heading" className="sec rule-top">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <p className="eyebrow">Read the long version</p>
                <h2 id="reading-heading" className="h2">Related writing</h2>
              </div>
              <Link className="link" href="/blog">All posts →</Link>
            </div>
            <div className="rows">
              {recentPosts.map((post) => <PostRow key={post.slug} post={post} />)}
            </div>
          </div>
        </section>
      )}

      <section className="sec tint rule-top" aria-label="Two ways to follow">
        <div className="wrap">
          <TwoWays source="videos" />
        </div>
      </section>
    </>
  )
}
