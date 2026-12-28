import Image from 'next/image'
import Link from 'next/link'
import type { BlogPostMeta } from '@/types/blog'
import { resolveCoverAlt, resolveLocalBlogCover } from '@/lib/blog-cover'
import { TopicTag, postDate } from './PostRow'

// The newest post, shown large. The cover appears only when the post has a real
// one on disk; older posts lead with the headline alone.
export default function LeadPost({ post, heading: Heading = 'h3' }: { post: BlogPostMeta; heading?: 'h2' | 'h3' }) {
  const cover = resolveLocalBlogCover(post.slug, post.image)

  return (
    <Link className="lead-post" href={`/blog/${post.slug}`}>
      {cover && (
        <div className="cover">
          <Image
            src={cover.src}
            alt={resolveCoverAlt(post.title, post.imageAlt)}
            width={cover.width}
            height={cover.height}
            sizes="(max-width: 900px) 100vw, 600px"
          />
        </div>
      )}
      <div>
        <p className="mono" style={{ color: 'var(--hot-d)' }}>Latest post</p>
        <Heading className="h2" style={{ fontSize: 'clamp(26px,3vw,38px)', margin: '10px 0' }}>{post.title}</Heading>
        <p className="mute">{post.description}</p>
        <p className="p-meta" style={{ marginTop: 12 }}>
          <TopicTag category={post.category} />
          <time dateTime={post.date}>{postDate(post.date)}</time>
        </p>
      </div>
    </Link>
  )
}
