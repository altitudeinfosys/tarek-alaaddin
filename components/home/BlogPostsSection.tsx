import Link from 'next/link'
import { getAllPosts } from '@/lib/mdx'
import LeadPost from '@/components/blog/LeadPost'
import PostRow from '@/components/blog/PostRow'

export default function BlogPostsSection() {
  const [lead, ...rest] = getAllPosts()
    .sort((a, b) => b.date.localeCompare(a.date) || b.slug.localeCompare(a.slug))
    .slice(0, 7)
  if (!lead) return null

  return (
    <section id="writing" className="sec" aria-labelledby="writing-title">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">Recent writing</p>
            <h2 className="h2" id="writing-title">Fresh off the keyboard.</h2>
          </div>
          <Link className="link" href="/blog">All posts →</Link>
        </div>
        <div className="home-write">
          <LeadPost post={lead} />
          <div>
            <div className="rows">
              {rest.map((post) => (
                <PostRow key={post.slug} post={post} longDate={false} />
              ))}
            </div>
            <p style={{ marginTop: 18 }}>
              <Link className="link" href="/writing">Browse the full writing archive →</Link>
            </p>
          </div>
        </div>
      </div>
    </section>
  )
}
