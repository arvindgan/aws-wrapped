import { useEffect, useState } from 'react'
import { config, year, isLocal, isHosted } from './config'
import { createDemoReport } from '../core/demo'
import type { Report } from '../core/types'
import { Story } from './Story'
import { HomePanel } from './Panels'
import { Home, type Panel } from './Home'
import { useSound } from './shared'

// Public shortcuts only choose a screen. They never carry a report, list local
// profiles or authorize any queries.
const entry = isHosted ? location.hash : ''

export function App() {
  const sound = useSound()
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [report, setReport] = useState<Report | undefined>(
    () => config.report ?? (config.demo || entry === '#demo' ? createDemoReport(year) : undefined),
  )
  const [panel, setPanel] = useState<Panel | undefined>(() =>
    isLocal && (config.profile || config.regions) && !report
      ? 'aws'
      : entry === '#csv'
        ? 'file'
        : entry === '#local'
          ? 'local'
          : entry === '#walkthrough'
            ? 'walkthrough'
            : undefined,
  )
  useEffect(() => {
    if (['#demo', '#csv', '#local', '#walkthrough'].includes(entry)) {
      history.replaceState(null, '', location.pathname + location.search)
    }
  }, [])
  // Don't layer the story soundtrack over the instructional film.
  const show = (target: Panel) => {
    if (target === 'walkthrough' && sound.on) void sound.toggle()
    setPanel(target)
  }
  const open = (data: Report) => {
    setReport(data)
    setPanel(undefined)
  }
  const demo = () => open(createDemoReport(year))
  const toggleMotion = () => setStill((value) => !value)
  useEffect(() => {
    document.title = report
      ? 'AWS Wrapped · ' + report.year
      : 'AWS Wrapped · Your year in the cloud'
    window.scrollTo(0, 0)
  }, [report])
  const home = () => {
    setReport(undefined)
    setPanel(undefined)
  }
  return (
    <div className={still ? 'still' : 'motion'}>
      {report ? (
        <Story
          report={report}
          exit={home}
          create={() => {
            setReport(undefined)
            setPanel('create')
          }}
          sound={sound}
          still={still}
          toggleMotion={toggleMotion}
        />
      ) : (
        <Home
          show={show}
          demo={demo}
          sound={sound}
          still={still}
          toggleMotion={toggleMotion}
          resume={config.report ? () => open(config.report!) : undefined}
        />
      )}
      {panel && (
        <HomePanel
          key={panel}
          panel={panel}
          close={() => setPanel(undefined)}
          show={show}
          demo={demo}
          open={open}
        />
      )}
      {sound.error && (
        <div className="toast" role="status">
          Playback failed. Try sound again.
        </div>
      )}
    </div>
  )
}
