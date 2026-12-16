'use client'

import type { ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useTheme } from '../ThemeProvider'
import Arrow from './Arrow'
import TrackedLink from './TrackedLink'
import s from './Home.module.css'

export default function FooterFrame({ children, year }: { children: ReactNode; year: number }) {
  const pathname = usePathname()
  const { theme, toggleTheme } = useTheme()

  if (pathname !== '/') {
    return (
      <footer className="bg-white dark:bg-gray-900 border-t border-gray-300 dark:border-gray-800">
        {children}
      </footer>
    )
  }

  return (
    <footer className={s.paper}>
      <div className={`${s.wrap} ${s.footer}`}>
        <span>© {year} Tarek Alaaddin</span>
        <button type="button" onClick={toggleTheme} aria-pressed={theme === 'dark'}>Dark mode</button>
        <TrackedLink href="/contact" event="contact_click_cta">Contact <Arrow /></TrackedLink>
      </div>
    </footer>
  )
}
