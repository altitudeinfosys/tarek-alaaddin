import VideoCard from './VideoCard'
import { CHANNEL_EVENT, CHANNEL_LABEL } from './ChannelLabel'
import { FEATURED_VIDEO_IDS, loadVideos } from '@/lib/youtube'
import { pickFeatured } from '@/lib/video-select'

// The "Start here" videos. Renders nothing when YouTube data isn't available.
export default async function FeaturedVideos({ heading = 'h3' }: { heading?: 'h3' | 'h4' }) {
  const videos = await loadVideos()
  const featured = videos ? pickFeatured(videos.ai.full, FEATURED_VIDEO_IDS) : []
  if (featured.length === 0) return null

  return (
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
  )
}
