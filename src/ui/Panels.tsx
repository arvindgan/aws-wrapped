import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, DragEvent } from 'react'
import {
  ArrowRight,
  Check,
  ChevronDown,
  Cloud,
  Copy,
  Download,
  FileSpreadsheet,
  FileUp,
  FolderOpen,
  Info,
  LoaderCircle,
  LockKeyhole,
  Play,
  ShieldCheck,
  X,
} from 'lucide-react'
import example from '../../examples/example-monthly.csv'
import { creator, quickStart } from '../core/author'
import { parseCostCsv, availableCsvYears, MAX_CSV_BYTES } from '../core/csv'
import { period } from '../core/insights'
import { parseSavedReport, validateReport } from '../core/validate-report'
import type { Report } from '../core/types'
import { isLocal, config, year, thisYear, localApi, download } from './config'
import { Credit, Modal } from './shared'
import type { Panel } from './Home'
import { Walkthrough } from './Walkthrough'
import './panels.css'

type Actions = {
  close: () => void
  show: (panel: Panel) => void
  demo: () => void
  open: (report: Report) => void
}
function Notice({ message }: { message: string }) {
  return message ? (
    <div role="alert" className="notice">
      <Info size={18} />
      <span>{message}</span>
    </div>
  ) : null
}

function ImportPanel({ close, open }: Actions) {
  const input = useRef<HTMLInputElement>(null)
  const attempt = useRef(0)
  const [error, setError] = useState('')
  const [drag, setDrag] = useState(false)
  const [loading, setLoading] = useState(false)
  const [text, setText] = useState('')
  const [report, setReport] = useState<Report>()
  const [years, setYears] = useState<number[]>([])
  useEffect(
    () => () => {
      attempt.current++
    },
    [],
  )
  const reset = () => {
    attempt.current++
    setReport(undefined)
    setError('')
    setYears([])
    setText('')
    setLoading(false)
    setDrag(false)
    if (input.current) input.current.value = ''
  }
  async function load(file: File) {
    reset()
    const current = attempt.current
    setLoading(true)
    try {
      const format = /\.json$/i.test(file.name)
        ? 'json'
        : /\.html?$/i.test(file.name)
          ? 'html'
          : /\.csv$/i.test(file.name)
            ? 'csv'
            : undefined
      if (!format)
        throw new Error('Choose a Cost Explorer CSV or an AWS Wrapped HTML or JSON file.')
      const limit = { csv: MAX_CSV_BYTES, json: 16 * 1024 * 1024, html: 18 * 1024 * 1024 }[format]
      if (file.size > limit)
        throw new Error(
          format === 'csv'
            ? 'This file is larger than 5 MB. Try a monthly export instead.'
            : 'Choose an AWS Wrapped ' +
                format.toUpperCase() +
                ' under ' +
                limit / (1024 * 1024) +
                ' MB.',
        )
      const contents = await file.text()
      if (attempt.current !== current) return
      if (format !== 'csv') {
        setReport(parseSavedReport(contents, format))
      } else {
        const choices = availableCsvYears(contents)
        const initial = choices.includes(year) ? year : choices[0]
        setText(contents)
        setYears(choices)
        setReport(validateReport(parseCostCsv(contents, initial)))
      }
    } catch (e) {
      if (attempt.current === current)
        setError(
          e instanceof Error ? e.message : 'Could not open that file. Please try a fresh export.',
        )
    } finally {
      if (attempt.current === current) setLoading(false)
      if (input.current) input.current.value = ''
    }
  }
  function selectYear(event: ChangeEvent<HTMLSelectElement>) {
    try {
      setError('')
      setReport(validateReport(parseCostCsv(text, Number(event.target.value))))
    } catch (e) {
      setReport(undefined)
      setError(e instanceof Error ? e.message : 'Choose a different year.')
    }
  }
  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDrag(false)
    if (e.dataTransfer.files.length !== 1) {
      reset()
      setError('Choose one file at a time.')
      return
    }
    void load(e.dataTransfer.files[0])
  }
  return (
    <Modal title="Import your costs" label="On this device" close={close}>
      <p>
        Choose a Cost Explorer CSV grouped by <strong>Service</strong> or a saved AWS Wrapped recap.
      </p>
      <input
        ref={input}
        hidden
        type="file"
        accept=".csv,.json,.html,.htm,text/csv,application/json,text/html"
        aria-label="Import file"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void load(file)
        }}
      />
      {!report ? (
        <>
          <button
            type="button"
            className={'dropzone' + (drag ? ' dragging' : '')}
            onClick={() => input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={onDrop}
          >
            {loading ? <LoaderCircle className="spin" size={32} /> : <FileUp size={32} />}
            <strong>{loading ? 'Reading your file…' : 'Drop a file or click to browse'}</strong>
            <span>CSV 5 MB · JSON 16 MB · HTML 18 MB</span>
          </button>
          <Notice message={error} />
        </>
      ) : (
        <div className="file-preview">
          <FileSpreadsheet size={26} />
          <div>
            <strong>{report.source === 'demo' ? 'Fictional demo' : report.metric}</strong>
            <small>
              {period(report)} · {report.granularity === 'DAILY' ? 'Daily' : 'Monthly'}
            </small>
          </div>
          <button className="icon-button" onClick={reset} aria-label="Remove file">
            <X size={19} />
          </button>
        </div>
      )}
      {years.length > 1 && (
        <label className="field">
          Reporting year
          <span className="select">
            <select value={report?.year ?? ''} onChange={selectYear}>
              {!report && <option value="">Choose year</option>}
              {years.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
            <ChevronDown size={18} />
          </span>
        </label>
      )}
      {report ? (
        <>
          {report.warnings.length > 0 && (
            <details>
              <summary>Data notes ({report.warnings.length})</summary>
              <ul className="notes">
                {report.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}
          <button className="pill primary stretch" onClick={() => open(report)}>
            Play my Wrapped <ArrowRight size={20} />
          </button>
        </>
      ) : (
        <>
          <div className="csv-help">
            <a
              className="text-link"
              href="https://console.aws.amazon.com/cost-management/home#/cost-explorer"
              target="_blank"
              rel="noopener noreferrer"
            >
              Open AWS Cost Explorer <ArrowRight size={16} />
            </a>
            <small>
              Pick your dates, choose <strong>Daily</strong> or <strong>Monthly</strong> and group
              only by <strong>Service</strong>. Use unblended costs, turn off forecasts and choose{' '}
              <strong>Download CSV</strong>.
            </small>
          </div>
          <button
            className="text-link"
            onClick={() =>
              download(new Blob([example], { type: 'text/csv' }), 'example-monthly.csv')
            }
          >
            <Download size={17} />
            Download a sample CSV
          </button>
        </>
      )}
      <p className="fine">
        <LockKeyhole size={15} />
        Your file stays on this device.
      </p>
    </Modal>
  )
}
const commonRegions = [
  'us-east-1',
  'us-east-2',
  'us-west-2',
  'eu-west-1',
  'eu-central-1',
  'ap-south-1',
  'ap-southeast-1',
  'ap-northeast-1',
]
const regionValid = (region: string) =>
  /^[a-z]{2}-(?:[a-z]+-)+\d$/.test(region) && !/^(cn-|us-gov-|us-iso)/.test(region)

function AwsPanel({ close, show, open }: Actions) {
  const [profile, setProfile] = useState(config.profile ?? '')
  const [choices, setChoices] = useState<string[]>([])
  const [selected, setSelected] = useState(year)
  const [extra, setExtra] = useState(!!config.regions?.length)
  const [regionText, setRegionText] = useState(config.regions?.join(', ') ?? '')
  const [error, setError] = useState('')
  const [reading, setReading] = useState(true)
  const [profileRefresh, setProfileRefresh] = useState(0)
  const [loading, setLoading] = useState(false)
  const currentRequest = useRef<AbortController | null>(null)
  const regions = [
    ...new Set(
      regionText
        .split(/[,\s]+/)
        .map((r) => r.trim().toLowerCase())
        .filter(Boolean),
    ),
  ]
  const regionError =
    extra && (regions.length > 8 || !regions.length || !regions.every(regionValid))
  const profileNames = [...new Set([...(config.profile ? [config.profile] : []), ...choices])]
  const years = [...new Set([thisYear, thisYear - 1, year])]
  useEffect(() => {
    const controller = new AbortController()
    setReading(true)
    localApi('profiles', undefined, controller.signal)
      .then((r) => r.json())
      .then((data) => {
        if (!controller.signal.aborted) setChoices(data.profiles)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setReading(false)
      })
    return () => {
      controller.abort()
      currentRequest.current?.abort()
    }
  }, [profileRefresh])
  const generate = async () => {
    if (loading || regionError) return
    const controller = new AbortController()
    currentRequest.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await localApi(
        'collect',
        {
          year: selected,
          consent: true,
          ...(profile ? { profile } : {}),
          ...(extra ? { regions } : {}),
        },
        controller.signal,
      )
      const result = await response.json()
      if (!controller.signal.aborted) open(validateReport(result.report))
    } catch (e) {
      if (!controller.signal.aborted)
        setError(
          e instanceof Error ? e.message : 'Could not reach AWS. Check your session and try again.',
        )
    } finally {
      if (currentRequest.current === controller) setLoading(false)
    }
  }
  return (
    <Modal
      title={loading ? 'Getting your stats…' : 'Use an AWS profile'}
      label="Local app"
      close={close}
    >
      {loading ? (
        <div className="waiting">
          <LoaderCircle className="spin" size={42} />
          <p role="status">
            Reading Cost Explorer{extra ? ', CloudWatch and CloudTrail' : ''} for {selected}. Large
            reports can take a few minutes.
          </p>
          <button
            className="pill outline smaller"
            onClick={() => {
              currentRequest.current?.abort()
              setLoading(false)
            }}
          >
            Cancel
          </button>
        </div>
      ) : (
        <>
          <p>
            Choose your saved AWS profile and year. Add activity if you want it, review the fees,
            then generate your recap.
          </p>
          <div className="fields">
            <label className="field">
              AWS profile
              <span className="select">
                <select
                  value={profile}
                  disabled={reading}
                  onChange={(e) => {
                    setProfile(e.target.value)
                    setError('')
                  }}
                >
                  <option value="">{reading ? 'Finding profiles…' : 'Default AWS session'}</option>
                  {profileNames.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
                <ChevronDown size={17} />
              </span>
            </label>
            <label className="field">
              Year
              <span className="select">
                <select value={selected} onChange={(e) => setSelected(Number(e.target.value))}>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
                <ChevronDown size={17} />
              </span>
            </label>
          </div>
          {!reading && !profileNames.length && (
            <p className="profile-hint">
              No named profiles found. Use <strong>Default AWS session</strong> if your terminal
              already has AWS credentials, or follow the setup guide below.
            </p>
          )}
          <label className="tick">
            <input type="checkbox" checked={extra} onChange={(e) => setExtra(e.target.checked)} />
            <span>Include Lambda and recent CloudTrail activity</span>
          </label>
          {extra && (
            <div className="region-picker">
              <label className="field">
                Activity regions
                <input
                  type="text"
                  value={regionText}
                  placeholder="us-east-1, eu-west-1"
                  onChange={(e) => setRegionText(e.target.value)}
                  spellCheck={false}
                  autoComplete="off"
                />
              </label>
              <div className="quick">
                {commonRegions.slice(0, 5).map((r) => (
                  <button
                    key={r}
                    aria-pressed={regions.includes(r)}
                    onClick={() =>
                      setRegionText(
                        (regions.includes(r)
                          ? regions.filter((item) => item !== r)
                          : [...regions, r]
                        ).join(', '),
                      )
                    }
                  >
                    {r}
                  </button>
                ))}
              </div>
              <small className="hint">
                Choose up to eight commercial AWS regions. CloudTrail samples the latest 200 write
                events per region within the last 89 full days.
              </small>
              {regionError && regionText.trim() && (
                <Notice message="Enter up to eight valid commercial region codes." />
              )}
            </div>
          )}
          <ProfileSetup
            refresh={() => {
              setError('')
              setProfileRefresh((value) => value + 1)
            }}
            reading={reading}
          />
          <details>
            <summary>Permissions and coverage</summary>
            <ul className="notes">
              <li>
                Spending needs Cost Explorer enabled and <code>ce:GetCostAndUsage</code> access. Ask
                your AWS administrator if you need access. A management account may include other
                accounts in your organization.
              </li>
              <li>
                Activity uses <code>cloudwatch:GetMetricData</code> and{' '}
                <code>cloudtrail:LookupEvents</code> in the selected regions of your signed-in
                account.
              </li>
              <li>
                Billing covers available dates through yesterday UTC, up to the previous 13 months
                plus the current month.
              </li>
            </ul>
          </details>
          {error && (
            <>
              <Notice message={error} />
              <button className="text-link" onClick={() => show('file')}>
                Import a CSV instead <ArrowRight size={16} />
              </button>
            </>
          )}
          <p className="fine charge">
            <ShieldCheck size={17} />
            Generate runs read-only queries using your local credentials. Cost Explorer costs $0.01
            per request, up to $0.25 per run on the primary view.
            {extra ? ' Activity API charges may also apply.' : ''}
          </p>
          <button
            className="pill primary stretch"
            disabled={reading || regionError}
            onClick={generate}
          >
            Generate my Wrapped <ArrowRight size={21} />
          </button>
        </>
      )}
    </Modal>
  )
}
function TerminalCommand({ command, primary = false }: { command: string; primary?: boolean }) {
  const [status, setStatus] = useState<'copied' | 'manual' | ''>('')
  useEffect(() => {
    if (!status) return
    const timer = setTimeout(() => setStatus(''), 3000)
    return () => clearTimeout(timer)
  }, [status])
  return (
    <>
      <div className={primary ? 'cmd quick-start' : 'cmd'}>
        <code>{command}</code>
        <button
          className={primary ? 'copy-main' : 'icon-button'}
          aria-label={'Copy ' + command}
          title="Copy command"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(command)
              setStatus('copied')
            } catch {
              setStatus('manual')
            }
          }}
        >
          {status === 'copied' ? <Check size={18} /> : <Copy size={18} />}
          {primary && <span>{status === 'copied' ? 'Copied' : 'Copy'}</span>}
        </button>
      </div>
      {status && (
        <small className="copy-result" role="status">
          {status === 'copied' ? 'Command copied' : 'Select the command and copy it manually.'}
        </small>
      )}
    </>
  )
}

