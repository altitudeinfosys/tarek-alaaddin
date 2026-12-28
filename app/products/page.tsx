import { Metadata } from 'next'
import Link from 'next/link'
import { getAllProducts } from '@/data/products'
import ProductDetail from '@/components/products/ProductDetail'
import { absoluteUrl } from '@/lib/site'
import { BreadcrumbSchema, SoftwareApplicationSchema } from '@/components/JsonLd'
import { AppCard } from '@/components/home/AppsGrid'
import PostRow from '@/components/blog/PostRow'
import RelatedVideos from '@/components/videos/RelatedVideos'
import { apps, appCountWord } from '@/data/apps'
import { getAllPosts } from '@/lib/mdx'

// Refresh the related videos every 6 hours. Keep in step with CACHE_SECONDS in lib/youtube.ts.
export const revalidate = 21600

export const metadata: Metadata = {
  title: 'Products | Tarek Alaaddin',
  description: 'Explore my AI-powered SaaS products: Taskitos (task manager with persistent reminders) and ExpandNote (AI-powered note-taking app).',
  keywords: ['Taskitos', 'ExpandNote', 'AI products', 'SaaS', 'productivity', 'note-taking', 'task manager'],
  alternates: {
    canonical: absoluteUrl('/products'),
  },
  openGraph: {
    title: 'Products | Tarek Alaaddin',
    description: 'Explore my AI-powered SaaS products: Taskitos and ExpandNote.',
    url: absoluteUrl('/products'),
    siteName: 'Tarek Alaaddin',
    locale: 'en_US',
    type: 'website',
  },
}

export default function ProductsPage() {
  const products = getAllProducts()
  const otherApps = apps.filter((app) => !products.some((product) => product.id === app.id))
  const buildNotes = getAllPosts().filter((post) =>
    [post.title, ...post.tags].some((text) => /taskitos|expandnote|saycopy/i.test(text))
  ).slice(0, 4)
  const count = appCountWord.charAt(0).toUpperCase() + appCountWord.slice(1)

  return (
    <>
      <BreadcrumbSchema items={[{ name: 'Products', path: '/products' }]} />
      {products.map((product) => {
        // Prefer the product's own site as the canonical URL; fall back to
        // the on-page anchor when there's no external web URL.
        const url = product.links.web ?? absoluteUrl(`/products#${product.id}`)
        const sameAs = [
          product.links.web,
          product.links.ios,
          product.links.android,
          product.links.github,
        ].filter((v): v is string => typeof v === 'string' && v.length > 0)
        const image = product.images[0]?.startsWith('http')
          ? product.images[0]
          : absoluteUrl(product.images[0] ?? '')
        // Combine free and paid tiers into one offer string Schema.org can
        // accept as a single Offer node.
        const offer = [product.pricing?.free, product.pricing?.pro]
          .filter(Boolean)
          .join(' · ')
        return (
          <SoftwareApplicationSchema
            key={product.id}
            name={product.name}
            description={product.fullDescription || product.description}
            url={url}
            image={image || undefined}
            applicationCategory="ProductivityApplication"
            operatingSystem="Web, iOS, Android"
            offer={offer || undefined}
            sameAs={sameAs.length > 0 ? sameAs : undefined}
          />
        )
      })}
      <div className="wrap page-top">
        <p className="eyebrow">Products</p>
        <h1 className="h-page">{count} apps, built and run by one engineer.</h1>
        <p className="lede">
          Idea to production, solo — with the AI features people actually use.
        </p>
        <nav aria-label="On this page" className="filters" style={{ marginTop: 22 }}>
          {products.map(({ id, name }) => (
            <a key={id} href={`#${id}`} className="f-btn">{name}</a>
          ))}
          {otherApps.length > 0 && <a href="#more" className="f-btn">More apps</a>}
          <a href="#builds" className="f-btn">Behind the builds</a>
        </nav>
      </div>

      <div className="wrap">
        {products.map((product) => <ProductDetail key={product.id} product={product} />)}
      </div>

      {otherApps.length > 0 && (
        <section id="more" className="sec tint rule-top" aria-labelledby="more-title">
          <div className="wrap">
            <div className="sec-head">
              <div>
                <p className="eyebrow">More apps</p>
                <h2 className="h2" id="more-title">Also shipped.</h2>
              </div>
            </div>
            <div className="a-grid">
              {otherApps.map((app) => <AppCard key={app.id} app={app} />)}
            </div>
          </div>
        </section>
      )}

      <section id="builds" className="sec rule-top" aria-labelledby="builds-title">
        <div className="wrap">
          <div className="sec-head">
            <div>
              <p className="eyebrow">Behind the builds</p>
              <h2 className="h2" id="builds-title">See how they get made.</h2>
            </div>
            <Link className="link" href="/videos">All videos →</Link>
          </div>
          {buildNotes.length > 0 && (
            <div className="rows">
              {buildNotes.map((post) => <PostRow key={post.slug} post={post} />)}
            </div>
          )}
          <RelatedVideos
            subject={{ title: 'Building apps with AI coding agents: Claude Code, Codex, agents', group: 'ai' }}
            limit={2}
            kicker="On YouTube"
          />
        </div>
      </section>

      <section className="sec-tight ink-band on-dark">
        <div className="wrap cta-band">
          <div>
            <h2 className="h2">Interested in building something similar?</h2>
            <p className="lede" style={{ marginTop: 10 }}>
              I help entrepreneurs and businesses build AI-powered SaaS products from idea to production.
            </p>
          </div>
          <Link href="/contact" className="btn btn-hot">Get in touch →</Link>
        </div>
      </section>
    </>
  )
}
