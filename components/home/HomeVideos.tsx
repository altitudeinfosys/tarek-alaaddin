import Link from 'next/link'
import VideoCard from '@/components/videos/VideoCard'
import SubscribeButtons from '@/components/videos/SubscribeButtons'
import { CHANNEL_EVENT, CHANNEL_LABEL } from '@/components/videos/ChannelLabel'
import { FEATURED_VIDEO_IDS, loadVideosOptional } from '@/lib/youtube'
import { latestShorts, pickFeatured } from '@/lib/video-select'

// "Start here" and the newest Shorts, read from the same YouTube data as the
// Videos page. If that data isn't available the section still offers both channels.
export default async function HomeVideos() {
  const videos = await loadVideosOptional()
  const featured = videos ? pickFeatured(videos.ai.full, FEATURED_VIDEO_IDS) : []
  const shorts = videos ? latestShorts(videos, 6) : []

  return (
    <section className="sec ink-band on-dark" aria-labelledby="home-videos-title">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">On YouTube · start here</p>
            <h2 className="h2" id="home-videos-title">Watch me work through it.</h2>
          </div>
          <Link className="link" href="/videos">All videos →</Link>
        </div>

        {featured.length > 0 ? (
          <div className="v-grid lead-first">
            {featured.map((video) => (
              <VideoCard
                key={video.id}
                video={video}
                channel={CHANNEL_EVENT.ai}
                channelLabel={CHANNEL_LABEL.ai}
                badge="Start here"
              />
            ))}
          </div>
        ) : (
          <p className="lede">
            The video list isn’t available right now. Everything is on YouTube, and on the{' '}
            <Link className="link" href="/videos">Videos page</Link>.
          </p>
        )}

        {shorts.length > 0 && (
          <>
            <div className="sec-head" style={{ margin: 'clamp(28px,4vw,44px) 0 14px' }}>
              <h3 className="h3">Latest Shorts</h3>
              <Link className="link" href="/videos">Both channels →</Link>
            </div>
            <div className="shorts" tabIndex={0} role="group" aria-label="Latest Shorts, scrollable">
              {shorts.map(({ video, channel }) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  channel={CHANNEL_EVENT[channel]}
                  channelLabel={CHANNEL_LABEL[channel]}
                  heading="h4"
                />
              ))}
            </div>
          </>
        )}

        <div className="yt-cta">
          <p className="lede" style={{ maxWidth: '30em' }}>
            How I use AI agents and coding tools in real work, what they cost, and where they go wrong.
          </p>
          <SubscribeButtons />
        </div>
      </div>
    </section>
  )
}
