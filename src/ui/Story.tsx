import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, TouchEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChartNoAxesColumn,
  Check,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Info,
  Pause,
  Play,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react'
import { analyze, compact, integer, money, pct, period, type Insights } from '../core/insights'
import { buildScenes, paint, quizOptions, type Scene } from '../core/stories'
import type { Report } from '../core/types'
import { Headliner, Mark, Modal, SoundToggle, Credit, type useSound } from './shared'
import { artwork } from './graphics'
import { savePrivateReport } from './config'
import { SharePanel } from './SharePanel'
import './story.css'
import { Welcome } from './Welcome'

type StoryProps = {
  report: Report
  exit: () => void
  create: () => void
  sound: ReturnType<typeof useSound>
  still: boolean
  toggleMotion: () => void
}

function AnimatedTitle({ scene, still }: { scene: Scene; still: boolean }) {
  const output = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = output.current
    const value = scene.count
    if (!el || value === undefined || still || value < 2) return
    let handle = 0
    const start = performance.now()
    function update(now: number) {
      if (!el || value === undefined) return
      const t = Math.min(1, Math.max(0, (now - start) / 820))
      const v = Math.round(value * (1 - Math.pow(1 - t, 3)))
      el.textContent = t === 1 ? scene.title : scene.id === 'lambda' ? compact(v) : integer(v)
      if (t < 1) handle = requestAnimationFrame(update)
    }
    handle = requestAnimationFrame(update)
    return () => {
      cancelAnimationFrame(handle)
      el.textContent = scene.title
    }
  }, [scene.id, scene.title, scene.count, still])
  const longest = Math.max(...scene.title.split(' ').map((w) => w.length))
  const size =
    scene.title.length <= 5
      ? 'huge'
      : scene.title.length > 20 || longest > 12
        ? 'smaller'
        : longest >= 9
          ? 'mid'
          : 'normal'
  return (
    <h1 className={'stat ' + size} aria-label={scene.title}>
      <span ref={output} aria-hidden="true">
        {scene.title}
      </span>
    </h1>
  )
}

function Ranking({ data, visible }: { data: Insights; visible: boolean }) {
  return (
    <ol className="rank-list" aria-label="Top services by cost">
      {data.services.slice(0, 5).map((service, i) => (
        <li
          key={service.name}
          style={
            {
              '--n': i,
              '--fraction': Math.max(1, (100 * service.value) / data.top.value) + '%',
            } as CSSProperties
          }
        >
          <span className="rank-index">0{i + 1}</span>
          <span className="rank-name">{service.name}</span>
          <span className="rank-value">
            {visible
              ? money(service.value, data.report.currency, true)
              : pct(service.value / data.serviceBase)}
          </span>
          <span className="rank-track">
            <b />
          </span>
        </li>
      ))}
    </ol>
  )
}
function Chart({
  data,
  visible,
  onExplore,
}: {
  data: Insights
  visible: boolean
  onExplore: () => void
}) {
  const [month, setMonth] = useState(data.peakMonth?.index || 0)
  const current = data.allMonths[month]
  const high = Math.max(0, ...data.months.map((m) => m.value))
  const low = Math.min(0, ...data.months.map((m) => m.value))
  const diff = high - low || 1
  const base = high === 0 && low === 0 ? 0 : (-low / diff) * 100
  const positive = data.months.reduce((s, m) => s + Math.max(0, m.value), 0)
  const label = (value: number) =>
    visible
      ? money(value, data.report.currency, true)
      : value < 0
        ? 'Net credit'
        : value === 0
          ? 'Net zero'
          : pct(value / positive) + ' of positive months'
  return (
    <div className="chart">
      <div className="chart-focus" aria-live="polite">
        <span>{current.name}</span>
        <strong>{label(current.value)}</strong>
      </div>
      <div className="chart-bars" style={{ '--base': base + '%' } as CSSProperties}>
        {data.allMonths.map((m, i) => (
          <button
            key={m.name}
            className={
              (m.active ? 'bar' : 'bar absent') +
              (m.index === month ? ' selected' : '') +
              (m.value < 0 ? ' negative' : '') +
              (m.value === 0 ? ' zero' : '')
            }
            aria-label={m.name + ' · ' + (m.active ? label(m.value) : 'No data')}
            aria-pressed={m.index === month}
            disabled={!m.active}
            onClick={() => {
              onExplore()
              setMonth(m.index)
            }}
            onFocus={onExplore}
            style={
              {
                '--amount': Math.max(1, (Math.abs(m.value) / diff) * 100) + '%',
                '--n': i,
              } as CSSProperties
            }
          >
            <span>
              <i />
            </span>
            <small>{m.name[0]}</small>
          </button>
        ))}
      </div>
    </div>
  )
}