function ProfileSetup({ refresh, reading = false }: { refresh?: () => void; reading?: boolean }) {
  return (
    <details className="profile-setup">
      <summary>First time using an AWS profile?</summary>
      <p>
        A profile is a saved account and sign-in configuration on your computer. Your AWS console
        login and your local AWS session are separate. Never paste access keys into AWS Wrapped.
      </p>
      <ol className="setup-help">
        <li>
          <strong>Find an existing profile</strong>
          <p>
            With the{' '}
            <a
              href="https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              AWS CLI installed
            </a>
            , run this in Terminal. Choose one of the names it lists in AWS Wrapped.
          </p>
          <TerminalCommand command="aws configure list-profiles" />
        </li>
        <li>
          <strong>Set up SSO if you need a profile</strong>
          <p>
            If your organization uses IAM Identity Center, use its SSO start URL and SSO region.
            Replace <code>YOUR_PROFILE</code> with a name you choose, such as <code>personal</code>.
          </p>
          <TerminalCommand command={'aws configure sso --profile "YOUR_PROFILE"'} />
          <p>
            Follow the browser sign-in and choose an account and role you have access to. See the{' '}
            <a
              href="https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              AWS SSO setup guide
            </a>
            . For another sign-in method, use your team’s existing AWS setup instructions.
          </p>
        </li>
        <li>
          <strong>Sign in when your SSO session expires</strong>
          <p>
            Replace <code>YOUR_PROFILE</code> with your existing profile name.
          </p>
          <TerminalCommand command={'aws sso login --profile "YOUR_PROFILE"'} />
          <p>
            Complete the{' '}
            <a
              href="https://docs.aws.amazon.com/cli/latest/reference/sso/login.html"
              target="_blank"
              rel="noopener noreferrer"
            >
              AWS browser sign-in
            </a>
            , then return here. Refresh the profile list after creating a profile.
          </p>
        </li>
      </ol>
      {refresh ? (
        <button className="text-link" onClick={refresh} disabled={reading}>
          {reading ? 'Refreshing profiles…' : 'Refresh profiles'} <ArrowRight size={16} />
        </button>
      ) : (
        <p>
          In the local app, reopen <strong>Use AWS profile</strong> to refresh the list.
        </p>
      )}
      <p>
        No local AWS access or billing permissions? Import a Cost Explorer CSV exported by someone
        with permission. Demo and CSV modes need no AWS profile or AWS CLI.
      </p>
    </details>
  )
}

