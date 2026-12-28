'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { NAV_LINKS, navCurrent } from '@/lib/site-nav'

export default function FooterNav() {
  const pathname = usePathname() ?? '/'

  return (
    <nav className="foot-nav" aria-label="Footer">
      <ul>
        {NAV_LINKS.map(({ name, href }) => (
          <li key={href}>
            <Link href={href} aria-current={navCurrent(pathname, href)}>
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
