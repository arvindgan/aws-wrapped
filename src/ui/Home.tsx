import { useEffect, useRef, useState } from 'react'
import {
  CirclePlay,
  Check,
  Copy,
  ChevronRight,
  ArrowUpRight,
  Upload,
  Play,
  CircleHelp,
  ShieldCheck,
  ArrowRight,
  Terminal,
  Info,
  Star,
} from 'lucide-react'
import { creator, quickStart } from '../core/author'
import { isHosted, isLocal, year } from './config'
import { Headliner, Mark, SoundToggle, Credit } from './shared'
import type { useSound } from './shared'

export type Panel =
  'how' | 'create' | 'about' | 'file' | 'aws' | 'local' | 'privacy' | 'motion' | 'walkthrough'
export interface HomeProps {
  show: (panel: Panel) => void
  demo: () => void
  sound: ReturnType<typeof useSound>
  still: boolean
  toggleMotion: () => void
  resume?: () => void
}
function QuickLaunch({ guide }: { guide: () => void }) {
  const command = useRef<HTMLElement>(null)
  const [feedback, setFeedback] = useState<'copied' | 'select' | null>(null)
  useEffect(() => {
    if (!feedback) return
    const timer = setTimeout(() => setFeedback(null), 3600)
    return () => clearTimeout(timer)
  }, [feedback])
  async function copy() {
    try {
      await navigator.clipboard.writeText(quickStart)
      setFeedback('copied')
    } catch {
      if (command.current) {
        const range = document.createRange()
        range.selectNodeContents(command.current)
        const selection = window.getSelection()
        selection?.removeAllRanges()
        selection?.addRange(range)
      }
      setFeedback('select')
    }
  }
  return (
    <div className="launch">
      <div className="launch-label">
        <span role="status">
          {feedback === 'select'
            ? 'Copy selected text'
            : feedback === 'copied'
              ? 'Paste in Terminal'
              : 'Run locally'}
        </span>
        <button onClick={guide} aria-haspopup="dialog">
          AWS profile guide <ArrowUpRight size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="launch-terminal">
        <ChevronRight aria-hidden="true" size={20} strokeWidth={3} />
        <code ref={command}>{quickStart}</code>
        <button onClick={copy} aria-label={'Copy ' + quickStart} title="Copy command">
          {feedback === 'copied' ? <Check size={17} /> : <Copy size={17} />}
          <span>{feedback === 'copied' ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </div>
  )
}

export function Home({ show, demo, sound, still, toggleMotion, resume }: HomeProps) {
  return (
    <div className={isHosted ? 'home public-home' : 'home'}>
      <header className="mast frame">
        <Mark />
        <div className="closely">
          {isHosted ? (
            <button
              className="subtle watch-link"
              onClick={() => show('walkthrough')}
              aria-label="Watch walkthrough"
              aria-haspopup="dialog"
            >
              <CirclePlay size={21} aria-hidden="true" />
              <span>Watch walkthrough</span>
            </button>
          ) : (
            <button
              className="subtle start-link"
              onClick={() => show('local')}
              title="How to start AWS Wrapped in Terminal"
              aria-haspopup="dialog"
            >
              <Terminal size={18} aria-hidden="true" />
              <code>npm start</code>
            </button>
          )}
          <button className="subtle how-link" onClick={() => show('how')}>
            <CircleHelp size={18} />
            <span>How it works</span>
          </button>
          <SoundToggle sound={sound} />
        </div>
      </header>
      <main className="hero frame">
        <section className="headline">
          <div className="edition">
            <span className="waveform" aria-hidden="true">
              {[10, 17, 13, 25, 20, 12, 17, 8].map((height, i) => (
                <i key={i} style={{ height }} />
              ))}
            </span>
            {year} RECAP
          </div>
          <h1>
            Your year
            <br />
            in the{' '}
            <span>
              cloud<span className="dot">.</span>
            </span>
          </h1>
          <p>
            Meet your top AWS services, relive the bill spikes, and find your cloud personality.
          </p>
        </section>
        <div className="hero-art">
          <Headliner still={still} decorative={false} />
        </div>
        <div className="actions">
          {isHosted && <QuickLaunch guide={() => show('local')} />}
          {resume ? (
            <div className="action-row">
              <button className="pill primary" onClick={resume}>
                <Play size={18} fill="currentColor" />
                Replay my recap
              </button>
              <button className="pill outline" onClick={() => show('file')}>
                <Upload size={18} />
                Import CSV
              </button>
            </div>
          ) : isLocal ? (
            <div className="action-row">
              <button className="pill primary" onClick={() => show('aws')}>
                Use AWS profile <ArrowRight size={22} />
              </button>
              <button className="pill outline" onClick={demo}>
                <Play size={17} fill="currentColor" />
                Try demo
              </button>
            </div>
          ) : (
            <div className="action-row">
              <button className="pill primary" onClick={demo}>
                <Play size={18} fill="currentColor" />
                Try demo
              </button>
              <button className="pill outline" onClick={() => show('file')}>
                <Upload size={19} />
                Import CSV
              </button>
            </div>
          )}
          {resume ? (
            <button className="quiet" onClick={demo}>
              <Play size={15} />
              Try the demo
            </button>
          ) : isLocal ? (
            <button className="quiet" onClick={() => show('file')}>
              <Upload size={17} />
              Import Cost Explorer CSV <ArrowUpRight size={16} />
            </button>
          ) : !isHosted ? (
            <button className="quiet" onClick={() => show('local')}>
              <Terminal size={18} />
              Run locally with an AWS profile <ArrowUpRight size={16} />
            </button>
          ) : null}
        </div>
      </main>
      <footer className="home-footer frame">
        <button aria-label="Private by design" onClick={() => show('privacy')}>
          <ShieldCheck size={17} />
          <span className="privacy-extra">Private by design</span>
          <span className="privacy-short">Privacy</span>
        </button>
        <Credit />
        <div>
          <button onClick={toggleMotion}>{still ? 'Enable motion' : 'Reduce motion'}</button>
          <button onClick={() => show('about')}>
            <Info size={17} />
            About
          </button>
          <a
            className="repo-link"
            href={creator.repository}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Star size={16} aria-hidden="true" /> GitHub
          </a>
        </div>
      </footer>
    </div>
  )
}
