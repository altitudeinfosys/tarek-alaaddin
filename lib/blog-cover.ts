import fs from 'fs'
import path from 'path'

const BLOG_COVER_PATTERN = /^\/images\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(webp|jpe?g|png)$/
const DEFAULT_COVER_STEM = 'default-blog'

/**
 * Resolve a post's frontmatter `image` path only when it points to a real,
 * unique local cover file under `public/images/blog/`. Older posts and
 * fallback posts that reference `/images/blog/default-blog.webp` or a
 * non-existent file return `undefined` so existing rendering and dynamic OG
 * cards remain untouched.
 */
export function resolveLocalBlogCover(
  image?: string,
  publicDir = path.join(process.cwd(), 'public')
): string | undefined {
  if (typeof image !== 'string') return undefined
  const trimmed = image.trim()
  const match = BLOG_COVER_PATTERN.exec(trimmed)
  if (!match) return undefined
  if (match[1] === DEFAULT_COVER_STEM) return undefined

  const blogImagesDir = path.resolve(publicDir, 'images', 'blog')
  const candidatePath = path.resolve(publicDir, trimmed.slice(1))
  if (!candidatePath.startsWith(`${blogImagesDir}${path.sep}`)) {
    return undefined
  }

  try {
    const stats = fs.statSync(candidatePath)
    if (!stats.isFile()) return undefined
  } catch {
    return undefined
  }

  return trimmed
}

/**
 * Return accessible alt text for a blog cover image, preferring explicit
 * frontmatter `imageAlt` and falling back to a concise factual description
 * derived from the post title.
 */
export function resolveCoverAlt(title: string, imageAlt?: string): string {
  const clean = (value?: string) =>
    (value ?? '')
      .replace(/[\x00-\x1f\x7f]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  const explicit = clean(imageAlt)
  if (explicit) return explicit

  const cleanTitle = clean(title)
  return cleanTitle
    ? `Editorial cover illustration for ${cleanTitle}`
    : 'Editorial blog cover illustration'
}
