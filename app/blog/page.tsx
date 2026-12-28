import Link from 'next/link'
import { getAllPosts } from '@/lib/mdx'
import BlogClientWrapper from '@/components/blog/BlogClientWrapper'
import LeadPost from '@/components/blog/LeadPost'
import PostRow from '@/components/blog/PostRow'
import FeaturedVideos from '@/components/videos/FeaturedVideos'
import { absoluteUrl } from '@/lib/site'

export const metadata = {
  title: 'Blog | Tarek Alaaddin',
  description: 'Insights on productivity, AI tools, software engineering, and building SaaS products',
  alternates: {
    canonical: absoluteUrl('/blog'),
  },
  openGraph: {
    title: 'Blog | Tarek Alaaddin',
    description: 'Insights on productivity, AI tools, software engineering, and building SaaS products',
    url: absoluteUrl('/blog'),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
}

// Refresh the video row every 6 hours. Keep in step with CACHE_SECONDS in lib/youtube.ts.
export const revalidate = 21600

export default function BlogPage() {
  const allPosts = getAllPosts()
  const featured = allPosts.filter((post) => post.featured).slice(0, 8)

  return (
    <BlogClientWrapper
      posts={allPosts}
      lead={allPosts[0] && <LeadPost post={allPosts[0]} heading="h2" />}
    >
      {featured.length > 0 && (
        <section style={{ marginTop: 'clamp(40px,5vw,70px)' }} aria-labelledby="picks">
          <div className="sec-head">
            <div>
              <p className="eyebrow">Start here</p>
              <h2 className="h2" id="picks">Featured posts</h2>
            </div>
            <Link className="link" href="/writing">Full archive →</Link>
          </div>
          <div className="rows">
            {featured.map((post) => <PostRow key={post.slug} post={post} />)}
          </div>
        </section>
      )}
      <section style={{ margin: 'clamp(40px,5vw,70px) 0' }} aria-labelledby="blog-videos">
        <div className="sec-head">
          <div>
            <p className="eyebrow">Prefer to watch?</p>
            <h2 className="h2" id="blog-videos">The same topics, on video.</h2>
          </div>
          <Link className="link" href="/videos">All videos →</Link>
        </div>
        <FeaturedVideos />
      </section>
    </BlogClientWrapper>
  )
}
