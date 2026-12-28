// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { latestShorts, pickFeatured, relatedVideos, type AllVideos } from './video-select.ts'
import { YOUTUBE_CHANNELS, subscribeUrl } from './youtube-channels.ts'

function video(id: string, title: string, publishedAt: string, isShort = false) {
  return {
    id,
    title,
    description: '',
    publishedAt,
    duration: 'PT5M',
    dateLabel: '',
    durationLabel: '5:00',
    thumbnail: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`,
    embeddable: true,
    isShort,
    url: `https://www.youtube.com/watch?v=${id}`,
  }
}

const ALL: AllVideos = {
  ai: {
    full: [
      video('a1', 'Claude Code: How to Use Less Tokens', '2026-12-01T00:00:00Z'),
      video('a2', 'I Lived With 3 AI Agents', '2026-11-01T00:00:00Z'),
      video('a3', 'Local Models on a Laptop', '2026-10-01T00:00:00Z'),
    ],
    shorts: [
      video('s1', 'Claude Code /branch', '2026-12-28T10:00:00Z', true),
      video('s2', 'Codex /export', '2026-12-26T10:00:00Z', true),
    ],
  },
  selfDevelopment: {
    full: [video('u1', 'Discipline Beats Motivation', '2026-09-01T00:00:00Z')],
    shorts: [video('s3', 'Overcoming Overthinking', '2026-12-27T10:00:00Z', true)],
  },
}

test('featured videos keep the configured order and skip missing IDs', () => {
  assert.deepEqual(
    pickFeatured(ALL.ai.full, ['a3', 'gone', 'a1']).map((v) => v.id),
    ['a3', 'a1']
  )
  assert.deepEqual(pickFeatured([], ['a1']), [])
})

test('latest Shorts are newest first across both channels', () => {
  const shorts = latestShorts(ALL, 2)
  assert.deepEqual(shorts.map((s) => s.video.id), ['s1', 's3'])
  assert.deepEqual(shorts.map((s) => s.channel), ['ai', 'selfDevelopment'])
  assert.equal(latestShorts(ALL, 10).length, 3)
})

test('related videos match on shared words and only return videos from the data', () => {
  const related = relatedVideos(
    { title: 'Cutting token spend in Claude Code', tags: ['tokens'], group: 'ai' },
    ALL,
    ['a2']
  )
  assert.equal(related.length, 1)
  assert.equal(related[0].video.id, 'a1')

  const known = new Set([...ALL.ai.full, ...ALL.selfDevelopment.full].map((v) => v.id))
  for (const { video: v } of relatedVideos({ title: 'agents and models', tags: [] }, ALL, ['a2'], 5)) {
    assert.ok(known.has(v.id))
  }
})

test('with no match, the featured videos stand in; with no data, nothing is returned', () => {
  const fallback = relatedVideos({ title: 'Gardening tips', tags: [] }, ALL, ['a2', 'missing'], 2)
  assert.deepEqual(fallback.map((entry) => entry.video.id), ['a2'])

  const empty: AllVideos = { ai: { full: [], shorts: [] }, selfDevelopment: { full: [], shorts: [] } }
  assert.deepEqual(relatedVideos({ title: 'Claude Code', tags: [] }, empty, ['a2']), [])
})

test('a productivity post prefers the self-development channel on a tie', () => {
  const all: AllVideos = {
    ai: { full: [video('x1', 'Deep focus workflow', '2026-12-02T00:00:00Z')], shorts: [] },
    selfDevelopment: { full: [video('x2', 'Deep focus habits', '2026-01-02T00:00:00Z')], shorts: [] },
  }
  const [first] = relatedVideos({ title: 'Deep focus', tags: [], group: 'productivity' }, all, [])
  assert.equal(first.video.id, 'x2')
})

test('subscribe links point at the two real channels on youtube.com', () => {
  assert.equal(subscribeUrl(YOUTUBE_CHANNELS.ai), 'https://www.youtube.com/@TarekAlaaddin?sub_confirmation=1')
  assert.equal(
    subscribeUrl(YOUTUBE_CHANNELS.selfDevelopment),
    'https://www.youtube.com/@TarekAlaaddinUnfiltered?sub_confirmation=1'
  )
  assert.notEqual(YOUTUBE_CHANNELS.ai.id, YOUTUBE_CHANNELS.selfDevelopment.id)
})
