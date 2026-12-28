import { useEffect, useState } from 'react'
import { config, year, isLocal } from './config'
import { createDemoReport } from '../core/demo'
import type { Report } from '../core/types'
import { Story } from './Story'
import { HomePanel } from './Panels'
import { Home, type Panel } from './Home'
import { useSound } from './shared'

export function App() {
  const sound = useSound()
  const [still, setStill] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [report, setReport] = useState<Report | undefined>(
    () => config.report ?? (config.demo ? createDemoReport(year) : undefined),
  )
  const [panel, setPanel] = useState<Panel | undefined>(() =>
    isLocal && (config.profile || config.regions) && !report ? 'aws' : undefined,
  )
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
          sound={sound}
          still={still}
          toggleMotion={toggleMotion}
        />
      ) : (
        <Home
          show={setPanel}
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
          show={setPanel}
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
