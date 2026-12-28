'use client'

import { useEffect, useState } from 'react'
import { track } from '@vercel/analytics'
import type { Video } from '@/lib/youtube'

// Starting one video stops any other, so two never play over each other.
const PLAY_EVENT = 'videos:play'

interface VideoCardProps {
  video: Video
  /** Analytics label for the channel. */
  channel: string
  /** Shown under the title, e.g. "AI channel". */
  channelLabel?: string
  heading?: 'h3' | 'h4'
  /** Marks a card in a "Start here" row. */
  badge?: string
}

// A thumbnail that becomes the player when pressed. Nothing from YouTube's
// player loads, and nothing plays, until the visitor asks for it.
export default function VideoCard({
  video,
  channel,
  channelLabel,
  heading: Heading = 'h3',
  badge,
}: VideoCardProps) {
  const [playing, setPlaying] = useState(false)

  useEffect(() => {
    const stopIfOther = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== video.id) setPlaying(false)
    }
    window.addEventListener(PLAY_EVENT, stopIfOther)
    return () => window.removeEventListener(PLAY_EVENT, stopIfOther)
  }, [video.id])

  const play = () => {
    window.dispatchEvent(new CustomEvent(PLAY_EVENT, { detail: video.id }))
    setPlaying(true)
    track('video_play', { channel })
  }

  const kind = badge ?? (video.isShort ? 'Short' : video.durationLabel)

  const thumbnail = (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={video.thumbnail} alt="" loading="lazy" />
      <span className="v-play" aria-hidden="true"><span className="play-ico" /></span>
      {kind && <span className="v-kind">{kind}</span>}
    </>
  )

  return (
    <article className={video.isShort ? 'v-card short' : 'v-card'}>
      {playing ? (
        <div className="v-thumb">
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0`}
            title={video.title}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          />
        </div>
      ) : video.embeddable ? (
        <button type="button" onClick={play} aria-label={`Play ${video.title}`} className="v-thumb">
          {thumbnail}
        </button>
      ) : (
        // The owner turned off embedding for this one, so it can only play on YouTube.
        <a
          href={video.url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Watch ${video.title} on YouTube`}
          className="v-thumb"
        >
          {thumbnail}
        </a>
      )}

      <Heading className="v-title">{video.title}</Heading>
      <p className="v-meta">
        {channelLabel && <>{channelLabel} · </>}
        <time dateTime={video.publishedAt}>{video.dateLabel}</time>
        {' · '}
        <a href={video.url} target="_blank" rel="noopener noreferrer">
          YouTube<span aria-hidden="true"> ↗</span>
          <span className="sr-only">: watch {video.title} (opens in a new tab)</span>
        </a>
      </p>
    </article>
  )
}
