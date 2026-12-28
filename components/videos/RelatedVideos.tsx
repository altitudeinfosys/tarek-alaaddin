import { CHANNEL_LABEL } from './ChannelLabel'
import { FEATURED_VIDEO_IDS, YOUTUBE_CHANNELS, loadVideosOptional, subscribeUrl } from '@/lib/youtube'
import { relatedVideos, type RelatedSubject } from '@/lib/video-select'

interface RelatedVideosProps {
  subject: RelatedSubject
  limit?: number
  /** Label over each title. */
  kicker?: string
}

// Links from a page to videos on the same subject. The videos come from the
// channel data YouTube returns, never from a hand-kept list, and the whole
// block is left out when that data isn't available.
export default async function RelatedVideos({ subject, limit = 1, kicker = 'Related video' }: RelatedVideosProps) {
  const videos = await loadVideosOptional()
  if (!videos) return null
  const related = relatedVideos(subject, videos, FEATURED_VIDEO_IDS, limit)
  if (related.length === 0) return null

  return (
    <aside className="not-prose" aria-label="Related on YouTube" style={{ marginTop: 34 }}>
      <div className="related">
        {related.map(({ video, channel }) => (
          <a key={video.id} className="rel" href={video.url} target="_blank" rel="noopener noreferrer">
            <span className="v-thumb">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={video.thumbnail} alt="" loading="lazy" />
              <span className="v-play" aria-hidden="true"><span className="play-ico" /></span>
            </span>
            <span>
              <span className="mono" style={{ color: 'var(--hot-d)' }}>{kicker} · {CHANNEL_LABEL[channel]}</span>
              <b>{video.title}</b>
              <span className="small mute">Opens YouTube<span aria-hidden="true"> ↗</span></span>
            </span>
          </a>
        ))}
        {related.length % 2 === 1 && (
          <div className="rel">
            <span>
              <span className="mono mute">Prefer video?</span>
              <b>New videos land on YouTube first.</b>
              <a
                className="link ext"
                href={subscribeUrl(YOUTUBE_CHANNELS.ai)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Subscribe on YouTube
              </a>
            </span>
          </div>
        )}
      </div>
    </aside>
  )
}
