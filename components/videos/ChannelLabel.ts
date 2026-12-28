import type { ChannelKey } from '@/lib/video-select'

export const CHANNEL_LABEL: Record<ChannelKey, string> = {
  ai: 'AI channel',
  selfDevelopment: 'Unfiltered',
}

/** Analytics names the video cards have always sent. */
export const CHANNEL_EVENT: Record<ChannelKey, string> = {
  ai: 'ai',
  selfDevelopment: 'self-development',
}
