// Run with: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { NAV_LINKS, activeNavHref, navCurrent } from './site-nav.ts'

const ROOT = path.resolve(import.meta.dirname, '..')
const read = (file: string) => fs.readFileSync(path.join(ROOT, file), 'utf8')

test('the navigation is exactly the seven links, in order', () => {
  assert.deepEqual(
    NAV_LINKS.map((link) => link.name),
    ['Home', 'Blog', 'Videos', 'Products', 'Resume', 'Contact', 'Subscribe']
  )
  assert.deepEqual(
    NAV_LINKS.map((link) => link.href),
    ['/', '/blog', '/videos', '/products', '/resume', '/contact', '/subscribe']
  )
})

test('every nav link has a page in the app', () => {
  for (const { href } of NAV_LINKS) {
    const page = path.join(ROOT, 'app', href, 'page.tsx')
    assert.ok(fs.existsSync(page), `${href} has no page`)
  }
})

test('header, phone menu and footer all render from the one list', () => {
  const header = read('components/Header.tsx')
  // Desktop row and phone link row share one renderer; the menu maps the list itself.
  assert.equal(header.match(/NAV_LINKS\.map/g)?.length, 2)
  assert.match(header, /<ul>\{links\(\)\}<\/ul>/)
  assert.match(header, /<ul ref=\{stripRef\}>\{links\(/)
  assert.match(read('components/FooterNav.tsx'), /NAV_LINKS\.map/)
  assert.match(read('components/Footer.tsx'), /<FooterNav \/>/)

  const layout = read('app/layout.tsx')
  assert.match(layout, /<Header \/>/)
  assert.match(layout, /<Footer \/>/)
})

test('each page marks its own section', () => {
  assert.equal(activeNavHref('/'), '/')
  assert.equal(activeNavHref('/blog'), '/blog')
  assert.equal(activeNavHref('/blog/some-post'), '/blog')
  assert.equal(activeNavHref('/blog/tag/claude'), '/blog')
  assert.equal(activeNavHref('/writing'), '/blog')
  assert.equal(activeNavHref('/videos/'), '/videos')
  assert.equal(activeNavHref('/thank-you'), '/subscribe')
  assert.equal(activeNavHref('/admin/newsletter'), null)

  assert.equal(navCurrent('/', '/'), 'page')
  assert.equal(navCurrent('/blog', '/blog'), 'page')
  assert.equal(navCurrent('/blog/some-post', '/blog'), 'location')
  assert.equal(navCurrent('/writing', '/blog'), 'location')
  assert.equal(navCurrent('/blog', '/'), undefined)
  assert.equal(navCurrent('/blog', '/videos'), undefined)
})

test('the layout shows one newsletter invitation and loads no third-party script', () => {
  const layout = read('app/layout.tsx')
  assert.equal(layout.match(/<WelcomePanel \/>/g)?.length, 1)
  assert.doesNotMatch(layout, /NewsletterPopup|StickyNewsletterBar/)
  assert.doesNotMatch(layout, /<script|next\/script|googletagmanager|gtag|fbq|hotjar|clarity/i)

  const panel = read('components/WelcomePanel.tsx')
  assert.match(panel, /aria-label="Close newsletter invitation"/)
  assert.match(panel, /No thanks/)
  assert.match(panel, /event\.key === 'Escape'/)
  // It never moves focus into itself.
  assert.doesNotMatch(panel, /autoFocus|showModal/)
})

test('YouTube and email subscriptions use different destinations', () => {
  for (const file of ['components/TwoWays.tsx', 'app/page.tsx', 'app/subscribe/page.tsx', 'app/videos/page.tsx']) {
    const source = read(file)
    assert.match(source, /subscribeUrl\(YOUTUBE_CHANNELS\./, `${file} links to YouTube through the channel list`)
    assert.doesNotMatch(source, /youtube\.com\/(channel|c|user)\//, `${file} hardcodes no channel URL`)
  }
  // Video players load only after a press.
  const card = read('components/videos/VideoCard.tsx')
  assert.match(card, /\{playing \? \(/)
  assert.match(card, /youtube-nocookie\.com\/embed/)
})
