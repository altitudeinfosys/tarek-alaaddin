'use client'

import { useMemo, useState } from 'react'
import { categoryGroup } from '@/lib/categories'
import CategoryFilter from './CategoryFilter'
import PostRow from './PostRow'
import SearchInput from './SearchInput'

export interface ArchivePost {
  slug: string
  title: string
  date: string
  category: string
}

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

function monthOf(date: string): { key: string; label: string } {
  const parsed = new Date(date)
  if (Number.isNaN(parsed.getTime())) return { key: 'undated', label: 'Undated' }
  return { key: parsed.toISOString().slice(0, 7), label: MONTH.format(parsed) }
}

// Every post, newest first, grouped by month. Filters by topic and by title.
export default function WritingArchive({ posts }: { posts: ArchivePost[] }) {
  const [topic, setTopic] = useState('all')
  const [query, setQuery] = useState('')

  const counts = useMemo(() => {
    const result: Record<string, number> = { all: posts.length }
    for (const post of posts) {
      const group = categoryGroup(post.category)
      result[group] = (result[group] ?? 0) + 1
    }
    return result
  }, [posts])

  const months = useMemo(() => {
    const needle = query.trim().toLowerCase()
    const groups: { key: string; label: string; posts: ArchivePost[] }[] = []
    for (const post of posts) {
      if (topic !== 'all' && categoryGroup(post.category) !== topic) continue
      if (needle && !post.title.toLowerCase().includes(needle)) continue
      const { key, label } = monthOf(post.date)
      const last = groups[groups.length - 1]
      if (last?.key === key) last.posts.push(post)
      else groups.push({ key, label, posts: [post] })
    }
    return groups
  }, [posts, topic, query])

  const total = months.reduce((sum, month) => sum + month.posts.length, 0)

  return (
    <>
      <div className="toolbar">
        <CategoryFilter
          currentCategory={topic}
          onCategoryChange={setTopic}
          counts={counts}
          label="Filter archive by topic"
        />
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder="Search titles…"
          label="Search the archive by title"
        />
      </div>
      <p className="small mute" role="status" aria-live="polite">
        {total === posts.length
          ? `${total} posts`
          : `${total} of ${posts.length} posts`}
      </p>

      {total === 0 && (
        <p className="note" style={{ marginTop: 24 }}>No posts match. Try another word or topic.</p>
      )}

      <div style={{ marginBottom: 60 }}>
        {months.map((month) => (
          <section key={month.key} aria-labelledby={`month-${month.key}`}>
            <div className="month">
              <h2 id={`month-${month.key}`}>{month.label}</h2>
              <span className="mono mute">
                {month.posts.length} {month.posts.length === 1 ? 'post' : 'posts'}
              </span>
            </div>
            <div className="rows">
              {month.posts.map((post) => (
                <PostRow key={post.slug} post={post} longDate={false} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  )
}
