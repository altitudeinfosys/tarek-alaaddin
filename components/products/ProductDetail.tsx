import type { Product } from '@/types/products'
import { AppIcon } from '@/components/home/AppsGrid'

const destinations = [
  ['web', 'Visit website'],
  ['ios', 'App Store'],
  ['android', 'Google Play'],
  ['github', 'View on GitHub'],
] as const

export default function ProductDetail({ product }: { product: Product }) {
  const { id, name, links, pricing, status } = product
  const available = destinations.filter(([key]) => links[key])

  return (
    <section id={id} aria-labelledby={`${id}-title`} className="prod">
      <div>
        <div className="prod-head">
          <AppIcon app={product} />
          <div>
            <h2 id={`${id}-title`} className="h2">{name}</h2>
            <p className="mono mute">{product.tagline}</p>
          </div>
        </div>
        <p className="lede" style={{ marginTop: 16, fontSize: 18 }}>{product.fullDescription}</p>
        <div className="btn-row">
          {available.map(([key, label], index) => (
            <a
              key={key}
              href={links[key]}
              target="_blank"
              rel="noopener noreferrer"
              className={index === 0 ? 'btn btn-hot ext' : 'btn btn-sm ext'}
            >
              {label}<span className="sr-only">: {name} (opens in a new tab)</span>
            </a>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mono mute" style={{ marginBottom: 14 }}>Key features</h3>
        <ul className="feat">
          {product.features.map((feature) => {
            const [title, ...rest] = feature.split(' - ')
            return (
              <li key={title}>
                <b>{title}</b>
                {rest.join(' - ')}
              </li>
            )
          })}
        </ul>

        <dl className="kv">
          <dt>Availability</dt>
          <dd>Web: {status.web} · iOS: {status.ios} · Android: {status.android}</dd>
          {pricing && (
            <>
              <dt>Pricing</dt>
              <dd>
                {pricing.free && <p>Free: {pricing.free}</p>}
                {pricing.pro && <p>{pricing.pro}</p>}
              </dd>
            </>
          )}
          <dt>Built with</dt>
          <dd>
            <ul className="chips">
              {product.technologies.map((technology) => (
                <li key={technology} className="chip">{technology}</li>
              ))}
            </ul>
          </dd>
        </dl>
      </div>
    </section>
  )
}
