'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'

// The hero portrait. A round lens shows the same photo as an "engineer layer":
// blueprint blue, a grid and a few labelled facts. The lens follows the pointer
// or a finger, moves with the arrow keys, and Enter (or the Engineer button)
// switches the whole photo. With reduced motion it never moves on its own.

type Plate = 'portrait' | 'work'

interface Callout {
  side: 'l' | 'r'
  style: React.CSSProperties
  dot?: boolean
  text: string
  strong?: string
}

const PLATES: Record<Plate, {
  label: string
  src: string
  alt: string
  position: string
  rest: [number, number]
  callouts: Callout[]
}> = {
  portrait: {
    label: 'Portrait',
    src: '/images/tarek.jpg',
    alt: 'Tarek Alaaddin smiling at the camera, wearing a grey vest, black shirt and striped tie',
    position: '50% 22%',
    rest: [0.62, 0.36],
    callouts: [
      { side: 'l', style: { left: '5%', top: '7%' }, text: 'Fig. 1 — Alaaddin, T.', strong: 'Engineer layer' },
      { side: 'r', style: { right: '63%', top: '31%', '--w': '44px' } as React.CSSProperties, dot: true, text: '20+ years', strong: 'Java · Spring · React' },
      { side: 'l', style: { left: '79%', top: '50%', '--w': '20px' } as React.CSSProperties, dot: true, text: 'Ships', strong: 'solo' },
      { side: 'r', style: { right: '58%', top: '68%', '--w': '40px' } as React.CSSProperties, dot: true, text: '{apps} apps', strong: 'web · iOS · Android' },
      { side: 'l', style: { left: '56%', top: '84%', '--w': '30px' } as React.CSSProperties, dot: true, text: '{posts} posts', strong: '2 YouTube channels' },
      { side: 'l', style: { left: '5%', top: '93%' }, text: '30.51° N, 97.68° W · Round Rock, TX' },
    ],
  },
  work: {
    label: 'At work',
    src: '/images/tarek-presenter.jpg',
    alt: 'Tarek presenting a platform architecture diagram on a large screen to a team',
    position: '36% 30%',
    rest: [0.45, 0.24],
    callouts: [
      { side: 'l', style: { left: '5%', top: '5%' }, text: 'Fig. 2 — at work', strong: 'Engineer layer' },
      { side: 'l', style: { left: '54%', top: '15%', '--w': '26px' } as React.CSSProperties, dot: true, text: '20+ years', strong: 'enterprise systems' },
      { side: 'l', style: { left: '62%', top: '50%', '--w': '22px' } as React.CSSProperties, dot: true, text: 'Spring Boot', strong: 'React · cloud' },
      { side: 'l', style: { left: '8%', top: '66%', '--w': '26px' } as React.CSSProperties, dot: true, text: 'Technical lead', strong: 'led 15 developers' },
      { side: 'l', style: { left: '5%', top: '93%' }, text: 'TCEQ · General Motors · Austin, TX' },
    ],
  },
}

const clamp = (value: number) => Math.max(0.04, Math.min(0.96, value))
const SIZES = '(max-width: 900px) min(100vw, 440px), 480px'

