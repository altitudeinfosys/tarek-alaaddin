'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'

interface Slide {
  src: string
  alt: string
  /** Where the slow zoom starts and ends, as CSS custom properties. */
  style: React.CSSProperties & Record<`--${string}`, string>
  cut?: boolean
  title: string
  body: string
}

const SLIDES: Slide[] = [
  {
    src: '/images/tarek-presenter.jpg',
    alt: 'Tarek presenting a platform architecture diagram on a large screen to a team around a table',
    style: { '--ox': '40%', '--oy': '35%' },
    title: 'Enterprise engineering',
    body: '20+ years of Java/Spring Boot and React systems for state agencies and regulated businesses — and the team leadership to get them shipped.',
  },
  {
    src: '/images/tarek.jpg',
    alt: 'Close portrait of Tarek smiling in a vest and tie',
    style: { objectPosition: '50% 30%', '--ox': '58%', '--oy': '38%', '--s0': '1.04', '--s1': '1.18' },
    title: 'App builder',
    body: 'Idea to production, solo: Taskitos, ExpandNote and SayCopy on the App Store and Google Play, PropertyPulse360 on the web.',
  },
  {
    src: '/images/tarek-presenter.jpg',
    alt: 'Tarek gesturing toward the architecture diagram mid-explanation',
    style: { '--ox': '36%', '--oy': '30%', '--s0': '1.75', '--s1': '1.6' },
    title: 'Showing the work',
    body: 'Posts and videos about what actually works versus what just demos well.',
  },
  {
    src: '/images/tarek-cutout.png',
    alt: 'Tarek smiling, cut out against a bright orange background',
    style: { '--ox': '50%', '--oy': '100%', '--s0': '.98', '--s1': '1.06' },
    cut: true,
    title: 'Say hello',
    body: 'I’m in Round Rock, Texas. Open to opportunities — and always up for talking shop.',
  },
]

const DURATION_MS = 6500
const pad = (n: number) => String(n).padStart(2, '0')

// A slow photo slideshow. It only advances while it is on screen and the tab is
// visible, stops for good once the visitor takes a control, and never
// auto-advances under reduced motion.
export default function PhotoReel() {
  const [index, setIndex] = useState(0)
  // Starts paused so the server render and a reduced-motion visitor agree.
  const [userPaused, setUserPaused] = useState(true)
  const [inView, setInView] = useState(false)
  const [tabVisible, setTabVisible] = useState(true)
  const [announce, setAnnounce] = useState(false)
  const stageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setUserPaused(window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    const onVisibility = () => setTabVisible(!document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    const observer = new IntersectionObserver(
      (entries) => setInView(entries[0].isIntersecting),
      { threshold: 0.35 }
    )
    if (stageRef.current) observer.observe(stageRef.current)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      observer.disconnect()
    }
  }, [])

  const running = !userPaused && inView && tabVisible

  useEffect(() => {
    if (!running) return
    const timer = setTimeout(() => {
      setAnnounce(false)
      setIndex((current) => (current + 1) % SLIDES.length)
    }, DURATION_MS)
    return () => clearTimeout(timer)
  }, [running, index])

  const show = (next: number) => {
    setUserPaused(true)
    setAnnounce(true)
    setIndex((next + SLIDES.length) % SLIDES.length)
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'ArrowLeft') show(index - 1)
    else if (event.key === 'ArrowRight') show(index + 1)
  }

  const slide = SLIDES[index]

  return (
    <div
      className={`reel ${running ? 'playing' : 'paused'}`}
      role="region"
      aria-roledescription="carousel"
      aria-labelledby="reel-title"
      style={{ '--dur': `${DURATION_MS}ms` } as React.CSSProperties}
    >
      <div>
        <p className="eyebrow">In frame</p>
        <h2 className="sr-only" id="reel-title">Photos of Tarek</h2>
        <div className="reel-cap" aria-live={announce ? 'polite' : 'off'}>
          <h3>{slide.title}</h3>
          <p className="lede">{slide.body}</p>
        </div>
        <div className="reel-ctl" onKeyDown={onKeyDown}>
          <button className="r-btn" type="button" aria-label="Previous photo" onClick={() => show(index - 1)}>←</button>
          <button
            className="r-btn wide"
            type="button"
            aria-label={`${userPaused ? 'Play' : 'Pause'} photo slideshow`}
            onClick={() => setUserPaused((paused) => !paused)}
          >
            {userPaused ? 'Play' : 'Pause'}
          </button>
          <button className="r-btn" type="button" aria-label="Next photo" onClick={() => show(index + 1)}>→</button>
          <div className="dots">
            {SLIDES.map((item, n) => (
              <button
                key={item.title}
                type="button"
                aria-label={`Show photo ${n + 1} of ${SLIDES.length}`}
                aria-current={n === index}
                onClick={() => show(n)}
              />
            ))}
          </div>
        </div>
      </div>
      <div className="reel-stage" ref={stageRef}>
        <span className="film" aria-hidden="true">{pad(index + 1)} / {pad(SLIDES.length)}</span>
        {SLIDES.map((item, n) => (
          <div
            key={item.title}
            className={`slide${item.cut ? ' cut' : ''}${n === index ? ' on' : ''}`}
            role="group"
            aria-roledescription="slide"
            aria-label={`${n + 1} of ${SLIDES.length}`}
            aria-hidden={n !== index}
          >
            <Image
              src={item.src}
              alt={item.alt}
              width={900}
              height={600}
              sizes="(max-width: 900px) 100vw, 660px"
              style={item.style}
            />
          </div>
        ))}
        {/* Keyed so the progress bar restarts with each slide. */}
        <div className="reel-prog" key={index} aria-hidden="true" />
      </div>
    </div>
  )
}
