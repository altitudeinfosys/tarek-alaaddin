import { YOUTUBE_CHANNELS, subscribeUrl } from '@/lib/youtube-channels'

// Both channels, each with its own button. These always open youtube.com.
export default function SubscribeButtons() {
  return (
    <div className="btn-row">
      <a className="btn btn-hot ext" href={subscribeUrl(YOUTUBE_CHANNELS.ai)} target="_blank" rel="noopener noreferrer">
        <span className="play-ico" aria-hidden="true" />
        Subscribe · AI channel
      </a>
      <a className="btn ext" href={subscribeUrl(YOUTUBE_CHANNELS.selfDevelopment)} target="_blank" rel="noopener noreferrer">
        Subscribe · Unfiltered
      </a>
    </div>
  )
}
