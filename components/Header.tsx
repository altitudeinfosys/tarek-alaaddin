'use client'

import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { track } from '@vercel/analytics'
import { NAV_LINKS, navCurrent } from '@/lib/site-nav'
import { SOCIAL_LINKS } from '@/lib/social'

export default function Header() {
  const pathname = usePathname() ?? '/'
  const menuRef = useRef<HTMLDialogElement>(null)
  const stripRef = useRef<HTMLUListElement>(null)

  // Following a link in the menu changes the route; the menu closes with it.
  useEffect(() => {
    if (menuRef.current?.open) menuRef.current.close()
  }, [pathname])

  // Keep the current page visible in the phone link row, which scrolls sideways.
  useEffect(() => {
    const row = stripRef.current
    const current = row?.querySelector<HTMLElement>('a[aria-current]')
    if (!row || !current || row.scrollWidth <= row.clientWidth) return
    row.scrollLeft = Math.max(0, current.offsetLeft - 12)
  }, [pathname])

  const links = (className?: (href: string) => string | undefined) =>
    NAV_LINKS.map(({ name, href, event }) => (
      <li key={href} className={className?.(href)}>
        <Link
          href={href}
          aria-current={navCurrent(pathname, href)}
          className={!className && href === '/subscribe' ? 'nav-sub' : undefined}
          onClick={event ? () => track(event) : undefined}
        >
          {name}
        </Link>
      </li>
    ))

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="site-head">
        <div className="wrap head-row">
          <Link className="brand" href="/" aria-label="Tarek Alaaddin, home">
            <span className="brand-mark" aria-hidden="true" />
            <span className="bn">Tarek Alaaddin</span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            <ul>{links()}</ul>
          </nav>
          <div className="head-mobile">
            <button
              className="menu-btn"
              type="button"
              aria-haspopup="dialog"
              aria-controls="site-menu"
              onClick={() => menuRef.current?.showModal()}
            >
              <i aria-hidden="true" />
              Menu
            </button>
          </div>
        </div>
        <nav className="strip" aria-label="Main, compact">
          <ul ref={stripRef}>{links((href) => (href === '/subscribe' ? 'pin' : undefined))}</ul>
        </nav>
      </header>

      <dialog id="site-menu" ref={menuRef} className="site-menu on-dark" aria-label="Site menu">
        <div className="m-in">
          <div className="m-top">
            <span className="brand">
              <span className="brand-mark" aria-hidden="true" />
              Tarek Alaaddin
            </span>
            <button
              className="x-btn"
              type="button"
              aria-label="Close menu"
              onClick={() => menuRef.current?.close()}
            >
              ×
            </button>
          </div>
          <nav aria-label="Main, menu">
            <ol>
              {NAV_LINKS.map(({ name, href, event }) => (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={navCurrent(pathname, href)}
                    onClick={() => {
                      if (event) track(event)
                      // Same-page links don't change the route, so close here too.
                      menuRef.current?.close()
                    }}
                  >
                    {name}
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
          <div className="m-foot">
            {SOCIAL_LINKS.map(({ name, url }) => (
              <a key={name} className="link ext" href={url} target="_blank" rel="noopener noreferrer">
                {name}
              </a>
            ))}
          </div>
        </div>
      </dialog>
    </>
  )
}
