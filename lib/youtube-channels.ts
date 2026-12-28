// Channel facts with no server code, so client components can import them.

export interface YouTubeChannel {
  id: string
  name: string
  url: string
}

export const YOUTUBE_CHANNELS = {
  ai: {
    id: 'UCnLjEpTIrRBcnPbL_7JbtuA',
    name: 'Tarek Alaaddin',
    url: 'https://www.youtube.com/@TarekAlaaddin',
  },
  selfDevelopment: {
    id: 'UCcTn9gGucOoiFnAl0-pepbw',
    name: 'Tarek Alaaddin Unfiltered',
    url: 'https://www.youtube.com/@TarekAlaaddinUnfiltered',
  },
} satisfies Record<string, YouTubeChannel>

/** Opens the channel with YouTube's own "confirm subscription" prompt. */
export function subscribeUrl(channel: YouTubeChannel): string {
  return `${channel.url}?sub_confirmation=1`
}
