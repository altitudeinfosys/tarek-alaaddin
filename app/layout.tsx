import type { Metadata } from 'next'
import localFont from 'next/font/local'
import './globals.css'
import Header from '@/components/Header'
import Footer from '@/components/Footer'
import WelcomePanel from '@/components/WelcomePanel'
import { Analytics } from '@vercel/analytics/react'
import { PersonSchema, WebSiteSchema } from '@/components/JsonLd'
import { SITE_URL, absoluteUrl } from '@/lib/site'

const bricolage = localFont({
  src: './fonts/bricolage-grotesque.woff2',
  weight: '200 800',
  variable: '--font-display',
  display: 'swap',
})

const jetbrainsMono = localFont({
  src: './fonts/jetbrains-mono.woff2',
  weight: '100 800',
  variable: '--font-mono',
})

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: 'Tarek Alaaddin | AI Engineer Building Agents & Apps',
  description: 'AI engineer building autonomous agents and shipping full-stack apps, backed by 20+ years of enterprise Java and React. Open to senior engineering roles.',
  keywords: ['AI engineer', 'AI agents', 'AI automation', 'full-stack developer', 'software engineer', 'Java', 'React'],
  authors: [{ name: 'Tarek Alaaddin' }],
  openGraph: {
    title: 'Tarek Alaaddin | AI Engineer Building Agents & Apps',
    description: 'AI engineer building autonomous agents and shipping full-stack apps, backed by 20+ years of enterprise Java and React. Open to senior engineering roles.',
    url: absoluteUrl(),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tarek Alaaddin | AI Engineer Building Agents & Apps',
    description: 'AI engineer building autonomous agents and shipping full-stack apps, backed by 20+ years of enterprise Java and React. Open to senior engineering roles.',
    creator: '@tarekalaaddin',
    site: '@tarekalaaddin',
  },
  alternates: {
    canonical: absoluteUrl(),
    types: {
      'application/rss+xml': [
        { url: absoluteUrl('/feed.xml'), title: 'Tarek Alaaddin — Blog' },
      ],
    },
  },
  robots: {
    index: true,
    follow: true,
  },
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en">
      <head>
        <PersonSchema />
        <WebSiteSchema />
      </head>
      <body className={`${bricolage.variable} ${jetbrainsMono.variable}`}>
        <div className="flex flex-col min-h-screen">
          <Header />
          <main id="main" tabIndex={-1} className="flex-grow outline-none">{children}</main>
          <Footer />
          <WelcomePanel />
        </div>
        <Analytics />
      </body>
    </html>
  )
}
