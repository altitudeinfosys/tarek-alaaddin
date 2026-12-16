'use client'

import { createContext, useContext, useEffect, useState } from 'react'

type Theme = 'light' | 'dark'

const THEME_CHOICE_KEY = 'theme-choice'

interface ThemeContextType {
  theme: Theme
  toggleTheme: () => void
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light')
  useEffect(() => {
    // Pick up the pre-paint choice from the root layout.
    setTheme(document.documentElement.classList.contains('dark') ? 'dark' : 'light')
  }, [])

  const toggleTheme = () => {
    const next = document.documentElement.classList.toggle('dark') ? 'dark' : 'light'
    setTheme(next)
    try {
      localStorage.setItem(THEME_CHOICE_KEY, next)
    } catch {
      // The toggle still works when the browser blocks storage.
    }
  }

  // Children always render, including on the server, so crawlers and the first
  // paint get real content. The wrong-theme flash is prevented by the inline
  // script in app/layout.tsx, which sets the class before first paint.
  return (
    <ThemeContext.Provider value={{ theme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  const context = useContext(ThemeContext)
  if (context === undefined) {
    throw new Error('useTheme must be used within a ThemeProvider')
  }
  return context
}
