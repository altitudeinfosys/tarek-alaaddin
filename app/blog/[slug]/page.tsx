import { notFound } from 'next/navigation'
import { MDXRemote } from 'next-mdx-remote/rsc'
import { getPostBySlug, getAllPostSlugs, getRelatedPosts } from '@/lib/mdx'
import BlogCard from '@/components/blog/BlogCard'
import Callout from '@/components/mdx/Callout'
import CodeBlock from '@/components/mdx/CodeBlock'
import ProductCTA from '@/components/mdx/ProductCTA'
import ImageWithCaption from '@/components/mdx/ImageWithCaption'
import InlineNewsletterCTA from '@/components/InlineNewsletterCTA'
import EndOfPostNewsletterCard from '@/components/EndOfPostNewsletterCard'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import rehypeAutolinkHeadings from 'rehype-autolink-headings'
import Link from 'next/link'
import Image from 'next/image'
import { categoryLabel } from '@/lib/categories'
import { BlogPostingSchema, BreadcrumbSchema } from '@/components/JsonLd'
import { absoluteUrl } from '@/lib/site'
import { categoryGroup } from '@/lib/categories'
import { resolveCoverAlt, resolveLocalBlogCover } from '@/lib/blog-cover'
import RelatedVideos from '@/components/videos/RelatedVideos'
import { TopicTag } from '@/components/blog/PostRow'

const TITLE_SUFFIX = ' | Tarek Alaaddin'

interface BlogPostPageProps {
  params: { slug: string }
}

