import type { Config } from 'tailwindcss'

const config: Config = {
  darkMode: 'class',
  content: [
    './pages/**/*.{js,ts,jsx,tsx,mdx}',
    './components/**/*.{js,ts,jsx,tsx,mdx}',
    './app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        paper: 'var(--paper)',
        ink: 'var(--text)',
        copy: 'var(--body)',
        muted: 'var(--soft)',
        rule: 'var(--line)',
        accent: 'var(--accent)',
        primary: {
          50: '#fff1eb',
          100: '#ffe1d6',
          200: '#ffd0c2',
          300: '#ffa98f',
          400: '#ff7149',
          500: '#ff5b2e',
          600: '#b8330c',
          700: '#8e2a0b',
          800: '#6e1f07',
          900: '#4a1505',
        },
        gray: {
          50: '#f6f1e6',
          100: '#f1eadc',
          200: '#e6dece',
          300: '#cfc8ba',
          400: '#a7a1ad',
          500: '#6b6777',
          600: '#5a5666',
          700: '#3d394a',
          800: '#221f2e',
          900: '#15131d',
          950: '#0d0c13',
        },
      },
      fontFamily: {
        sans: ['var(--font-display)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        display: ['var(--font-display)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'Menlo', 'monospace'],
      },
      keyframes: {
        'slide-up': {
          '0%': { transform: 'translateY(100%)', opacity: '0' },
          '100%': { transform: 'translateY(0)', opacity: '1' },
        },
        rise: {
          '0%': { opacity: '0', transform: 'translateY(24px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'slide-up': 'slide-up 0.3s ease-out',
        rise: 'rise 0.8s cubic-bezier(0.16, 1, 0.3, 1) both',
      },
    },
  },
  plugins: [
    require('@tailwindcss/typography'),
  ],
}
export default config