function DetailPanel({
  data,
  close,
  toggleMotion,
  still,
  visible,
  toggleCosts,
}: {
  data: Insights
  close: () => void
  toggleMotion: () => void
  still: boolean
  visible: boolean
  toggleCosts: () => void
}) {
  const { report } = data
  const activity = report.activity
  const [confirm, setConfirm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  return (
    <Modal
      title="Behind the numbers"
      close={close}
      label={sourceLabels[report.source] + ' · ' + period(report)}
    >
      <p>
        {report.source === 'demo'
          ? 'All numbers are fictional. They illustrate a full calendar year.'
          : report.source === 'csv'
            ? 'This recap reflects the dates and filters in your imported file.'
            : 'Collected using the selected AWS session.'}
      </p>
      {data.hasCosts && (
        <>
          <div className="detail-total">
            <div>
              <small>
                {report.metric} · {report.currency}
              </small>
              <strong>{visible ? money(data.total, report.currency) : 'Amounts hidden'}</strong>
            </div>
            <button
              className="icon-button"
              onClick={toggleCosts}
              aria-label={visible ? 'Hide costs' : 'Show costs'}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
          <p className="detail-help">
            The net total includes credits and adjustments. Rankings use recognized services with
            positive net costs. Tax, credits, support plans and unclassified charges stay out of the
            rankings.
          </p>
          <details>
            <summary>Service totals ({data.costs.length})</summary>
            <ul className="numbers-list">
              {data.costs.map((c) => (
                <li key={c.name}>
                  <span>{c.name}</span>
                  <b>
                    {visible
                      ? money(c.value, report.currency)
                      : data.services.some((s) => s.name === c.name)
                        ? pct(c.value / data.serviceBase)
                        : '—'}
                  </b>
                </li>
              ))}
            </ul>
          </details>
          <details>
            <summary>Monthly totals ({data.months.length})</summary>
            {visible ? (
              <ul className="numbers-list">
                {data.months.map((m) => (
                  <li key={m.name}>
                    <span>{m.name}</span>
                    <b>{money(m.value, report.currency)}</b>
                  </li>
                ))}
              </ul>
            ) : (
              <button className="text-link" onClick={toggleCosts}>
                Show costs <Eye size={16} />
              </button>
            )}
          </details>
        </>
      )}
      {activity && (
        <details>
          <summary>Activity coverage</summary>
          <ul className="notes">
            <li>
              Lambda metrics, {activity.start} to {activity.end} UTC.{' '}
              {activity.regions.length
                ? 'Queried regions include ' + activity.regions.join(', ') + '.'
                : 'No regions returned data.'}
            </li>
            {activity.lambdaInvocations !== undefined && (
              <li>{integer(activity.lambdaInvocations)} invocations</li>
            )}
            {activity.lambdaErrors !== undefined && (
              <li>{integer(activity.lambdaErrors)} errors</li>
            )}
            {activity.trail && (
              <li>
                CloudTrail management writes from {activity.trail.start} to {activity.trail.end}{' '}
                UTC. Up to 200 events per region.{' '}
                {activity.trail.truncated ? 'Only a partial sample was available.' : ''}
              </li>
            )}
          </ul>
        </details>
      )}
      {report.warnings.length > 0 && (
        <details>
          <summary>Data notes ({report.warnings.length})</summary>
          <ul className="notes">
            {report.warnings.map((warning, i) => (
              <li key={i}>{warning}</li>
            ))}
          </ul>
        </details>
      )}
      <label className="tick">
        <input type="checkbox" checked={still} onChange={toggleMotion} />
        Reduce motion and stop autoplay
      </label>
      <details>
        <summary>Playback controls</summary>
        <p className="detail-help">
          Swipe or use the left and right arrow keys. Space pauses playback. Home and End jump to
          the first and last cards. Press Esc to exit.
        </p>
      </details>
      {confirm ? (
        <div>
          <p className="fine">
            <Info size={17} />
            This private file contains the full recap, including costs. Use a share card for social
            posts.
          </p>
          <button
            className="pill primary stretch"
            disabled={saving}
            onClick={async () => {
              setSaving(true)
              try {
                await savePrivateReport(data.report)
                setConfirm(false)
              } catch {
                setError('Could not save the report. Check your connection to the local app.')
              } finally {
                setSaving(false)
              }
            }}
          >
            Save private HTML <Download size={17} />
          </button>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
        </div>
      ) : (
        <button className="pill outline stretch" onClick={() => setConfirm(true)}>
          <Download size={17} />
          Save offline recap
        </button>
      )}
    </Modal>
  )
}
// Motion stays decorative. All information is in the text and charts.
function Celebration() {
  const colors = [paint.iris, paint.lime, paint.pool, paint.pop, paint.milk, paint.melon]
  return (
    <div aria-hidden="true" className="celebration">
      {Array.from({ length: 30 }, (_, i) => (
        <i
          key={i}
          style={
            {
              '--x': (i % 2 === 0 ? 1 : -1) * (4 + ((i * 17) % 38)) + 'vw',
              '--y': -(18 + ((i * 13) % 52)) + 'svh',
              '--wait': ((i * 53) % 365) + 'ms',
              '--speed': 1200 + ((i * 31) % 620) + 'ms',
              '--spin': (i % 2 === 0 ? 1 : -1) * (260 + ((i * 91) % 540)) + 'deg',
              background: colors[i % colors.length],
            } as CSSProperties
          }
        />
      ))}
    </div>
  )
}

const sourceLabels = { demo: 'Demo', aws: 'AWS', csv: 'CSV' }
// The opening chapter is part of playback only. It never becomes a data or share card.
const welcome = { id: 'welcome', label: 'Welcome', tone: 'midnight' } as const
export function Story({ report, exit, create, sound, still, toggleMotion }: StoryProps) {
  const data = useMemo(() => analyze(report), [report])
  const [visible, setVisible] = useState(report.source === 'demo')
  const cards = useMemo(() => [welcome, ...buildScenes(data, visible)], [data, visible])
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState('')
  const [paused, setPaused] = useState(still)
  const [hidden, setHidden] = useState(document.hidden)
  const [panel, setPanel] = useState<'share' | 'detail' | null>(null)
  const [holding, setHolding] = useState(false)
  const scene = cards[index]
  const atEnd = index === cards.length - 1
  const quiz = scene.id === 'guess'
  const running = !atEnd && !quiz && !paused && !panel && !hidden && !holding
  const active = useRef<HTMLSpanElement | null>(null)
  const live = useRef<HTMLDivElement | null>(null)
  const timeSpent = useRef(0)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const slideTime =
    scene.id === 'welcome' ? 5_000 : scene.id === 'top' || scene.id === 'spend' ? 11_000 : 8_000
  const next = () => setIndex((i) => Math.min(i + 1, cards.length - 1))
  const previous = () => {
    if (index) setIndex(index - 1)
    else exit()
  }
  const replay = () => {
    setPicked('')
    setIndex(0)
    setPaused(still)
  }
  const changeMotion = () => {
    setPaused(true)
    toggleMotion()
  }
  const toggleCosts = () => setVisible((v) => !v)
  const close = () => setPanel(null)
  const [direction, setDirection] = useState(1)
  function move(i: number) {
    if (i === index) return
    setDirection(i < index ? -1 : 1)
    setIndex(i)
  }
  function advance() {
    setDirection(1)
    next()
  }
  function back() {
    setDirection(-1)
    previous()
  }
  function touchStart(e: TouchEvent) {
    if (e.touches.length !== 1 || panel) return
    const { clientX: x, clientY: y } = e.touches[0]
    touch.current = { x, y }
    setHolding(true)
  }
  function touchEnd(e: TouchEvent) {
    setHolding(false)
    const point = touch.current
    touch.current = null
    if (!point || panel || !e.changedTouches[0]) return
    const dx = e.changedTouches[0].clientX - point.x,
      dy = e.changedTouches[0].clientY - point.y
    if (Math.abs(dx) > Math.max(42, 1.35 * Math.abs(dy))) {
      if (dx < 0 && !atEnd) advance()
      if (dx > 0 && index > 0) back()
    }
  }
  useEffect(() => {
    const onVisibility = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])
  useLayoutEffect(() => {
    if (quiz) setPicked('')
    timeSpent.current = 0
    if (active.current)
      active.current.style.transform = 'scaleX(' + (atEnd || quiz ? 1 : 0.045) + ')'
    window.scrollTo({ top: 0, behavior: 'instant' })
    live.current?.focus({ preventScroll: true })
  }, [index, quiz, atEnd])
  useEffect(() => {
    if (!running) return
    let raf = 0,
      before = performance.now()
    const update = (now: number) => {
      timeSpent.current += Math.max(0, Math.min(250, now - before))
      before = now
      const fraction = Math.min(1, timeSpent.current / slideTime)
      if (active.current) active.current.style.transform = 'scaleX(' + fraction + ')'
      if (fraction >= 1) {
        setDirection(1)
        setIndex((i) => Math.min(i + 1, cards.length - 1))
      } else raf = requestAnimationFrame(update)
    }
    raf = requestAnimationFrame(update)
    return () => cancelAnimationFrame(raf)
  }, [running, slideTime, index, cards.length])
  useEffect(() => {
    if (panel) return
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      if (e.key === 'ArrowRight') advance()
      else if (e.key === 'ArrowLeft') {
        if (index > 0) back()
      } else if (e.key === 'Home') move(0)
      else if (e.key === 'End') move(cards.length - 1)
      else if (e.key === 'Escape') exit()
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) {
        if (!quiz && !atEnd) setPaused((p) => !p)
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const picture = scene.id === 'welcome' ? undefined : artwork(scene.id, !still)
  const note =
    scene.id === 'top' && picked
      ? picked === data.top?.name
        ? 'You called it!'
        : 'Plot twist!'
      : ''
  return (
    <main
      className={'story tone-' + scene.tone + ' scene-' + scene.id}
      style={{ '--wash': paint[scene.tone] } as CSSProperties}
    >
      {!still &&
        (scene.id === 'welcome' || atEnd || (scene.id === 'top' && picked === data.top?.name)) && (
          <Celebration key={scene.id} />
        )}
      <header className="story-head story-frame">
        <nav className="seek" aria-label="Recap chapters">
          {cards.map((c, i) => (
            <button
              key={c.id}
              className={i < index ? 'played' : i === index ? 'current' : ''}
              onClick={() => move(i)}
              title={c.label}
              aria-current={i === index ? 'step' : undefined}
              aria-label={'Go to ' + c.label}
            >
              <span>
                <i key={i === index ? 1 : 0} ref={i === index ? active : null} />
              </span>
            </button>
          ))}
        </nav>
        <div className="toolbar">
          <div className="source">
            <button onClick={exit} aria-label="AWS Wrapped home">
              <Mark color={scene.tone === 'midnight' ? undefined : paint[scene.tone]} />
            </button>
            <span className="source-text">
              {sourceLabels[report.source]} <b>·</b> {period(report)}
            </span>
          </div>
          <div className="tools">
            {data.hasCosts && (
              <button
                className="plain-icon"
                aria-label={visible ? 'Hide costs' : 'Show costs'}
                title={visible ? 'Hide costs' : 'Show costs'}
                onClick={toggleCosts}
              >
                {visible ? <Eye size={21} /> : <EyeOff size={21} />}
              </button>
            )}
            <SoundToggle sound={sound} short />
            {!atEnd && !quiz && (
              <button
                className="plain-icon"
                aria-label={paused ? 'Play story' : 'Pause story'}
                title={paused ? 'Play story' : 'Pause story'}
                onClick={() => setPaused(!paused)}
              >
                {paused ? (
                  <Play fill="currentColor" size={18} />
                ) : (
                  <Pause fill="currentColor" size={18} />
                )}
              </button>
            )}
            <button
              className="plain-icon"
              aria-label="Exit story"
              title="Exit story"
              onClick={exit}
            >
              <X size={24} />
            </button>
          </div>
        </div>
      </header>

      <div
        className="stage story-frame"
        ref={live}
        tabIndex={-1}
        onTouchStart={touchStart}
        onTouchEnd={touchEnd}
        onTouchCancel={() => {
          touch.current = null
          setHolding(false)
        }}
      >
        {scene.id === 'welcome' ? (
          <Welcome year={report.year} advance={advance} />
        ) : (
          <div
            className={'scene-content ' + (direction < 0 ? 'reverse' : '')}
            key={index}
            aria-live="polite"
            aria-atomic="true"
            data-scene={scene.id}
            data-long-names={
              data.services.slice(0, 5).some((service) => service.name.length > 12) || undefined
            }
          >
            <section className="stage-copy">
              <div className="scene-kicker">
                <span className="star-icon" aria-hidden="true">
                  ✦
                </span>
                {scene.label}
              </div>
              {note && <b className="answer">{note}</b>}
              <AnimatedTitle scene={scene} still={still} />
              {scene.line && <h2>{scene.line}</h2>}
              <p>{scene.body}</p>
              {scene.note && <div className="scene-note">{scene.note}</div>}
              {atEnd && (
                <button className="pill primary share-cta" onClick={() => setPanel('share')}>
                  <Share2 size={20} />
                  Get my share card
                </button>
              )}
              {atEnd && (
                <div className="story-credit">
                  <Credit />
                </div>
              )}
            </section>
            <section className="stage-visual" aria-label={quiz ? 'Choose a service' : undefined}>
              {picture && <img alt="" width="600" height="580" src={picture} draggable="false" />}
              {quiz && (
                <div className="guess-list">
                  {quizOptions(data).map((name, i) => (
                    <button
                      key={name}
                      style={{ '--n': i } as CSSProperties}
                      onClick={() => {
                        setPicked(name)
                        advance()
                      }}
                    >
                      <span>{'ABC'[i]}</span>
                      <strong>{name}</strong>
                      <ArrowRight size={27} />
                    </button>
                  ))}
                </div>
              )}
              {scene.id === 'top' && <Ranking data={data} visible={visible} />}
              {scene.id === 'spend' && (
                <Chart data={data} visible={visible} onExplore={() => setPaused(true)} />
              )}
              {atEnd && <Headliner still={still} />}
            </section>
          </div>
        )}
      </div>

      <footer className="story-bottom story-frame">
        <button className="flat" onClick={() => setPanel('detail')} aria-label="View details">
          <ChartNoAxesColumn size={19} />
          <span>Details</span>
          {report.warnings.length > 0 && <i className="note-badge" title="Includes data notes" />}
        </button>
        <div className="player">
          <button
            className="circle"
            aria-label={index === 0 ? 'Back to home' : 'Previous card'}
            title="Back"
            onClick={back}
          >
            <ArrowLeft />
          </button>
          <span>
            {String(index + 1).padStart(2, '0')} <b>/</b> {String(cards.length).padStart(2, '0')}
          </span>
          {atEnd ? (
            <button className="circle filled" aria-label="Replay" title="Replay" onClick={replay}>
              <RotateCcw size={21} />
            </button>
          ) : (
            <button
              className="circle filled"
              aria-label={quiz ? 'Reveal answer' : 'Next card'}
              title={quiz ? 'Reveal answer' : 'Next'}
              onClick={advance}
            >
              <ArrowRight />
            </button>
          )}
        </div>
        {atEnd && report.source === 'demo' ? (
          <button className="flat last try-yours" onClick={create}>
            Try yours <ChevronRight size={17} />
          </button>
        ) : atEnd ? (
          <button className="flat last" onClick={exit}>
            <Check size={19} />
            Done
          </button>
        ) : quiz ? (
          <button className="flat last" onClick={advance}>
            Reveal <ChevronRight size={18} />
          </button>
        ) : (
          <button className="flat last" onClick={() => setPanel('share')} aria-label="Share card">
            <Share2 size={18} />
            <span>Share</span>
          </button>
        )}
      </footer>
      {panel === 'detail' && (
        <DetailPanel
          data={data}
          close={close}
          toggleMotion={changeMotion}
          still={still}
          visible={visible}
          toggleCosts={toggleCosts}
        />
      )}
      {panel === 'share' && (
        <SharePanel
          data={data}
          sceneId={scene.id === 'welcome' ? 'personality' : scene.id}
          close={close}
        />
      )}
    </main>
  )
}
