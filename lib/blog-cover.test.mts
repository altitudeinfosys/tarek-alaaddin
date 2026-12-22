import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveCoverAlt, resolveLocalBlogCover } from './blog-cover.ts'

test('resolveLocalBlogCover returns verified local webp/jpg files and rejects missing or default paths', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-cover-test-'))
  try {
    const blogDir = path.join(tmpDir, 'images', 'blog')
    fs.mkdirSync(blogDir, { recursive: true })
    fs.writeFileSync(path.join(blogDir, 'sample-post.webp'), Buffer.from('RIFF0000WEBP'))
    fs.writeFileSync(path.join(blogDir, 'second-post.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
    fs.writeFileSync(path.join(blogDir, 'default-blog.webp'), Buffer.from('RIFF0000WEBP'))

    assert.equal(resolveLocalBlogCover('/images/blog/sample-post.webp', tmpDir), '/images/blog/sample-post.webp')
    assert.equal(resolveLocalBlogCover('/images/blog/second-post.jpg', tmpDir), '/images/blog/second-post.jpg')
    assert.equal(resolveLocalBlogCover('/images/blog/default-blog.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('/images/blog/missing-post.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('https://example.test/cover.webp', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover('/images/blog/../tarek.jpg', tmpDir), undefined)
    assert.equal(resolveLocalBlogCover(undefined, tmpDir), undefined)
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
