'use client'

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
    <section className="site-width page-intro">
      <div className="max-w-6xl mx-auto">
        <div className="eyebrow inline-flex items-center gap-2">
          <span className="inline-block h-[7px] w-[7px] rounded-full bg-green-500" />
          Resume · {PROFILE.status}
        </div>

        <h1 className="page-title mt-4">
          {PROFILE.name}
        </h1>
        <p className="mt-3.5 font-display font-semibold tracking-[-0.01em] text-xl sm:text-2xl text-gray-900 dark:text-white">
          {PROFILE.title}
        </p>
        <p className="mt-2.5 text-[1.05rem] text-gray-700 dark:text-gray-300 max-w-2xl">{PROFILE.tagline}</p>

        <ul className="mt-6 flex flex-wrap gap-1.5">
          {PROFILE.skills.map((skill) => (
            <li key={skill} className="chip">
              {skill}
            </li>
          ))}
        </ul>

        <div className="mt-8 flex flex-wrap gap-3">
          <button onClick={onAskAI} className="btn-flat btn-flat-primary">
            Ask AI about me
          </button>
          <a href="#fit-check" className="btn-flat btn-flat-ghost">
            Check job fit
          </a>
        </div>
      </div>
    </section>
  )
}