function LocalGuide({ show, close }: Actions) {
  const hosted = !config.mode && /^https?:$/.test(location.protocol)
  return (
    <Modal title="Run it locally" close={close} label="Terminal setup">
      {isLocal && (
        <p className="local-status">
          <Check size={17} /> The local app is running.
        </p>
      )}
      <p>
        Use your AWS profile from your own computer. You’ll need{' '}
        <a href="https://nodejs.org/en/download" target="_blank" rel="noopener noreferrer">
          Node.js 22.12+
        </a>{' '}
        and npm.
      </p>
      {hosted && (
        <button className="text-link walkthrough-link" onClick={() => show('walkthrough')}>
          <Play size={17} /> Watch walkthrough
        </button>
      )}
      <ol className="local-steps">
        <li>
          <strong>Start the app in Terminal</strong>
          <TerminalCommand command={quickStart} primary />
          <p>
            If npm asks to install{' '}
            <a
              href="https://www.npmjs.com/package/aws-wrapped"
              target="_blank"
              rel="noopener noreferrer"
            >
              aws-wrapped
            </a>
            , check the name and press <code>y</code>.
          </p>
        </li>
        <li>
          <strong>Open the local browser tab</strong>
          <p>
            It opens automatically. If it doesn’t, copy the full <code>http://127.0.0.1</code>{' '}
            address printed in Terminal into your browser. Keep Terminal running.
          </p>
        </li>
        <li>
          <strong>Choose your profile and generate</strong>
          <p>
            Select <strong>Use AWS profile</strong>, choose the profile and year, and optionally add
            Lambda and CloudTrail activity in your regions. Review the API fees, then choose{' '}
            <strong>Generate my Wrapped</strong>.
          </p>
        </li>
      </ol>
      <p className="fine">
        <LockKeyhole size={16} />
        <span>
          Your credentials stay on your computer. Never paste access keys into this site.{' '}
          <a href={repository()} target="_blank" rel="noopener noreferrer">
            Review the source on GitHub
          </a>
          .
        </span>
      </p>
      <ProfileSetup />
      <details>
        <summary>Download a ZIP and use npm start</summary>
        {hosted && (
          <a className="text-link" href="./aws-wrapped-local.zip" download="aws-wrapped-local.zip">
            <Download size={17} /> Download ZIP
          </a>
        )}
        <p>
          Unzip the local app, open Terminal in the folder containing <code>package.json</code> and
          run
        </p>
        <TerminalCommand command="npm start" />
        {!hosted && (
          <p>
            Get the local ZIP from{' '}
            <a href={creator.site} target="_blank" rel="noopener noreferrer">
              awswrapped.com
            </a>
            .
          </p>
        )}
      </details>
      <details>
        <summary>First time running the source code?</summary>
        <p>
          In the project folder, run this once before <code>npm start</code>.
        </p>
        <TerminalCommand command="npm ci --ignore-scripts && npm run build" />
        <a href={repository()} className="text-link" target="_blank" rel="noopener noreferrer">
          View source on GitHub <ArrowRight size={16} />
        </a>
      </details>
      <details>
        <summary>Using AWS CloudShell?</summary>
        <p>
          In{' '}
          <a
            href="https://console.aws.amazon.com/cloudshell/home"
            target="_blank"
            rel="noopener noreferrer"
          >
            AWS CloudShell
          </a>{' '}
          with Node.js 22.12+, run
        </p>
        <TerminalCommand command={quickStart + ' --cloudshell'} />
        <p>
          Review the query fees and confirm. Choose <strong>Actions → Download file</strong> and
          paste the path printed in CloudShell. Open the private HTML on your device.
        </p>
      </details>
      <details>
        <summary>Prefer a single file?</summary>
        {hosted && (
          <a className="text-link" href="./aws-wrapped.mjs" download="aws-wrapped.mjs">
            <Download size={17} /> Download the local app
          </a>
        )}
        <p>In the folder containing the downloaded file, run</p>
        <TerminalCommand command="node aws-wrapped.mjs" />
      </details>
      <p className="fine">Press Ctrl+C in Terminal to stop the local app.</p>
      <button className="text-link" onClick={() => show(isLocal ? 'aws' : 'file')}>
        {isLocal ? 'Use AWS profile' : 'Use a CSV instead'} <ArrowRight size={16} />
      </button>
    </Modal>
  )
}

