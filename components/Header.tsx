'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { track } from '@vercel/analytics'
import { useTheme } from './ThemeProvider'
import s from './home/Home.module.css'

const links = [
  { name: 'Writing', href: '/blog', anchor: '#writing' },
  { name: 'Apps', href: '/products', anchor: '#apps' },
  { name: 'Videos', href: '/videos' },
  { name: 'Résumé', href: '/resume', event: 'resume_click_nav' },
  { name: 'Contact', href: '/contact', event: 'contact_click_nav' },
]

export default function Header() {
  const pathname = usePathname()
  const { theme, toggleTheme } = useTheme()
  const home = pathname === '/'

  return (
    <header className={s.paper} id="top">
      <a className={s.skip} href="#main">Skip to content</a>
      <div className={`site-width ${s.header}`}>
        <Link className={s.monogram} href={home ? '#top' : '/'} aria-label="Tarek Alaaddin, home">
          T<span>A</span>
        </Link>
        <nav aria-label="Main" className={home ? undefined : s.directory}>
          {links.map(({ name, href, anchor, event }) => {
            if (home && href === '/videos') return null
            if (home && anchor) return <a key={href} href={anchor}>{name}</a>
            return (
              <Link
                key={href}
                href={href}
                aria-current={pathname === href ? 'page' : pathname.startsWith(href + '/') ? 'location' : undefined}
                onClick={event ? () => track(event) : undefined}
              >
                {name}
              </Link>
            )
          })}
          {!home && (
            <button type="button" aria-label="Dark mode" aria-pressed={theme === 'dark'} onClick={toggleTheme}>
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <circle cx="10" cy="10" r="8" />
                <path d="M10 2a8 8 0 0 1 0 16Z" fill="currentColor" />
              </svg>
            </button>
          )}
        </nav>
      </div>
    </header>
  )
}
