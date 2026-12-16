import TrackedLink from './TrackedLink'
import s from './Home.module.css'

export default function HomeHeader() {
  return (
    <header className={s.paper} id="top">
      <a className={s.skip} href="#main">Skip to content</a>
      <div className={`${s.wrap} ${s.header}`}>
        <a className={s.monogram} href="#top" aria-label="Tarek Alaaddin, home">
          T<span>A</span>
        </a>
        <nav aria-label="Main">
          <a href="#writing">Writing</a>
          <a href="#apps">Apps</a>
          <TrackedLink href="/resume" event="resume_click_nav">Résumé</TrackedLink>
          <TrackedLink href="/contact" event="contact_click_nav">Contact</TrackedLink>
        </nav>
      </div>
    </header>
  )
}
