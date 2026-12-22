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
    <div className="bg-paper min-h-screen">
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
      <article data-editorial-sha256={post.editorialSha256} className="site-width max-w-[46rem] py-12 md:py-16">
        {/* Header */}
        <header className="mb-8 pb-8 border-b border-gray-300 dark:border-gray-800">
          <Link
            href="/blog"
            className="inline-flex items-center text-sm text-gray-600 hover:text-primary-600 dark:text-gray-400 dark:hover:text-primary-400 mb-8"
          >
            <svg className="w-3.5 h-3.5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to blog
          </Link>

          <div className="flex flex-wrap items-center gap-3 mb-5">
            <time className="text-sm text-gray-600 dark:text-gray-400">
              {formattedDate}
            </time>
            <Link href={`/blog/category/${group}`} className="text-link text-sm">
              {categoryLabel(post.category)}
            </Link>
          </div>

          <h1 className="page-title mb-4">
            {post.title}
          </h1>

          <p className="text-lg leading-relaxed text-gray-700 dark:text-gray-300">
            {post.description}
          </p>

          {post.tags && post.tags.length > 0 && (
            <ul className="flex flex-wrap gap-1.5 mt-6">
              {post.tags.map((tag) => (
                <li key={tag}>
                  <Link href={`/blog/tag/${tag.toLowerCase()}`} className="chip hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
                    #{tag}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </header>

        {cover && (
          <figure className="mb-10">
            <div className="overflow-hidden rounded-lg border border-rule bg-paper">
              <Image
                src={cover.src}
                alt={coverAlt}
                width={cover.width}
                height={cover.height}
                priority
                sizes="(max-width: 768px) 100vw, 736px"
                className="w-full h-auto"
              />
            </div>
          </figure>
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

        {/* Footer */}
        <footer className="mt-12 pt-8 border-t border-gray-300 dark:border-gray-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Link
              href="/blog"
              className="text-sm font-semibold text-primary-600 dark:text-primary-400 hover:underline"
            >
              ← Back to all posts
            </Link>
            <Link
              href="/subscribe"
              className="btn-flat btn-flat-primary"
            >
              Subscribe to the newsletter
            </Link>
          </div>
        </footer>
      </article>

      {relatedPosts.length > 0 && (
        <section
          aria-labelledby="related-posts-heading"
          className="border-t border-gray-300 dark:border-gray-800"
        >
          <div className="site-width py-12 md:py-16">
            <div className="eyebrow eyebrow-accent mb-2.5">Keep reading</div>
            <h2 id="related-posts-heading" className="h-section mb-8">
              Related posts
            </h2>
            <div className="divide-y divide-rule border-y border-rule">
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
