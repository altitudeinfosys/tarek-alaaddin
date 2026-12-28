import QuickSignup, { type SignupSource } from './newsletter/QuickSignup'
import { YOUTUBE_CHANNELS, subscribeUrl } from '@/lib/youtube-channels'

// The two subscriptions side by side, so nobody mistakes one for the other:
// the email form stays on this site, the YouTube buttons open youtube.com.
export default function TwoWays({ source }: { source: SignupSource }) {
  return (
    <div className="ways">
      <div className="way way-mail">
        <span className="mono"><span className="way-n">1</span>Email newsletter</span>
        <h3>Every new post, in your inbox.</h3>
        <p>AI engineering, automation, and productivity — no digests, no filler. Free.</p>
        <QuickSignup
          source={source}
          flat
          consent="By subscribing, you agree to receive emails from me. Unsubscribe anytime."
        />
      </div>
      <div className="way way-yt">
        <span className="mono"><span className="way-n">2</span>YouTube</span>
        <h3>New videos, on YouTube.</h3>
        <p>Subscribe on youtube.com with your YouTube account. Two channels — pick one or both.</p>
        <div className="btn-row">
          <a className="btn btn-hot ext" href={subscribeUrl(YOUTUBE_CHANNELS.ai)} target="_blank" rel="noopener noreferrer">
            <span className="play-ico" aria-hidden="true" />
            AI channel<span className="sr-only">: subscribe on YouTube</span>
          </a>
          <a className="btn btn-blue ext" href={subscribeUrl(YOUTUBE_CHANNELS.selfDevelopment)} target="_blank" rel="noopener noreferrer">
            <span className="play-ico" aria-hidden="true" />
            Unfiltered<span className="sr-only">: subscribe on YouTube</span>
          </a>
        </div>
        <p className="consent">Opens YouTube. Separate from the email list.</p>
      </div>
    </div>
  )
}
