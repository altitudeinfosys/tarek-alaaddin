// The one navigation list. The header, the phone link row, the phone menu and
// the footer all render from it, so every page shows the same seven links.

export interface NavLink {
  name: string
  href: string
  /** Analytics event fired on click, where one already existed. */
  event?: string
}

export const NAV_LINKS: readonly NavLink[] = [
  { name: 'Home', href: '/' },
  { name: 'Blog', href: '/blog' },
  { name: 'Videos', href: '/videos' },
  { name: 'Products', href: '/products' },
  { name: 'Resume', href: '/resume', event: 'resume_click_nav' },
  { name: 'Contact', href: '/contact', event: 'contact_click_nav' },
  { name: 'Subscribe', href: '/subscribe' },
]

// Pages that belong to a section without living under its path.
const SECTION_ALIASES: Record<string, string> = {
  '/writing': '/blog',
  '/thank-you': '/subscribe',
}

/** The nav href that owns a pathname, or null when no link does (admin, 404). */
export function activeNavHref(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/') return '/'
  const first = `/${path.split('/')[1]}`
  const section = SECTION_ALIASES[first] ?? first
  return NAV_LINKS.some((link) => link.href === section) ? section : null
}

/** `page` on the link's own page, `location` on pages beneath it. */
export function navCurrent(pathname: string, href: string): 'page' | 'location' | undefined {
  if (activeNavHref(pathname) !== href) return undefined
  const path = pathname.replace(/\/+$/, '') || '/'
  return path === href ? 'page' : 'location'
}
