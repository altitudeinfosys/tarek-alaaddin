import assert from 'node:assert/strict'
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import ts from 'typescript'

const ROOT = path.resolve(import.meta.dirname, '..')
const SITE = 'https://www.tarekalaaddin.com'

// app/sitemap.ts uses the "@/" alias and imports types without `import type`,
// which Node's own type stripping cannot load. Compile the app's TypeScript
// the way Next does so the test runs the real generator.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (!specifier.startsWith('@/')) return nextResolve(specifier, context)
    const file = path.join(ROOT, `${specifier.slice(2)}.ts`)
    return { url: pathToFileURL(file).href, shortCircuit: true }
  },
  load(url, context, nextLoad) {
    if (!url.endsWith('.ts') || url.includes('/node_modules/')) return nextLoad(url, context)
    const source = ts.transpileModule(fs.readFileSync(fileURLToPath(url), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    }).outputText
    return { format: 'module', source, shortCircuit: true }
  },
})

interface FixturePost {
  category: string
  tags: string[]
  published?: boolean
}

const POSTS: Record<string, FixturePost> = {
  'post-a': { category: 'ai', tags: ['AI Agents', 'ai-agents', 'claude', 'open source', 'glm-5.3'] },
  'post-b': { category: 'ai-tools', tags: ['ai agents', 'AI-Agents', 'Claude ', 'open source', 'deep work', 'GLM-5.3'] },
  'post-c': { category: 'productivity', tags: ['ai agents', 'deep work', 'deep-work', 'c++', 'ui/ux', 'twice', 'Twice'] },
  'post-d': { category: 'backend', tags: [' ai-agents ', 'c++', 'ui/ux', 'café', ' padded'] },
  'post-e': { category: 'development', tags: ['café', 'padded '] },
  draft: { category: 'ai', tags: ['claude', 'deep-work', 'unpublished'], published: false },
}

// The tag page serves a tag under its exact lowercased name and is indexable
// only with two or more posts:
//   ai-agents  on a and b (d's padded spelling does not match)  -> listed once
//   glm-5.3    on a and b                                       -> listed
//   claude     on a only (b's is padded, the draft is hidden)   -> noindex
//   twice      two spellings on one post                        -> noindex
//   padded     only ever written with padding                   -> 404
//   deep-work  on c only                                        -> noindex
//   ai agents, open source, deep work, c++, ui/ux, café         -> not a servable path
const EXPECTED = [
  '',
  '/blog',
  '/writing',
  '/videos',
  '/products',
  '/resume',
  '/contact',
  '/subscribe',
  '/blog/category/ai',
  '/blog/category/productivity',
  '/blog/category/development',
  '/blog/tag/ai-agents',
  '/blog/tag/glm-5.3',
  '/blog/post-a',
  '/blog/post-b',
  '/blog/post-c',
  '/blog/post-d',
  '/blog/post-e',
].map((pathname) => `${SITE}${pathname}`)

test('sitemap lists each indexable tag archive once and no tag path that 404s', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sitemap-test-'))
  const cwd = process.cwd()
  t.after(() => {
    process.chdir(cwd)
    fs.rmSync(dir, { recursive: true, force: true })
  })

  const blogDir = path.join(dir, 'content/blog')
  fs.mkdirSync(blogDir, { recursive: true })
  Object.entries(POSTS).forEach(([slug, post], index) => {
    const frontmatter = [
      `title: ${slug}`,
      `date: "2026-01-${String(index + 1).padStart(2, '0')}"`,
      `category: ${post.category}`,
      `tags: ${JSON.stringify(post.tags)}`,
      `published: ${post.published !== false}`,
    ].join('\n')
    fs.writeFileSync(path.join(blogDir, `${slug}.mdx`), `---\n${frontmatter}\n---\n\nBody.\n`)
  })

  // lib/mdx.ts resolves content/blog from the working directory when it is
  // first imported, so this file can hold only this one sitemap test.
  process.chdir(dir)
  const { default: sitemap } = await import('../app/sitemap.ts')
  const urls: string[] = sitemap().map((entry: { url: string }) => entry.url)

  assert.deepEqual([...urls].sort(), [...EXPECTED].sort())
  assert.equal(new Set(urls).size, urls.length, 'every location appears once')

  for (const url of urls) {
    assert.equal(new URL(url).href.replace(/\/$/, ''), url, `${url} needs no encoding`)
  }

  // The tag page decides 404 and noindex with getPostsByTag; hold the sitemap to it.
  const { getPostsByTag } = await import('./mdx.ts')
  const tags = urls.filter((url) => url.includes('/blog/tag/')).map((url) => url.split('/blog/tag/')[1])
  assert.deepEqual(tags.sort(), ['ai-agents', 'glm-5.3'])
  for (const tag of tags) {
    assert.ok(getPostsByTag(tag).length >= 2, `${tag} is an indexable archive`)
  }
})