function repository() {
  const pages = /^([a-z0-9-]+)\.github\.io$/i.exec(location.hostname)
  const project = location.pathname.split('/')[1]
  if (!pages || !project || !/^[\w.-]+$/.test(project) || project === 'index.html')
    return creator.repository
  return 'https://github.com/' + pages[1] + '/' + project
}

export function HomePanel({ panel, ...actions }: Actions & { panel: Panel }) {
  const { close, show, demo } = actions
  if (panel === 'walkthrough') return <Walkthrough close={close} show={show} />
  if (panel === 'file') return <ImportPanel {...actions} />
  if (panel === 'aws' && isLocal) return <AwsPanel {...actions} />
  if (panel === 'local' || panel === 'aws') return <LocalGuide {...actions} />
  if (panel === 'how' || panel === 'create')
    return (
      <Modal
        title={panel === 'create' ? 'Make your Wrapped' : 'Pick your starting point'}
        label={panel === 'create' ? 'Your turn' : 'How it works'}
        close={close}
      >
        {panel === 'how' && (
          <p>
            Play your year one stat at a time. Tap the arrows or swipe to move through the cards.
          </p>
        )}
        <div className="option-list">
          <button onClick={() => show(isLocal ? 'aws' : 'local')}>
            <Cloud />
            <span>
              <strong>Use an AWS profile</strong>
              <small>
                {isLocal
                  ? 'Get spending and optional activity from AWS.'
                  : 'Run one command on your computer with Node.js.'}
              </small>
            </span>
            <ArrowRight />
          </button>
          <button onClick={() => show('file')}>
            <FolderOpen />
            <span>
              <strong>Import a CSV</strong>
              <small>Use a Cost Explorer export or a saved HTML or JSON recap.</small>
            </span>
            <ArrowRight />
          </button>
          {panel === 'how' && (
            <button onClick={demo}>
              <Play />
              <span>
                <strong>Try demo</strong>
                <small>See a fictional account with a real personality.</small>
              </span>
              <ArrowRight />
            </button>
          )}
        </div>
        <p className="fine">
          <ShieldCheck size={17} />
          Preview your share card before you post. Dollar amounts are hidden by default.
        </p>
      </Modal>
    )
  if (panel === 'privacy')
    return (
      <Modal title="Private by design" label="Your data" close={close}>
        <p>
          CSV files and saved reports open in this browser. The demo is fictional. No tracking
          pixels, ad scripts or external analytics.
        </p>
        <p>
          The local app calls AWS only when you tell it to collect stats. Your profile and
          credentials stay out of exports. We don’t put your report in a link.
        </p>
        <p>
          Private HTML and JSON files include full costs. For social posts, download a PNG and check
          the preview. Only share information you’re allowed to disclose.
        </p>
        <button className="pill primary stretch" onClick={close}>
          Got it <Check size={20} />
        </button>
      </Modal>
    )
  return (
    <Modal title="AWS Wrapped" label="About the project" close={close}>
      <div className="about-credit">
        <Credit />
      </div>
      <p>
        An open-source project for cloud builders. It runs on your device and turns billing data
        into a personal year in review.
      </p>
      <p>
        Explore a fictional account, import a Cost Explorer CSV in your browser or use your AWS
        profile locally. Share a PNG and keep your billing files private.
      </p>
      <a className="text-link" href={repository()} target="_blank" rel="noopener noreferrer">
        View source on GitHub <ArrowRight size={16} />
      </a>
      <details>
        <summary>Credits and licenses</summary>
        <p>
          Illustration and interface by AWS Wrapped. Original instrumental “Airtime” generated with
          OpenAI Sound. Type set in Archivo, DM Sans and Space Mono.
        </p>
        <button
          className="text-link"
          onClick={() =>
            download(
              new Blob([document.getElementById('aw-licenses')?.textContent ?? ''], {
                type: 'text/plain',
              }),
              'third-party-licenses.txt',
            )
          }
        >
          <Download size={18} />
          Third-party licenses
        </button>
      </details>
      <p className="fine">
        <Info size={17} />
        Independent project. No affiliation with Amazon Web Services or Spotify.
      </p>
      <button className="pill outline stretch" onClick={() => show('how')}>
        How it works <ArrowRight size={19} />
      </button>
    </Modal>
  )
}
