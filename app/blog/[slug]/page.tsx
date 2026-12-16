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
import { categoryLabel } from '@/lib/categories'
import Badge from '@/components/ui/Badge'
import { BlogPostingSchema, BreadcrumbSchema } from '@/components/JsonLd'
import { absoluteUrl } from '@/lib/site'
import { categoryGroup } from '@/lib/categories'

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
    },
    twitter: {
      card: 'summary_large_image',
      title: post.title,
      description: post.description,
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

  const categoryColors = {
    ai: 'info' as const,
    productivity: 'success' as const,
    development: 'default' as const,
  }

  const categoryVariant = categoryColors[post.category as keyof typeof categoryColors] || 'default'

  const relatedPosts = getRelatedPosts(post)
  const group = categoryGroup(post.category)

  return (
    <div className="bg-white dark:bg-gray-900 min-h-screen">
      <BlogPostingSchema
        title={post.title}
        description={post.description}
        slug={params.slug}
        date={post.date}
        updated={post.updated}
        tags={post.tags}
        category={post.category}
      />
      <BreadcrumbSchema
        items={[
          { name: 'Blog', path: '/blog' },
          { name: categoryLabel(group), path: `/blog/category/${group}` },
          { name: post.title, path: `/blog/${params.slug}` },
        ]}
      />
      <article className="max-w-4xl mx-auto py-12 md:py-16 px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="mb-12 pb-10 border-b border-gray-300 dark:border-gray-800">
          <Link
            href="/blog"
            className="inline-flex items-center font-mono text-xs uppercase tracking-[0.08em] text-gray-600 hover:text-primary-600 dark:text-gray-400 dark:hover:text-primary-400 mb-8"
          >
            <svg className="w-3.5 h-3.5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Back to blog
          </Link>

          <div className="flex flex-wrap items-center gap-3 mb-5">
            <time className="font-mono text-[0.72rem] uppercase tracking-[0.08em] text-gray-600 dark:text-gray-400">
              {formattedDate}
            </time>
            <Badge variant={categoryVariant}>
              {categoryLabel(post.category)}
            </Badge>
          </div>

          <h1 className="font-display font-bold tracking-[-0.03em] leading-[1.05] text-4xl md:text-[3.25rem] text-gray-900 dark:text-white text-balance mb-6">
            {post.title}
          </h1>

          <p className="text-xl leading-relaxed text-gray-700 dark:text-gray-300">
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

        {/* Content */}
        <div className="prose prose-lg dark:prose-invert max-w-none prose-headings:font-display prose-headings:tracking-[-0.02em] [&_:is(h2,h3,h4)>a]:font-bold [&_:is(h2,h3,h4)>a]:text-inherit [&_:is(h2,h3,h4)>a]:no-underline hover:[&_:is(h2,h3,h4)>a]:underline">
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
          <div className="max-w-6xl mx-auto py-12 md:py-16 px-4 sm:px-6 lg:px-8">
            <div className="eyebrow eyebrow-accent mb-2.5">Keep reading</div>
            <h2 id="related-posts-heading" className="h-section mb-8">
              Related posts
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {relatedPosts.map((related) => (
                <BlogCard key={related.slug} post={related} />
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
