import Link from 'next/link'
import type { BlogPostMeta } from '@/types/blog'
import { categoryGroup, categoryLabel } from '@/lib/categories'

const SHORT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const LONG = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
})

export function postDate(date: string, long = true): string {
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) return date
  return (long ? LONG : SHORT).format(parsed)
}

export function TopicTag({ category }: { category: string }) {
  return <span className={`tag tag-${categoryGroup(category)}`}>{categoryLabel(category)}</span>
}

interface PostRowProps {
  post: Pick<BlogPostMeta, 'slug' | 'title' | 'date'> & { category: string; description?: string }
  /** Show the year. Off where the list is already grouped by month. */
  longDate?: boolean
  showDescription?: boolean
}

// One line per post: date, title, topic. Used wherever posts are listed.
export default function PostRow({ post, longDate = true, showDescription = false }: PostRowProps) {
  return (
    <Link className={longDate ? 'row row-wide' : 'row'} href={`/blog/${post.slug}`}>
      <time className="row-d" dateTime={post.date}>{postDate(post.date, longDate)}</time>
      <span className="row-t">
        {post.title}
        {showDescription && post.description && <span className="row-s">{post.description}</span>}
      </span>
      <span className="row-x"><TopicTag category={post.category} /></span>
    </Link>
  )
}
