// Run with: npm test
//
// Video blocks on home, the blog, posts and products are extras. These tests
// pin down that a YouTube failure of any kind leaves those pages standing,
// while the Videos page keeps its stricter behaviour. YouTube is never called:
// global fetch is replaced for the whole file.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

// lib/youtube.ts imports React's server-only `cache` and a sibling module
// without an extension; neither loads in plain Node.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'react') {
      return { url: 'data:text/javascript,export const cache = (fn) => fn', shortCircuit: true }
    }
    if (specifier.startsWith('./') && !/\.\w+$/.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context)
    }
    return nextResolve(specifier, context)
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.ts') || url.includes('/node_modules/')) return nextLoad(url, context)
    const source = ts.transpileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

type Mode = 'ok' | 'quota' | 'outage' | 'empty'
let mode: Mode = 'ok'
let calls = 0

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

globalThis.fetch = (async (input: unknown) => {
  calls += 1
  const url = new URL(String(input))
  assert.equal(url.hostname, 'www.googleapis.com', 'only the YouTube API may be requested')
  if (mode === 'outage') throw new TypeError('fetch failed')
  if (mode === 'quota') return json({ error: { code: 403 } }, 403)
  if (url.pathname.endsWith('/playlistItems')) {
    if (mode === 'empty') return json({ items: [] })
    const shorts = url.searchParams.get('playlistId')!.startsWith('UUSH')
    return json({ items: [{ contentDetails: { videoId: shorts ? 'short1' : 'full1' } }, { contentDetails: { videoId: 'short1' } }] })
  }
  return json({
    items: url.searchParams.get('id')!.split(',').map((id) => ({
      id,
      snippet: {
        title: `Video ${id}`,
        description: '',
        publishedAt: '2026-12-01T00:00:00Z',
        liveBroadcastContent: 'none',
        thumbnails: { high: { url: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` } },
      },
      contentDetails: { duration: id.startsWith('short') ? 'PT30S' : 'PT9M' },
      status: { privacyStatus: 'public', embeddable: true },
    })),
  })
}) as typeof fetch

const warnings: string[] = []
console.warn = (...args: unknown[]) => void warnings.push(args.join(' '))

const { loadVideos, loadVideosOptional } = await import('./youtube.ts')

const KEY = 'unit-test-key'

// Order matters: the "nothing seen yet" cases run before any success.

test('optional videos: no API key gives null and makes no request', async () => {
  delete process.env.YOUTUBE_API_KEY
  calls = 0
  assert.equal(await loadVideosOptional(), null)
  assert.equal(calls, 0)
})

test('optional videos: outage, spent quota and an empty reply all give null on a cold start', async () => {
  process.env.YOUTUBE_API_KEY = KEY
  for (const failure of ['outage', 'quota', 'empty'] as const) {
    mode = failure
    assert.equal(await loadVideosOptional(), null, failure)
  }
})

test('the Videos page loader still fails loudly at runtime and softly during a build', async () => {
  process.env.YOUTUBE_API_KEY = KEY
  mode = 'quota'
  delete process.env.NEXT_PHASE
  await assert.rejects(loadVideos(), /YouTube playlistItems request failed: 403/)
  process.env.NEXT_PHASE = 'phase-production-build'
  try {
    assert.equal(await loadVideos(), null)
  } finally {
    delete process.env.NEXT_PHASE
  }
})

test('optional videos: a good reply returns both channels', async () => {
  process.env.YOUTUBE_API_KEY = KEY
  mode = 'ok'
  const videos = await loadVideosOptional()
  assert.ok(videos)
  for (const channel of [videos.ai, videos.selfDevelopment]) {
    assert.deepEqual(channel.full.map((v) => v.id), ['full1'])
    assert.deepEqual(channel.shorts.map((v) => v.id), ['short1'])
  }
  assert.deepEqual(await loadVideos(), videos)
})

test('optional videos: a later failure falls back to the last good list instead of throwing', async () => {
  process.env.YOUTUBE_API_KEY = KEY
  mode = 'ok'
  const good = await loadVideosOptional()
  for (const failure of ['outage', 'quota', 'empty'] as const) {
    mode = failure
    assert.deepEqual(await loadVideosOptional(), good, failure)
  }
  delete process.env.YOUTUBE_API_KEY
  assert.deepEqual(await loadVideosOptional(), good, 'missing key')
})

test('failures are logged once per reason and never include the API key', () => {
  assert.ok(warnings.length > 0)
  assert.equal(new Set(warnings).size, warnings.length)
  assert.ok(warnings.every((line) => !line.includes(KEY)))
})
