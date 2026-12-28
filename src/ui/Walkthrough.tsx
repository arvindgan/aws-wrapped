import { useRef, useState } from 'react'
import { ArrowUpRight, Check, Download, Link2 } from 'lucide-react'
import { creator } from '../core/author'
import type { Panel } from './Home'
import { Modal } from './shared'
import './walkthrough.css'

const chapters = [
  [0, 'Overview'],
  [4, 'Terminal'],
  [13, 'AWS profile'],
  [25, 'Your recap'],
  [30, 'Sharing'],
] as const

const url = creator.site + '/#walkthrough'

export function Walkthrough({ close, show }: { close: () => void; show: (panel: Panel) => void }) {
  const player = useRef<HTMLVideoElement>(null)
  const [chapter, setChapter] = useState(0)
  const [failed, setFailed] = useState(false)
  const [copied, setCopied] = useState<'ok' | 'manual'>()
  // A link opened from social media should wait for the visitor to press play.
  const [start] = useState(
    () =>
      !!navigator.userActivation?.isActive &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches,
  )
  const seek = (second: number) => {
    const video = player.current
    if (video) {
      video.currentTime = second
      void video.play().catch(() => video.focus())
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied('ok')
    } catch {
      setCopied('manual')
    }
  }
  return (
    <Modal title="Make your AWS Wrapped" label="40-second walkthrough" close={close} wide>
      <div className="walkthrough">
        {failed ? (
          <p role="alert">
            This browser couldn’t play the video. Download the MP4 or open the AWS profile guide for
            written steps.
          </p>
        ) : (
          <>
            <video
              ref={player}
              aria-label="Using an AWS profile and sharing a recap with example data"
              controls
              playsInline
              autoPlay={start}
              poster="./walkthrough.jpg"
              preload="metadata"
              src="./walkthrough.mp4"
              onTimeUpdate={(event) => {
                const time = event.currentTarget.currentTime
                setChapter(chapters.filter(([at]) => at <= time).length - 1)
              }}
              onError={() => setFailed(true)}
            >
              <track kind="captions" label="English" srcLang="en" src="./walkthrough.vtt" default />
            </video>
            <nav className="walk-chapters" aria-label="Walkthrough chapters">
              {chapters.map(([time, name], i) => (
                <button
                  key={name}
                  aria-current={chapter === i ? 'step' : undefined}
                  onClick={() => seek(time)}
                >
                  <span>0:{String(time).padStart(2, '0')}</span>
                  {name}
                </button>
              ))}
            </nav>
          </>
        )}
        <div className="walk-footer">
          <button className="text-link" onClick={() => show('local')}>
            AWS profile guide <ArrowUpRight size={17} />
          </button>
          <button className="text-link" onClick={copy}>
            {copied === 'ok' ? <Check size={16} /> : <Link2 size={16} />}
            <span aria-live="polite">{copied === 'ok' ? 'Link copied' : 'Copy video link'}</span>
          </button>
          <a className="text-link" download="AWS-Wrapped-walkthrough.mp4" href="./walkthrough.mp4">
            <Download size={16} /> Download MP4
          </a>
        </div>
        {copied === 'manual' && (
          <input
            className="walk-url"
            aria-label="Walkthrough link"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
    </Modal>
  )
}
