import fs from 'fs'
import path from 'path'

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const BLOG_COVER_PATTERN = /^\/images\/blog\/([a-z0-9]+(?:-[a-z0-9]+)*)\.(webp|jpe?g)$/
const DEFAULT_COVER_STEM = 'default-blog'
const MIN_COVER_PIXELS = 655_360
const MAX_COVER_PIXELS = 8_294_400
const MAX_COVER_EDGE = 3840

export interface ResolvedBlogCover {
  src: string
  width: number
  height: number
}

function isValid16By9(width: number, height: number): boolean {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    return false
  }
  if (width > MAX_COVER_EDGE || height > MAX_COVER_EDGE) return false
  if (width % 16 !== 0 || height % 16 !== 0) return false
  if (width * 9 !== height * 16) return false
  const pixels = width * height
  return pixels >= MIN_COVER_PIXELS && pixels <= MAX_COVER_PIXELS
}

function parseWebpDimensions(buf: Buffer): { width: number; height: number } | undefined {
  if (buf.length < 30) return undefined
  if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') return undefined
  if (buf.subarray(8, 12).toString('ascii') !== 'WEBP') return undefined
  const riffSize = buf.readUInt32LE(4)
  if (riffSize + 8 !== buf.length) return undefined

  let pos = 12
  let vp8xDims: { width: number; height: number } | undefined
  let imageDims: { width: number; height: number } | undefined
  let seenChunks = 0

  while (pos < buf.length) {
    if (pos + 8 > buf.length) return undefined
    const fourcc = buf.subarray(pos, pos + 4).toString('ascii')
    const chunkSize = buf.readUInt32LE(pos + 4)
    const start = pos + 8
    const end = start + chunkSize
    const paddedEnd = end + (chunkSize & 1)
    if (paddedEnd > buf.length) return undefined

    if (fourcc === 'ANIM' || fourcc === 'ANMF') return undefined
    if (fourcc === 'VP8X') {
      if (seenChunks !== 0 || chunkSize !== 10) return undefined
      if ((buf[start] & 0x02) !== 0) return undefined
      const width = 1 + (buf[start + 4] | (buf[start + 5] << 8) | (buf[start + 6] << 16))
      const height = 1 + (buf[start + 7] | (buf[start + 8] << 8) | (buf[start + 9] << 16))
      vp8xDims = { width, height }
    } else if (fourcc === 'VP8 ') {
      if (imageDims || chunkSize < 10) return undefined
      const frameTag = buf[start] | (buf[start + 1] << 8) | (buf[start + 2] << 16)
      if ((frameTag & 1) !== 0) return undefined
      if (buf[start + 3] !== 0x9d || buf[start + 4] !== 0x01 || buf[start + 5] !== 0x2a) {
        return undefined
      }
      imageDims = {
        width: buf.readUInt16LE(start + 6) & 0x3fff,
        height: buf.readUInt16LE(start + 8) & 0x3fff,
      }
    } else if (fourcc === 'VP8L') {
      if (imageDims || chunkSize < 5 || buf[start] !== 0x2f) return undefined
      const bits = buf.readUInt32LE(start + 1)
      imageDims = {
        width: (bits & 0x3fff) + 1,
        height: ((bits >> 14) & 0x3fff) + 1,
      }
    }

    pos = paddedEnd
    seenChunks += 1
  }

  if (pos !== buf.length || !imageDims) return undefined
  if (vp8xDims && (vp8xDims.width !== imageDims.width || vp8xDims.height !== imageDims.height)) {
    return undefined
  }
  return imageDims
}

function parseJpegDimensions(buf: Buffer): { width: number; height: number } | undefined {
  if (buf.length < 32) return undefined
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return undefined
  if (buf[buf.length - 2] !== 0xff || buf[buf.length - 1] !== 0xd9) return undefined

  const sofMarkers = new Set([
    0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7,
    0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
  ])
  let pos = 2
  const end = buf.length - 2
  let dims: { width: number; height: number } | undefined

  while (pos < end) {
    if (buf[pos] !== 0xff) return undefined
    while (pos < end && buf[pos] === 0xff) pos += 1
    if (pos >= end) break
    const marker = buf[pos]
    pos += 1
    if (marker === 0xd9) break
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (pos + 2 > end) return undefined
    const segLen = buf.readUInt16BE(pos)
    if (segLen < 2 || pos + segLen > end) return undefined
    if (sofMarkers.has(marker)) {
      if (segLen < 8) return undefined
      dims = {
        height: buf.readUInt16BE(pos + 3),
        width: buf.readUInt16BE(pos + 5),
      }
      pos += segLen
    } else if (marker === 0xda) {
      return dims && pos + segLen < end ? dims : undefined
    } else {
      pos += segLen
    }
  }

  return undefined
}

/**
 * Resolve a post's frontmatter `image` path only when it points to a real,
 * slug-specific 16:9 local WebP/JPEG cover file under `public/images/blog/`.
 * Older posts and fallback posts (whose frontmatter carries the legacy
 * `/images/blog/default-blog.webp` placeholder or an absent file) return
 * `undefined` so they render with no hero image and keep the dynamic OG card.
 */
export function resolveLocalBlogCover(
  slug: string,
  image?: string,
  publicDir = path.join(process.cwd(), 'public')
): ResolvedBlogCover | undefined {
  if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug)) return undefined
  if (typeof image !== 'string') return undefined
  const trimmed = image.trim()
  const match = BLOG_COVER_PATTERN.exec(trimmed)
  if (!match) return undefined
  const [, stem, ext] = match
  if (stem === DEFAULT_COVER_STEM || stem !== slug) return undefined

  const blogImagesDir = path.resolve(publicDir, 'images', 'blog')
  const candidatePath = path.resolve(publicDir, trimmed.slice(1))
  if (!candidatePath.startsWith(`${blogImagesDir}${path.sep}`)) {
    return undefined
  }

  try {
    const lstat = fs.lstatSync(candidatePath)
    if (!lstat.isFile() || lstat.isSymbolicLink()) return undefined
    const buf = fs.readFileSync(candidatePath)
    const dims = ext === 'webp' ? parseWebpDimensions(buf) : parseJpegDimensions(buf)
    if (!dims || !isValid16By9(dims.width, dims.height)) return undefined
    return { src: trimmed, width: dims.width, height: dims.height }
  } catch {
    return undefined
  }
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
