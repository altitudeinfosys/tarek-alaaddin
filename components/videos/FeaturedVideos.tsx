import Link from 'next/link'
import VideoCard from './VideoCard'
import { CHANNEL_EVENT, CHANNEL_LABEL } from './ChannelLabel'
import { FEATURED_VIDEO_IDS, loadVideosOptional } from '@/lib/youtube'
import { pickFeatured } from '@/lib/video-select'

// The blog's "Prefer to watch?" section: the Start-here videos under their
// heading. The whole section, heading included, is left out when YouTube data
// isn't available, so the page never shows a heading over nothing.
export default async function FeaturedVideos({ heading = 'h3' }: { heading?: 'h3' | 'h4' }) {
  const videos = await loadVideosOptional()
  const featured = videos ? pickFeatured(videos.ai.full, FEATURED_VIDEO_IDS) : []
  if (featured.length === 0) return null

  return (
    <section style={{ margin: 'clamp(40px,5vw,70px) 0' }} aria-labelledby="blog-videos">
      <div className="sec-head">
        <div>
          <p className="eyebrow">Prefer to watch?</p>
          <h2 className="h2" id="blog-videos">The same topics, on video.</h2>
        </div>
        <Link className="link" href="/videos">All videos →</Link>
      </div>
      <div className="v-grid lead-first">
        {featured.map((video) => (
          <VideoCard
            key={video.id}
            video={video}
            channel={CHANNEL_EVENT.ai}
            channelLabel={CHANNEL_LABEL.ai}
            heading={heading}
          />
        ))}
      </div>
    </section>
  )
}
