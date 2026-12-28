import Link from 'next/link'
import { BlogPostMeta } from '@/types/blog'
import { TopicTag, postDate } from './PostRow'

interface BlogCardProps {
  post: BlogPostMeta
  heading?: 'h2' | 'h3'
}

// A post in a list, with its description. Sits inside a `.rows` container.
export default function BlogCard({ post, heading: Heading = 'h2' }: BlogCardProps) {
  return (
    <Link href={`/blog/${post.slug}`} className="row row-wide">
      <time dateTime={post.date} className="row-d">{postDate(post.date)}</time>
      <article>
        <Heading className="row-t">{post.title}</Heading>
        <p className="row-s">{post.description}</p>
      </article>
      <span className="row-x"><TopicTag category={post.category} /></span>
    </Link>
  )
}
