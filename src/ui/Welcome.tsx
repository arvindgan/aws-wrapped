import { ArrowRight } from 'lucide-react'
import { artwork } from './graphics'
import './welcome.css'

function Streamers() {
  return (
    <svg
      className="welcome-lines"
      viewBox="0 0 1440 820"
      preserveAspectRatio="none"
      aria-hidden="true"
      fill="none"
    >
      {Array.from({ length: 18 }, (_, i) => (
        <path
          key={i}
          stroke="currentColor"
          strokeWidth={1.8}
          d={`M-100 ${400 + i * 23} C 350 ${450 - i * 38} 490 ${1140 - i * 35} 1050 ${506 - i * 8} S 1360 ${420 + i * 32} 1660 ${135 + i * 32}`}
        />
      ))}
    </svg>
  )
}

export function Welcome({ year, advance }: { year: number; advance: () => void }) {
  return (
    <section data-scene="welcome" className="welcome" aria-live="polite" aria-atomic="true">
      <div aria-hidden="true" className="welcome-art">
        <Streamers />
        <div className="welcome-record">
          <img src={artwork('intro')} alt="" draggable="false" width="600" height="580" />
        </div>
        <div className="welcome-tape">
          <img src={artwork('streak')} alt="" draggable="false" width="600" height="580" />
        </div>
        {Array.from({ length: 6 }, (_, i) => (
          <i className={'spark spark-' + i} key={i} />
        ))}
      </div>
      <h1 className="welcome-type">
        <span className="welcome-overline">Welcome to your </span>
        <span className="welcome-aws">
          AWS{' '}
          <span className="welcome-year" aria-hidden="true">
            {year}
          </span>
        </span>
        <span className="welcome-word">
          Wrapped
          <svg aria-hidden="true" viewBox="0 0 340 67" fill="none">
            <path
              d="M5 56 Q117 11 309 7 Q359 6 298 18 L172 51"
              pathLength="1"
              stroke="currentColor"
              strokeWidth="10"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      </h1>
      <button className="pill primary welcome-start" onClick={advance}>
        Start my Wrapped <ArrowRight size={22} strokeWidth={2.5} />
      </button>
    </section>
  )
}
