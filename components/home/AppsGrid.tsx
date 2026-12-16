import Image from 'next/image'
import Link from 'next/link'
import { apps } from '@/data/apps'
import Arrow from './Arrow'
import s from './Home.module.css'

const descriptions: Record<string, string> = {
  taskitos: 'Turn spoken tasks into reminders.',
  expandnote: 'Capture notes by voice or email.',
  saycopy: 'Transcribe and translate speech.',
}

export default function AppsGrid() {
  return (
    <section id="apps" className={s.collection} aria-labelledby="apps-title">
      <div className={s.heading}>
        <h2 id="apps-title">Selected apps</h2>
        <Link href="/products">All apps <Arrow /></Link>
      </div>
      <ul className={s.apps}>
        {apps.filter(app => descriptions[app.id]).map(({ id, name, url }) => (
          <li key={id}>
            <a href={url} target="_blank" rel="noopener noreferrer">
              <Image src={`/images/products/${id}-icon.png`} alt="" width={34} height={34} unoptimized />
              <b>{name}</b>
              <span>{descriptions[id]}</span>
              <Arrow />
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
