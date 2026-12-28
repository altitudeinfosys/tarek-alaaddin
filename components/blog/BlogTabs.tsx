import Link from 'next/link'

// The blog has two views of the same posts: the latest, and the full archive.
export default function BlogTabs({ current, postCount }: { current: 'latest' | 'archive'; postCount: number }) {
  return (
    <nav className="tabs" aria-label="Blog sections">
      <Link href="/blog" aria-current={current === 'latest' ? 'page' : undefined}>Latest</Link>
      <Link href="/writing" aria-current={current === 'archive' ? 'page' : undefined}>
        Writing archive <span>{postCount}</span>
      </Link>
    </nav>
  )
}
