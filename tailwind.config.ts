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
          50: '#fbf1e8',
          100: '#f7e4d6',
          200: '#efccb5',
          300: '#ffbf96',
          400: '#efab7c',
          500: '#b65e3b',
          600: '#984429',
          700: '#78341f',
          800: '#602b1c',
          900: '#49291e',
        },
        gray: {
          50: '#f6f5ef',
          100: '#f0efe8',
          200: '#e7e5db',
          300: '#dcdcd3',
          400: '#c2bfb6',
          500: '#696963',
          600: '#595951',
          700: '#4e4e47',
          800: '#343530',
          900: '#272723',
          950: '#191a18',
        },
      },
      fontFamily: {
        sans: ['Archivo', 'system-ui', 'sans-serif'],
        display: ['Newsreader', 'Georgia', 'serif'],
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