export default function PortraitLens({ appCount, postCount }: { appCount: number; postCount: number }) {
  const [plate, setPlate] = useState<Plate>('portrait')
  const [full, setFull] = useState(false)
  const [hint, setHint] = useState('Same person, two layers — move across the photo')
  const stageRef = useRef<HTMLDivElement>(null)

  // Lens position lives outside React state: it changes every frame.
  const motion = useRef({
    cur: { x: 0.62, y: 0.36 },
    tgt: { x: 0.62, y: 0.36 },
    raf: 0,
    touched: false,
    dragging: false,
    visible: true,
    reduced: false,
    full: false,
    start: 0,
  })
  const kickRef = useRef<() => void>(() => {})

  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const m = motion.current
    const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    m.reduced = reducedQuery.matches

    const paint = () => {
      stage.style.setProperty('--x', `${(m.cur.x * 100).toFixed(2)}%`)
      stage.style.setProperty('--y', `${(m.cur.y * 100).toFixed(2)}%`)
    }
    const size = () => {
      const radius = Math.round(Math.max(64, Math.min(120, stage.clientWidth * 0.23)))
      stage.style.setProperty('--r', `${radius}px`)
    }
    const drifting = () => !m.touched && !m.reduced && m.visible && !m.full && !document.hidden

    const tick = (time: number) => {
      m.raf = 0
      if (drifting()) {
        if (!m.start) m.start = time
        const t = (time - m.start) / 1000
        m.tgt.x = 0.56 + 0.2 * Math.sin(t * 0.55)
        m.tgt.y = 0.44 + 0.26 * Math.sin(t * 0.38 + 1.1)
      }
      m.cur.x += (m.tgt.x - m.cur.x) * 0.14
      m.cur.y += (m.tgt.y - m.cur.y) * 0.14
      paint()
      const settling = Math.abs(m.tgt.x - m.cur.x) + Math.abs(m.tgt.y - m.cur.y) > 0.0015
      if (drifting() || settling) m.raf = requestAnimationFrame(tick)
    }
    const kick = () => {
      if (m.reduced) {
        m.cur.x = m.tgt.x
        m.cur.y = m.tgt.y
        paint()
      } else if (!m.raf) {
        m.raf = requestAnimationFrame(tick)
      }
    }
    kickRef.current = kick

    const moveTo = (event: PointerEvent) => {
      const rect = stage.getBoundingClientRect()
      m.tgt.x = clamp((event.clientX - rect.left) / rect.width)
      m.tgt.y = clamp((event.clientY - rect.top) / rect.height)
      kick()
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || m.dragging) {
        m.touched = true
        moveTo(event)
      }
    }
    const onDown = (event: PointerEvent) => {
      m.touched = true
      m.dragging = true
      moveTo(event)
    }
    const onUp = () => {
      m.dragging = false
    }
    const onReducedChange = () => {
      m.reduced = reducedQuery.matches
      kick()
    }
    const onVisibility = () => {
      if (!document.hidden) kick()
    }

    stage.addEventListener('pointermove', onMove)
    stage.addEventListener('pointerdown', onDown)
    stage.addEventListener('pointercancel', onUp)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('resize', size)
    document.addEventListener('visibilitychange', onVisibility)
    reducedQuery.addEventListener('change', onReducedChange)

    const observer = new IntersectionObserver((entries) => {
      m.visible = entries[0].isIntersecting
      if (m.visible) kick()
    })
    observer.observe(stage)

    if (m.reduced) setHint('Same person, two layers — switch views')
    else if (window.matchMedia('(hover: none)').matches) setHint('Same person, two layers — drag across the photo')

    size()
    paint()
    kick()

    return () => {
      cancelAnimationFrame(m.raf)
      m.raf = 0
      stage.removeEventListener('pointermove', onMove)
      stage.removeEventListener('pointerdown', onDown)
      stage.removeEventListener('pointercancel', onUp)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('resize', size)
      document.removeEventListener('visibilitychange', onVisibility)
      reducedQuery.removeEventListener('change', onReducedChange)
      observer.disconnect()
    }
  }, [])

  const nudge = (x: number, y: number) => {
    const m = motion.current
    m.touched = true
    m.tgt.x = clamp(x)
    m.tgt.y = clamp(y)
    kickRef.current()
  }

  const showFull = (on: boolean) => {
    const m = motion.current
    m.touched = true
    m.full = on
    setFull(on)
    if (!on) kickRef.current()
  }

  const choosePlate = (next: Plate) => {
    setPlate(next)
    nudge(...PLATES[next].rest)
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    const { tgt } = motion.current
    const step = 0.06
    if (event.key === 'ArrowLeft') nudge(tgt.x - step, tgt.y)
    else if (event.key === 'ArrowRight') nudge(tgt.x + step, tgt.y)
    else if (event.key === 'ArrowUp') nudge(tgt.x, tgt.y - step)
    else if (event.key === 'ArrowDown') nudge(tgt.x, tgt.y + step)
    else if (event.key === 'Enter' || event.key === ' ') showFull(!motion.current.full)
    else return
    event.preventDefault()
  }

  const current = PLATES[plate]
  const fill = (text: string) =>
    text.replace('{apps}', String(appCount)).replace('{posts}', String(postCount))

  return (
    <figure className={full ? 'lens full' : 'lens'}>
      <div className="lens-frame">
        <div
          className="lens-stage"
          ref={stageRef}
          tabIndex={0}
          role="group"
          aria-label="Interactive portrait. Arrow keys move a lens that shows the engineer view; Enter switches the whole photo."
          aria-describedby="lens-hint"
          style={{ '--pos': current.position } as React.CSSProperties}
          onKeyDown={onKeyDown}
        >
          <Image src={current.src} alt={current.alt} fill sizes={SIZES} priority={plate === 'portrait'} draggable={false} />
          <div className="l-eng" aria-hidden="true">
            <Image src={current.src} alt="" fill sizes={SIZES} draggable={false} />
            {current.callouts.map((callout) => (
              <span
                key={callout.text}
                className={`call ${callout.side}`}
                style={callout.dot ? callout.style : { ...callout.style, '--w': '0px', paddingLeft: 0 } as React.CSSProperties}
              >
                {callout.dot && <i />}
                {fill(callout.text)}
                {callout.strong && <b>{callout.strong}</b>}
              </span>
            ))}
          </div>
          <div className="l-ring" aria-hidden="true" />
          <span className="lens-tag" aria-hidden="true">{full ? 'Engineer' : 'Creator'}</span>
        </div>
      </div>
      <figcaption className="lens-bar">
        <div className="seg" role="group" aria-label="Portrait view">
          <button type="button" aria-pressed={!full} onClick={() => showFull(false)}>Creator</button>
          <button type="button" aria-pressed={full} onClick={() => showFull(true)}>Engineer</button>
        </div>
        <div className="plates" role="group" aria-label="Photo">
          {(Object.keys(PLATES) as Plate[]).map((key) => (
            <button
              key={key}
              type="button"
              className="plate"
              aria-pressed={plate === key}
              onClick={() => choosePlate(key)}
            >
              <Image src={PLATES[key].src} alt="" width={34} height={34} />
              {PLATES[key].label}
            </button>
          ))}
        </div>
        <span className="lens-hint" id="lens-hint">{hint}</span>
      </figcaption>
    </figure>
  )
}
