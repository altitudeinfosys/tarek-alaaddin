import Link from 'next/link'
import { BlogPostMeta } from '@/types/blog'
import { categoryLabel } from '@/lib/categories'

interface BlogCardProps {
  post: BlogPostMeta
  heading?: 'h2' | 'h3'
}

export default function BlogCard({ post, heading: Heading = 'h2' }: BlogCardProps) {
  const formattedDate = new Date(post.date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })

  return (
    <Link href={`/blog/${post.slug}`} className="group block py-6">
      <article className="grid gap-2 md:grid-cols-[1fr_8rem] md:gap-x-8">
        <time dateTime={post.date} className="text-sm tabular-nums text-muted md:col-start-2 md:row-start-1 md:text-right md:pt-1">
          {formattedDate}
        </time>
        <Heading className="font-display text-2xl font-medium leading-tight tracking-tight group-hover:text-accent">
          {post.title}
        </Heading>
        <p className="text-copy leading-relaxed md:col-start-1">{post.description}</p>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted md:col-start-1">
          <span className="text-accent">{categoryLabel(post.category)}</span>
          {post.tags?.slice(0, 3).map(tag => <span key={tag}>#{tag}</span>)}
        </div>
      </article>
    </Link>
  )
}
