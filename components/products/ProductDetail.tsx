import Image from 'next/image'
import type { Product } from '@/types/products'
import ScreenshotGallery from './ScreenshotGallery'
import Arrow from '../home/Arrow'

const destinations = [
  ['web', 'Visit website'],
  ['ios', 'App Store'],
  ['android', 'Google Play'],
  ['github', 'View on GitHub'],
] as const

export default function ProductDetail({ product }: { product: Product }) {
  const { id, name, images, links, pricing, status } = product
  // Reuse the square app icons from the homepage at small sizes.
  const hasIcon = id === 'taskitos' || id === 'expandnote'
  const screenshots = images.filter(image => !image.includes('-logo.'))
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 border-t border-rule py-10 md:py-14">
      <div className="flex items-center gap-4 md:gap-6">
        {hasIcon && (
          <Image src={`/images/products/${id}-icon.png`} width={64} height={64} alt="" unoptimized
            className="h-14 w-14 rounded-xl md:h-16 md:w-16" />
        )}
        <div>
          <h2 id={`${id}-title`} className="h-section">{name}</h2>
          <p className="text-copy md:text-lg">{product.tagline}</p>
        </div>
      </div>
      <p className="mt-6 max-w-[68ch] text-[1.075rem] leading-relaxed text-copy">{product.fullDescription}</p>
      <div className="mt-4 flex flex-wrap gap-x-4 text-sm sm:gap-x-6 sm:text-base">
        {destinations.map(([key, label]) => links[key] && (
          <a key={key} href={links[key]} target="_blank" rel="noopener noreferrer" className="text-link min-h-11">
            {label} <Arrow />
          </a>
        ))}
      </div>

      <h3 className="mt-8 font-display text-2xl font-medium">Key features</h3>
      <dl className="mt-4 grid gap-y-5 sm:grid-cols-2 sm:gap-x-12">
        {product.features.map(feature => {
          const [title, description] = feature.split(' - ')
          return (
            <div key={title}>
              <dt className="font-semibold">{title}</dt>
              {description && <dd className="mt-1 text-copy">{description}</dd>}
            </div>
          )
        })}
      </dl>

      <dl className="mt-8 space-y-4 border-t border-rule pt-6 text-[.95rem] text-copy">
        <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
          <dt className="font-medium text-ink">Availability</dt>
          <dd>Web: {status.web} · iOS: {status.ios} · Android: {status.android}</dd>
        </div>
        <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
          <dt className="font-medium text-ink">Technology stack</dt>
          <dd>{product.technologies.join(' · ')}</dd>
        </div>
        {pricing && (
          <div className="grid gap-1 sm:grid-cols-[9rem_1fr]">
            <dt className="font-medium text-ink">Pricing</dt>
            <dd>
              {pricing.free && <p>Free: {pricing.free}</p>}
              {pricing.pro && <p>{pricing.pro}</p>}
            </dd>
          </div>
        )}
      </dl>
      {screenshots.length > 0 && (
        <div className="mt-8">
          <h3 className="mb-4 font-display text-2xl font-medium">Screenshots</h3>
          <ScreenshotGallery images={screenshots} productName={name} />
        </div>
      )}
    </section>
  )
}
