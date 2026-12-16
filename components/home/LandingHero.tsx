import Image from 'next/image'
import InlineSignup from './InlineSignup'
import s from './Home.module.css'

export default function LandingHero() {
  return (
    <>
      <div className={s.intro}>
        <h1>Tarek Alaaddin</h1>
        <div className={s.portrait}>
          <Image src="/images/tarek-cutout.png" alt="Tarek Alaaddin" width={190} height={182} priority />
        </div>
        <p>
          I’m a software engineer in Round&nbsp;Rock,&nbsp;Texas. I build apps and write about the decisions behind them.
        </p>
      </div>
      <section className={s.signup} aria-labelledby="invitation">
        <h2 id="invitation">Practical notes on building with AI.</h2>
        <InlineSignup />
      </section>
    </>
  )
}
