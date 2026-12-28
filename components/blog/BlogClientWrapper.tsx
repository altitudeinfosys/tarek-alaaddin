'use client'

import { useState, useMemo, type ReactNode } from 'react'
import { BlogPostMeta } from '@/types/blog'
import BlogCard from './BlogCard'
import BlogTabs from './BlogTabs'
import { categoryGroup } from '@/lib/categories'
import CategoryFilter from './CategoryFilter'
import SearchInput from './SearchInput'
import QuickSignup from '@/components/newsletter/QuickSignup'
import { useSearch } from '@/hooks/useSearch'

const PAGE_SIZE = 12

interface BlogClientWrapperProps {
  posts: BlogPostMeta[]
  /** The newest post, rendered on the server so it can show its cover. */
  lead?: ReactNode
  /** Sections that follow the list: featured posts, videos. */
  children?: ReactNode
}

export default function BlogClientWrapper({ posts, lead, children }: BlogClientWrapperProps) {
  const [selectedCategory, setSelectedCategory] = useState('all')
  const [shown, setShown] = useState(PAGE_SIZE)
  const { query, setQuery, matchingSlugs, isLoading, loadIndex } = useSearch()

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: posts.length }
    for (const post of posts) {
      const group = categoryGroup(post.category)
      result[group] = (result[group] ?? 0) + 1
    }
    return result
  }, [posts])

  const filtering = selectedCategory !== 'all' || matchingSlugs !== null

  const filteredPosts = useMemo(() => {
    let result = posts

    if (selectedCategory !== 'all') {
      result = result.filter((post) => categoryGroup(post.category) === selectedCategory)
    }

    if (matchingSlugs !== null) {
      result = result.filter((post) => matchingSlugs.has(post.slug))
    }

    return result
  }, [posts, selectedCategory, matchingSlugs])

  // Unfiltered, the newest post is the lead above the list, so the list starts at the second.
  const listed = !filtering && lead ? filteredPosts.slice(1) : filteredPosts
  const visible = filtering ? listed : listed.slice(0, shown)

  return (
    <div className="wrap page-top">
      <p className="eyebrow">Blog</p>
      <h1 className="h-page">Practical notes on building with AI.</h1>
      <p className="lede">
        AI engineering, automation, and productivity — what works and what only demos well.{' '}
        <a href="/feed.xml" className="link">RSS</a>
      </p>

      <BlogTabs current="latest" postCount={posts.length} />

      <div className="toolbar">
        <CategoryFilter
          currentCategory={selectedCategory}
          onCategoryChange={setSelectedCategory}
          counts={counts}
        />
        <SearchInput
          value={query}
          onChange={setQuery}
          onFocus={loadIndex}
          isLoading={isLoading}
          placeholder={`Search ${posts.length} posts…`}
        />
      </div>

      <p className="small mute" role="status" aria-live="polite">
        {filtering && `${filteredPosts.length} ${filteredPosts.length === 1 ? 'post' : 'posts'} found`}
      </p>

      {!filtering && lead}

      {!filtering && (
        <div className="inline-sub">
          <div>
            <h2 className="h3">Get each new post by email.</h2>
            <p style={{ marginTop: 6 }}>One email per post. This is the email newsletter, not YouTube.</p>
          </div>
          <QuickSignup
            source="blog"
            consent="By subscribing, you agree to receive emails from me. Unsubscribe anytime."
          />
        </div>
      )}

      {visible.length === 0 ? (
        <p className="note" style={{ margin: '24px 0' }}>
          {query
            ? `No posts found for "${query}"${selectedCategory !== 'all' ? ` in ${selectedCategory}` : ''}. Try a different search term.`
            : 'No posts found in this category yet. Check back soon!'}
        </p>
      ) : (
        <div className="rows" style={{ marginTop: filtering ? 12 : 0 }}>
          {visible.map((post) => (
            <BlogCard key={post.slug} post={post} />
          ))}
        </div>
      )}

      {!filtering && listed.length > shown && (
        <p style={{ textAlign: 'center', marginTop: 34 }}>
          <button className="btn" type="button" onClick={() => setShown((count) => count + PAGE_SIZE)}>
            Load more posts
          </button>
        </p>
      )}

      {children}
    </div>
  )
}
