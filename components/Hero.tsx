'use client'

import Image from 'next/image'
import Link from 'next/link'

interface HeroProps {
  onAskAI: () => void
}

const PROFILE = {
  name: 'Tarek Alaaddin',
  title: 'Senior Programmer Analyst / Technical Lead',
  tagline: '20+ years building large-scale, mission-critical systems in Java/Spring, React, and cloud',
  status: 'Open to opportunities',
  skills: ['Java', 'Spring Boot', 'React', 'Azure', 'AI/Vibe Coding', 'Team Leadership'],
}

export default function Hero({ onAskAI }: HeroProps) {
  return (
    <section className="wrap" style={{ paddingTop: 'clamp(30px,5vw,60px)' }}>
      <div className="res-hero">
        <div style={{ paddingBottom: 'clamp(20px,4vw,46px)' }}>
          <span className="status-pill">
            <i aria-hidden="true" />
            Resume · {PROFILE.status}
          </span>

          <h1 className="h-page" style={{ marginTop: 18 }}>{PROFILE.name}</h1>
          <p className="h3" style={{ marginTop: 14 }}>{PROFILE.title}</p>
          <p className="lede" style={{ marginTop: 12 }}>{PROFILE.tagline}</p>

          <ul className="chips" style={{ marginTop: 18 }}>
            {PROFILE.skills.map((skill) => (
              <li key={skill} className="chip">
                {skill}
              </li>
            ))}
          </ul>

          <div className="btn-row">
            <a href="#fit-check" className="btn btn-ink">
              Check job fit
            </a>
            <button type="button" onClick={onAskAI} className="btn">
              Ask AI about me
            </button>
            <Link href="/contact" className="btn">
              Contact
            </Link>
          </div>
        </div>
        <div className="res-photo">
          <Image
            src="/images/tarek-cutout.png"
            alt="Tarek Alaaddin, smiling, in a grey vest and striped tie"
            width={1000}
            height={959}
            sizes="(max-width: 820px) 340px, 440px"
            priority
          />
        </div>
      </div>
    </section>
  )
}
