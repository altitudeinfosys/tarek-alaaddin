import Link from 'next/link'
import { getAllPosts } from '@/lib/mdx'
import Arrow from './Arrow'
import s from './Home.module.css'

const dateLabel = new Intl.DateTimeFormat('en-US', {
  month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
})

export default function BlogPostsSection() {
  const latest = getAllPosts()
    .sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug))
    .slice(0, 3)

  return (
    <section id="writing" className={s.collection} aria-labelledby="writing-title">
      <div className={s.heading}>
        <h2 id="writing-title">Recent writing</h2>
        <Link href="/blog">All writing <Arrow /></Link>
      </div>
      <ul className={s.writing}>
        {latest.map(post => (
          <li key={post.slug}>
            <Link href={`/blog/${post.slug}`}>
              <span>{post.title}</span>
              <time dateTime={post.date}>{dateLabel.format(new Date(post.date))}</time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
