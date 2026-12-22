import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveCoverAlt, resolveLocalBlogCover } from './blog-cover.ts'

function makeValidWebp(width: number, height: number, animated = false): Buffer {
  const vp8xPayload = Buffer.alloc(10)
  vp8xPayload[0] = animated ? 0x02 : 0x00
  const w = width - 1
  const h = height - 1
  vp8xPayload[4] = w & 0xff
  vp8xPayload[5] = (w >> 8) & 0xff
  vp8xPayload[6] = (w >> 16) & 0xff
  vp8xPayload[7] = h & 0xff
  vp8xPayload[8] = (h >> 8) & 0xff
  vp8xPayload[9] = (h >> 16) & 0xff
  const vp8x = Buffer.concat([Buffer.from('VP8X'), Buffer.from([10, 0, 0, 0]), vp8xPayload])

  const vp8Payload = Buffer.alloc(1200)
  vp8Payload[0] = 0x10 // keyframe (bit 0 == 0)
  vp8Payload[3] = 0x9d
  vp8Payload[4] = 0x01
  vp8Payload[5] = 0x2a
  vp8Payload.writeUInt16LE(width, 6)
  vp8Payload.writeUInt16LE(height, 8)
  for (let i = 10; i < vp8Payload.length; i += 1) vp8Payload[i] = (i * 31) & 0xff
  const vp8Len = Buffer.alloc(4)
  vp8Len.writeUInt32LE(vp8Payload.length, 0)
  const vp8 = Buffer.concat([Buffer.from('VP8 '), vp8Len, vp8Payload])

  const body = Buffer.concat([Buffer.from('WEBP'), vp8x, vp8])
  const riffLen = Buffer.alloc(4)
  riffLen.writeUInt32LE(body.length, 0)
  return Buffer.concat([Buffer.from('RIFF'), riffLen, body])
}

function makeValidJpeg(width: number, height: number): Buffer {
  const sof0 = Buffer.alloc(13)
  sof0[0] = 0xff
  sof0[1] = 0xc0
  sof0.writeUInt16BE(11, 2)
  sof0[4] = 8
  sof0.writeUInt16BE(height, 5)
  sof0.writeUInt16BE(width, 7)
  sof0[9] = 1
  sof0[10] = 1
  sof0[11] = 0x11
  sof0[12] = 0

  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00])
  const scan = Buffer.alloc(1200)
  for (let i = 0; i < scan.length; i += 1) scan[i] = (i * 19 + 7) & 0xfe
  return Buffer.concat([Buffer.from([0xff, 0xd8]), sof0, sos, scan, Buffer.from([0xff, 0xd9])])
}

test('resolveLocalBlogCover requires slug-specific, valid 16:9 local webp/jpg files', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-cover-test-'))
  try {
    const blogDir = path.join(tmpDir, 'images', 'blog')
    fs.mkdirSync(blogDir, { recursive: true })
    fs.writeFileSync(path.join(blogDir, 'sample-post.webp'), makeValidWebp(1536, 864))
    fs.writeFileSync(path.join(blogDir, 'second-post.jpg'), makeValidJpeg(1280, 720))
    fs.writeFileSync(path.join(blogDir, 'non-16-9.webp'), makeValidWebp(1536, 1024))
    fs.writeFileSync(path.join(blogDir, 'animated-post.webp'), makeValidWebp(1536, 864, true))
    fs.writeFileSync(path.join(blogDir, 'default-blog.webp'), makeValidWebp(1536, 864))

    assert.deepEqual(resolveLocalBlogCover('sample-post', '/images/blog/sample-post.webp', tmpDir), {
      src: '/images/blog/sample-post.webp',
      width: 1536,
      height: 864,
    })
    assert.deepEqual(resolveLocalBlogCover('second-post', '/images/blog/second-post.jpg', tmpDir), {
      src: '/images/blog/second-post.jpg',
      width: 1280,
      height: 720,
    })
    // Rejects another post's asset stem so legacy frontmatter cannot resolve unrelated covers.
    assert.equal(resolveLocalBlogCover('other-post', '/images/blog/sample-post.webp', tmpDir), undefined)
    // Rejects non-16:9, animated, default placeholder, missing, external, and traversal paths.
    assert.equal(resolveLocalBlogCover('non-16-9', '/images/blog/non-16-9.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('animated-post', '/images/blog/animated-post.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('default-blog', '/images/blog/default-blog.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('missing-post', '/images/blog/missing-post.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('sample-post', 'https://example.test/cover.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('sample-post', '/images/blog/../tarek.jpg', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('sample-post', undefined, tmpDir), undefined)
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }
})

test('resolveCoverAlt prefers sanitized frontmatter imageAlt and falls back to title', () => {
  assert.equal(
    resolveCoverAlt('Sample Title', '  Custom\neditorial   alt text  '),
    'Custom editorial alt text'
  )
  assert.equal(
    resolveCoverAlt('Sample Title', '   '),
    'Editorial cover illustration for Sample Title'
  )
  assert.equal(
    resolveCoverAlt('Sample Title'),
    'Editorial cover illustration for Sample Title'
  )
  assert.equal(
    resolveCoverAlt(''),
    'Editorial blog cover illustration'
  )
})
