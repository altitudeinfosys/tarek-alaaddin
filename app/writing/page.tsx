import type { Metadata } from 'next'
import Link from 'next/link'
import BlogTabs from '@/components/blog/BlogTabs'
import WritingArchive from '@/components/blog/WritingArchive'
import { BreadcrumbSchema } from '@/components/JsonLd'
import { postDate } from '@/components/blog/PostRow'
import { getAllPosts } from '@/lib/mdx'
import { absoluteUrl } from '@/lib/site'

const title = 'Writing Archive | Tarek Alaaddin'
const description =
  'Every post by Tarek Alaaddin, newest first: AI engineering, automation, productivity, and building software that ships.'

export const metadata: Metadata = {
  title,
  description,
  alternates: {
    canonical: absoluteUrl('/writing'),
  },
  openGraph: {
    title,
    description,
    url: absoluteUrl('/writing'),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
}

export default function WritingArchivePage() {
  const posts = getAllPosts()
  const newest = posts[0]
  const oldest = posts[posts.length - 1]

  return (
    <div className="wrap page-top">
      <BreadcrumbSchema
        items={[
          { name: 'Blog', path: '/blog' },
          { name: 'Writing archive', path: '/writing' },
        ]}
      />
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/blog">Blog</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">Writing archive</span>
      </nav>
      <h1 className="h-page">Writing archive</h1>
      <p className="lede">
        Every post, newest first.
        {newest && oldest && ` ${postDate(oldest.date)} to ${postDate(newest.date)}.`}
      </p>
      <BlogTabs current="archive" postCount={posts.length} />
      <WritingArchive
        posts={posts.map(({ slug, title, date, category }) => ({ slug, title, date, category }))}
      />
    </div>
  )
}
