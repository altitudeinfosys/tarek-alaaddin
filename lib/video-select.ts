import type { ChannelVideos, Video } from './youtube'

// Choosing which videos a page shows. Everything here works on the list the
// YouTube API returned, so a page can only ever link to a video that exists.

export type ChannelKey = 'ai' | 'selfDevelopment'

export type AllVideos = Record<ChannelKey, ChannelVideos>

export interface ChannelVideo {
  video: Video
  channel: ChannelKey
}

/** Featured videos in the configured order. An ID the API didn't return is skipped. */
export function pickFeatured(videos: Video[], ids: readonly string[]): Video[] {
  return ids.flatMap((id) => videos.find((video) => video.id === id) ?? [])
}

/** The newest Shorts across both channels. */
export function latestShorts(all: AllVideos, limit: number): ChannelVideo[] {
  const tagged = (['ai', 'selfDevelopment'] as const).flatMap((channel) =>
    all[channel].shorts.map((video) => ({ video, channel }))
  )
  return tagged
    .sort((a, b) => b.video.publishedAt.localeCompare(a.video.publishedAt))
    .slice(0, limit)
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'you', 'are', 'was', 'not', 'but',
  'how', 'why', 'what', 'when', 'who', 'can', 'its', 'has', 'have', 'here', 'one', 'now', 'new',
  'all', 'out', 'use', 'using', 'used', 'into', 'than', 'then', 'them', 'they', 'did', 'does',
  'get', 'got', 'just', 'about', 'more', 'most', 'over', 'will', 'own', 'still', 'every', 'only',
  'ai', 'first', 'best', 'vs',
])

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9+#.]+/)
      .map((word) => word.replace(/^\.+|\.+$/g, ''))
      .filter((word) => word.length >= 3 && !STOP_WORDS.has(word))
  )
}

export interface RelatedSubject {
  title: string
  tags?: string[]
  /** Posts about habits and focus lean on the self-development channel. */
  group?: 'ai' | 'productivity' | 'development'
}

/**
 * Full-length videos that share words with a post's title and tags, best match
 * first. When nothing matches, the featured videos stand in, so the block
 * always points at something the channel owner chose.
 */
export function relatedVideos(
  subject: RelatedSubject,
  all: AllVideos,
  featuredIds: readonly string[],
  limit = 1
): ChannelVideo[] {
  const wanted = words([subject.title, ...(subject.tags ?? [])].join(' '))
  const preferred: ChannelKey = subject.group === 'productivity' ? 'selfDevelopment' : 'ai'

  const scored = (['ai', 'selfDevelopment'] as const)
    .flatMap((channel) => all[channel].full.map((video) => ({ video, channel })))
    .map((entry) => {
      let score = 0
      words(entry.video.title).forEach((word) => {
        if (wanted.has(word)) score += 1
      })
      return { ...entry, score }
    })
    .filter((entry) => entry.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        Number(b.channel === preferred) - Number(a.channel === preferred) ||
        b.video.publishedAt.localeCompare(a.video.publishedAt)
    )
    .map(({ video, channel }) => ({ video, channel }))

  const fallback = pickFeatured(all.ai.full, featuredIds).map((video) => ({
    video,
    channel: 'ai' as const,
  }))

  const seen = new Set<string>()
  return [...scored, ...fallback]
    .filter(({ video }) => !seen.has(video.id) && seen.add(video.id))
    .slice(0, limit)
}
