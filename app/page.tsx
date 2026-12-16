import LandingHero from '@/components/home/LandingHero'
import BlogPostsSection from '@/components/home/BlogPostsSection'
import AppsGrid from '@/components/home/AppsGrid'
import s from '@/components/home/Home.module.css'

export default function Home() {
  return (
    <div className={s.paper}>
      <div className="site-width">
        <LandingHero />
        <BlogPostsSection />
        <AppsGrid />
      </div>
    </div>
  )
}