export async function generateStaticParams() {
  const slugs = getAllPostSlugs()
  return slugs.map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: BlogPostPageProps) {
  const post = getPostBySlug(params.slug)

  if (!post) {
    return {
      title: 'Post Not Found',
    }
  }

  const url = absoluteUrl(`/blog/${params.slug}`)
  const cover = resolveLocalBlogCover(params.slug, post.image)
  const coverAlt = resolveCoverAlt(post.title, post.imageAlt)
  const coverUrl = cover ? absoluteUrl(cover.src) : undefined

  return {
    // Append the name only when the full title still fits in a search result (~70 chars)
    title: post.title.length + TITLE_SUFFIX.length <= 70 ? `${post.title}${TITLE_SUFFIX}` : post.title,
    description: post.description,
    keywords: post.tags,
    alternates: {
      canonical: url,
    },
    openGraph: {
      title: post.title,
      description: post.description,
      url,
      siteName: 'Tarek Alaaddin',
      locale: 'en_US',
      type: 'article',
      publishedTime: post.date,
      ...(post.updated ? { modifiedTime: post.updated } : {}),
      authors: ['Tarek Alaaddin'],
      tags: post.tags,
      ...(cover && coverUrl
        ? { images: [{ url: coverUrl, width: cover.width, height: cover.height, alt: coverAlt }] }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.description,
      ...(coverUrl ? { images: [{ url: coverUrl, alt: coverAlt }] } : {}),
    },
  }
}

// Refresh the related video every 6 hours. Keep in step with CACHE_SECONDS in lib/youtube.ts.
export const revalidate = 21600

// GFM turns illustrative addresses into clickable links. Keep those examples
// as article text without creating public email actions.
function ArticleLink({ href, children, ...props }: React.ComponentPropsWithoutRef<'a'>) {
  if (href && /^mailto:/i.test(href)) return <>{children}</>
  return <a href={href} {...props}>{children}</a>
}

const components = {
  a: ArticleLink,
  Callout,
  CodeBlock,
  ProductCTA,
  ImageWithCaption,
  InlineNewsletterCTA,
}

export default function BlogPostPage({ params }: BlogPostPageProps) {
  const post = getPostBySlug(params.slug)

  if (!post || !post.published) {
    notFound()
  }

  const formattedDate = new Date(post.date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  })

  const relatedPosts = getRelatedPosts(post)
  const group = categoryGroup(post.category)
  const cover = resolveLocalBlogCover(params.slug, post.image)
  const coverAlt = resolveCoverAlt(post.title, post.imageAlt)
  const coverUrl = cover ? absoluteUrl(cover.src) : undefined

  return (
    <div>
      <BlogPostingSchema
        title={post.title}
        description={post.description}
        slug={params.slug}
        date={post.date}
        updated={post.updated}
        tags={post.tags}
        category={post.category}
        image={coverUrl}
      />
      <BreadcrumbSchema
        items={[
          { name: 'Blog', path: '/blog' },
          { name: categoryLabel(group), path: `/blog/category/${group}` },
          { name: post.title, path: `/blog/${params.slug}` },
        ]}
      />
      <article data-editorial-sha256={post.editorialSha256} className="wrap page-top">
        <div className="art">
        {/* Header */}
        <header>
          <nav className="crumbs" aria-label="Breadcrumb">
            <Link href="/blog">Blog</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/blog/category/${group}`}>{categoryLabel(group)}</Link>
          </nav>

          <h1 className="h-page" style={{ fontSize: 'clamp(30px,4.4vw,54px)' }}>
            {post.title}
          </h1>

          <p className="lede" style={{ marginTop: 16 }}>
            {post.description}
          </p>

          <p className="p-meta" style={{ marginTop: 18 }}>
            <TopicTag category={post.category} />
            <time dateTime={post.date}>{formattedDate}</time>
            <span>By Tarek Alaaddin</span>
          </p>

          {post.tags && post.tags.length > 0 && (
            <ul className="chips" style={{ marginTop: 16 }}>
              {post.tags.map((tag) => (
                <li key={tag}>
                  <Link href={`/blog/tag/${tag.toLowerCase()}`} className="chip">
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </header>

        {cover ? (
          <figure className="art-cover">
            <Image
              src={cover.src}
              alt={coverAlt}
              width={cover.width}
              height={cover.height}
              priority
              sizes="(max-width: 768px) 100vw, 760px"
              className="w-full h-auto"
            />
          </figure>
        ) : (
          <hr className="rule-top" style={{ margin: '26px 0', borderBottom: 0 }} />
        )}

        {/* Content */}
        <div className="prose md:prose-lg max-w-none prose-headings:font-display prose-headings:tracking-[-0.02em] [&_:is(h2,h3,h4)>a]:font-medium [&_:is(h2,h3,h4)>a]:text-inherit [&_:is(h2,h3,h4)>a]:no-underline hover:[&_:is(h2,h3,h4)>a]:underline">
          <MDXRemote
            source={post.content}
            components={components}
            options={{
              mdxOptions: {
                remarkPlugins: [remarkGfm],
                rehypePlugins: [
                  rehypeHighlight,
                  rehypeSlug,
                  [rehypeAutolinkHeadings, { behavior: 'wrap' }],
                ],
              },
            }}
          />
        </div>

        {/* End-of-post signup */}
        <EndOfPostNewsletterCard />

        <RelatedVideos subject={{ title: post.title, tags: post.tags, group }} />

        {/* Footer */}
        <footer className="rule-top" style={{ marginTop: 40, paddingTop: 24 }}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link href="/blog" className="link">
              ← Back to all posts
            </Link>
            <Link href="/subscribe" className="btn btn-hot">
              Subscribe to the newsletter
            </Link>
          </div>
        </footer>
        </div>
      </article>

      {relatedPosts.length > 0 && (
        <section
          aria-labelledby="related-posts-heading"
          className="sec tint rule-top"
          style={{ marginTop: 40 }}
        >
          <div className="wrap">
            <p className="eyebrow">Keep reading</p>
            <h2 id="related-posts-heading" className="h2" style={{ margin: '12px 0 24px' }}>
              Related posts
            </h2>
            <div className="rows">
              {relatedPosts.map((related) => (
                <BlogCard heading="h3" key={related.slug} post={related} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
