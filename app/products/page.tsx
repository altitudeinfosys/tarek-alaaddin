import { Metadata } from 'next'
import Link from 'next/link'
import { getAllProducts } from '@/data/products'
import { apps } from '@/data/apps'
import ProductDetail from '@/components/products/ProductDetail'
import { absoluteUrl } from '@/lib/site'
import { BreadcrumbSchema, SoftwareApplicationSchema } from '@/components/JsonLd'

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

  return (
    <div className="site-width">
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
      <header className="page-intro">
        <h1 className="page-title">Apps</h1>
        <nav aria-label="On this page" className="mt-5 flex flex-wrap gap-x-6 gap-y-2">
          {products.map(({ id, name }) => (
            <a key={id} href={`#${id}`} className="text-link">{name} <span aria-hidden="true">↓</span></a>
          ))}
          {otherApps.length > 0 && (
            <a href="#more" className="text-link">More apps <span aria-hidden="true">↓</span></a>
          )}
        </nav>
      </header>
      {products.map(product => <ProductDetail key={product.id} product={product} />)}

      {otherApps.length > 0 && (
        <section id="more" className="scroll-mt-6 border-t border-rule py-10">
          <h2 className="h-section mb-4">More apps</h2>
          <ul className="divide-y divide-rule">
            {otherApps.map(app => (
              <li key={app.id}>
                <a href={app.url} target="_blank" rel="noopener noreferrer"
                  className="group grid gap-2 py-5 md:grid-cols-[11rem_1fr_8rem] md:gap-6">
                  <span className="font-semibold group-hover:text-accent">
                    {app.name} <span aria-hidden="true" className="text-accent">↗</span>
                    <span className="sr-only"> (opens in new tab)</span>
                  </span>
                  <span className="text-copy">{app.tagline}</span>
                  <span className="text-sm text-muted md:text-right">{app.platforms}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-rule py-12">
        <h2 className="h-section">Interested in building something similar?</h2>
        <p className="mt-3 max-w-2xl text-lg text-copy">
          I help entrepreneurs and businesses build AI-powered SaaS products from idea to production.
        </p>
        <Link href="/contact" className="text-link mt-5">Get in touch <span aria-hidden="true">→</span></Link>
      </section>
    </div>
  )
}
