import Image from 'next/image'
import Link from 'next/link'
import { apps, type ShippedApp } from '@/data/apps'

// Square icons exist for these; the rest show their initials.
const ICONS = new Set(['taskitos', 'expandnote', 'saycopy'])

function initials(name: string): string {
  const capitals = name.replace(/[^A-Z]/g, '')
  return (capitals.length >= 2 ? capitals : name).slice(0, 2).toUpperCase()
}

export function AppIcon({ app }: { app: Pick<ShippedApp, 'id' | 'name'> }) {
  return (
    <span className="a-ico" aria-hidden="true">
      {ICONS.has(app.id) ? (
        <Image src={`/images/products/${app.id}-icon.png`} alt="" width={64} height={64} unoptimized />
      ) : (
        initials(app.name)
      )}
    </span>
  )
}

export function AppCard({ app }: { app: ShippedApp }) {
  return (
    <a className="a-card" href={app.url} target="_blank" rel="noopener noreferrer">
      <div className="a-head">
        <AppIcon app={app} />
        <h3 className="h3 ext">{app.name}</h3>
      </div>
      <p>{app.tagline}</p>
      <span className="plat">{app.platforms}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

export default function AppsGrid() {
  return (
    <section id="apps" className="sec" aria-labelledby="apps-title">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">Products</p>
            <h2 className="h2" id="apps-title">Apps I built and run myself.</h2>
          </div>
          <Link className="link" href="/products">All products →</Link>
        </div>
        <div className="a-grid">
          {apps.map((app) => <AppCard key={app.id} app={app} />)}
        </div>
      </div>
    </section>
  )
}
