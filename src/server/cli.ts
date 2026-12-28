import { readFile, writeFile, access, lstat, stat, realpath } from 'node:fs/promises'
import { constants } from 'node:fs'
import { resolve, extname, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { createInterface } from 'node:readline/promises'
import { spawn } from 'node:child_process'
import { MAX_CSV_BYTES, parseCostCsv } from '../core/csv.js'
import { createDemoReport } from '../core/demo.js'
import { ReportValidationError, validateReport } from '../core/validate-report.js'
import { AwsCollectionError, collectReport } from './aws.js'
import { offlineHtml, startLocalServer, type LocalServer } from './http.js'
import type { Report } from '../core/types.js'

declare const __WRAPPED_HTML__: string
declare const __WRAPPED_VERSION__: string

/** The launcher only handles the numeric loopback URL created by this process. */
async function openBrowser(url: string): Promise<void> {
  const [program, ...args] =
    process.platform === 'darwin'
      ? ['/usr/bin/open', url]
      : process.platform === 'win32'
        ? ['rundll32.exe', 'url.dll,FileProtocolHandler', url]
        : ['xdg-open', url]
  return new Promise<void>((resolveLaunch, reject) => {
    const child = spawn(program, args, {
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
      shell: false,
    })
    child.once('error', reject)
    child.once('spawn', () => {
      child.unref()
      resolveLaunch()
    })
  })
}
export class CliUsageError extends Error {}
export interface CliOptions {
  help: boolean
  version: boolean
  demo: boolean
  csv?: string
  profile?: string
  year: number
  yearSpecified: boolean
  regions?: string[]
  noOpen: boolean
  cloudshell: boolean
  output?: string
  yes: boolean
  port?: number
}

export function parseCliArgs(
  args: string[],
  currentYear = new Date().getUTCFullYear(),
): CliOptions {
  let values: ReturnType<typeof parseArgs>['values']
  try {
    ;({ values } = parseArgs({
      args,
      allowPositionals: false,
      strict: true,
      options: {
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
        demo: { type: 'boolean' },
        csv: { type: 'string' },
        profile: { type: 'string' },
        year: { type: 'string' },
        region: { type: 'string', multiple: true },
        regions: { type: 'string' },
        'no-open': { type: 'boolean' },
        cloudshell: { type: 'boolean' },
        output: { type: 'string', short: 'o' },
        yes: { type: 'boolean', short: 'y' },
        port: { type: 'string' },
      },
    }))
  } catch {
    throw new CliUsageError('Unrecognized or incomplete option. Run aws-wrapped --help for usage.')
  }
  const string = (key: string) =>
    typeof values[key] === 'string' ? (values[key] as string) : undefined
  const yearString = string('year')
  const year = yearString === undefined ? currentYear : Number(yearString)
  if (
    yearString !== undefined &&
    (!/^\d{4}$/.test(yearString) || year < 2006 || year > currentYear)
  )
    throw new CliUsageError(`Choose a year between 2006 and ${currentYear}.`)
  if (values.demo && values.csv) throw new CliUsageError('Choose either --demo or --csv.')
  if ((values.demo || values.csv) && (values.profile || values.region || values.regions))
    throw new CliUsageError('AWS profile and region options apply only when collecting from AWS.')
  if (
    string('profile') !== undefined &&
    (!string('profile')?.trim() ||
      /[\x00-\x1f\x7f]/.test(string('profile')!) ||
      string('profile')!.length > 128)
  )
    throw new CliUsageError('Provide a valid local AWS profile name.')
  const regionOptions = [
    ...(Array.isArray(values.region) ? (values.region as string[]) : []),
    ...(string('regions')?.split(',') ?? []),
  ].map((value) => value.trim())
  const regions = [...new Set(regionOptions)]
  if (
    regions.length > 8 ||
    regions.some((region) => !/^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region) || region.length > 40)
  )
    throw new CliUsageError(
      'Provide up to eight AWS regions, such as --regions us-east-1,eu-west-1.',
    )
  const portString = string('port')
  const port = portString === undefined ? undefined : Number(portString)
  if (
    portString !== undefined &&
    (!/^\d+$/.test(portString) || !Number.isInteger(port) || port! < 0 || port! > 65535)
  )
    throw new CliUsageError('Choose a port between 0 and 65535. Port 0 selects an available port.')
  if (string('output') === '' || string('csv') === '')
    throw new CliUsageError('Provide a file path after --output or --csv.')
  const output = string('output') ?? (values.cloudshell ? `aws-${year}.wrapped.html` : undefined)
  if (output && !['.html', '.htm', '.json'].includes(extname(output).toLowerCase()))
    throw new CliUsageError('Use a .html or .json filename for your private export.')
  if (values.yes && !output)
    throw new CliUsageError(
      '--yes applies to an export. Use --output to save a report, or generate it in the browser.',
    )
  return {
    help: values.help === true,
    version: values.version === true,
    demo: values.demo === true,
    csv: string('csv'),
    profile: string('profile'),
    year,
    yearSpecified: yearString !== undefined,
    regions: regions.length ? regions : undefined,
    noOpen: values['no-open'] === true,
    cloudshell: values.cloudshell === true,
    output,
    yes: values.yes === true,
    port,
  }
}

export const HELP = `AWS Wrapped
Your year in the cloud, on your own machine.

Usage
  aws-wrapped [options]

Getting started
  aws-wrapped                         Open the local app
  aws-wrapped --demo                  Explore a fictional account
  aws-wrapped --csv ./costs.csv        Import a Cost Explorer export
  aws-wrapped --profile personal      Preselect a configured AWS profile
  aws-wrapped --year 2026             Choose the reporting year

Options
  --profile NAME                     Use an existing AWS profile
  --year YYYY                        Default to the current UTC year
  --region REGION                    Add a region for optional activity metrics
  --regions REGION,REGION             Add up to eight activity regions
  --csv PATH                         Import a daily or monthly Cost Explorer CSV
  --demo                             Use fictional sample data
  --no-open                          Print the URL without opening a browser
  --port NUMBER                      Local port, default chooses an available port
  --output PATH, -o PATH              Export a standalone HTML or JSON report
  --cloudshell                       Export HTML for download from AWS CloudShell
  --yes, -y                          Accept AWS read access and API charges for export
  --help, -h                         Show this help
  --version, -v                      Show the package version

Exports
  aws-wrapped --demo --output ./demo.wrapped.html
  aws-wrapped --csv ./costs.csv --output ./recap.wrapped.html
  aws-wrapped --profile personal --output ./recap.wrapped.html
  aws-wrapped --cloudshell

The local app never collects AWS data until you choose Generate.
AWS exports ask for confirmation unless --yes is given.
Spending requires Cost Explorer and billing read access. With --regions,
the recap can still show activity when spending is unavailable.
Cost Explorer and optional activity API requests may incur AWS charges.
Report files contain your aggregate statistics. Review them before sharing.
Use the app's share card to hide dollar amounts and identifying information.
Press Ctrl+C to stop the local app.
`

export async function loadBuiltHtml(): Promise<string> {
  if (typeof __WRAPPED_HTML__ === 'string') return __WRAPPED_HTML__
  const candidates = [
    new URL('./web/index.html', import.meta.url),
    new URL('../../dist/web/index.html', import.meta.url),
  ]
  for (const candidate of candidates) {
    try {
      return await readFile(candidate, 'utf8')
    } catch {
      /* Try the source checkout path. */
    }
  }
  throw new CliUsageError(
    'The built website could not be found. In a source checkout, run npm install and npm run build first.',
  )
}
async function packageVersion(): Promise<string> {
  if (typeof __WRAPPED_VERSION__ === 'string') return __WRAPPED_VERSION__
  for (const location of [
    new URL('../package.json', import.meta.url),
    new URL('../../package.json', import.meta.url),
  ]) {
    try {
      const packageJson = JSON.parse(await readFile(location, 'utf8'))
      if (typeof packageJson.version === 'string') return packageJson.version
    } catch {
      /* Try the source checkout path. */
    }
  }
  return 'development'
}

async function csvReport(path: string, year?: number): Promise<Report> {
  let csv: string
  try {
    const metadata = await stat(path)
    if (!metadata.isFile()) throw new CliUsageError('Choose a CSV file.')
    if (metadata.size > MAX_CSV_BYTES)
      throw new CliUsageError('This CSV exceeds 5 MB. Export a shorter period or fewer groups.')
    csv = await readFile(path, 'utf8')
  } catch (error) {
    if (error instanceof CliUsageError) throw error
    throw new CliUsageError('Could not read the CSV file. Check the path and file permissions.')
  }
  try {
    return parseCostCsv(csv, year)
  } catch (error) {
    // The CSV parser is a trusted local module whose messages contain guidance only.
    throw new CliUsageError(
      error instanceof Error ? error.message : 'Could not parse this Cost Explorer CSV.',
    )
  }
}

async function confirmAwsExport(): Promise<boolean> {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw new CliUsageError(
      'Exporting AWS data requires confirmation. Run interactively or add --yes to accept read access and AWS API charges.',
    )
  process.stdout.write(
    '\nThis will read aggregate AWS billing data and any selected activity metrics.\nAWS API requests may incur charges. No resources will be changed.\n',
  )
  const prompt = createInterface({ input: process.stdin, output: process.stdout })
  try {
    const answer = await prompt.question('Continue? [y/N] ')
    return /^y(?:es)?$/i.test(answer.trim())
  } finally {
    prompt.close()
  }
}

const existingOutput =
  'The output file already exists. Choose a different filename to preserve the existing report.'

async function checkDestination(path: string) {
  // Fail before a potentially billable collection. Keep exclusive creation on
  // the final write in case another process creates the file in the meantime.
  try {
    await lstat(path)
    throw new CliUsageError(existingOutput)
  } catch (error) {
    if (error instanceof CliUsageError) throw error
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
      throw new CliUsageError('Could not check the output file. Choose a writable folder.')
  }
  try {
    await access(dirname(resolve(path)), constants.W_OK)
  } catch {
    throw new CliUsageError('Choose an existing folder where you can save the private export.')
  }
}

export async function saveReport(path: string, report: Report, html: string): Promise<void> {
  const validated = validateReport(report)
  const contents =
    extname(path).toLowerCase() === '.json'
      ? JSON.stringify(validated, null, 2) + '\n'
      : offlineHtml(html, validated)
  try {
    await writeFile(resolve(path), contents, { flag: 'wx', mode: 0o600 })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST')
      throw new CliUsageError(existingOutput)
    throw new CliUsageError(
      'Could not save the report. Check that the output directory exists and is writable.',
    )
  }
}

export async function main(args = process.argv.slice(2)): Promise<LocalServer | undefined> {
  const options = parseCliArgs(args)
  if (options.help) {
    process.stdout.write(HELP)
    return
  }
  if (options.version) {
    process.stdout.write(`${await packageVersion()}\n`)
    return
  }
  const html = await loadBuiltHtml()
  let report: Report | undefined
  if (options.csv)
    report = await csvReport(options.csv, options.yearSpecified ? options.year : undefined)
  if (options.demo && options.output) report = createDemoReport(options.year)
  if (options.output) {
    await checkDestination(options.output)
    if (!report) {
      if (!options.yes && !(await confirmAwsExport())) {
        process.stdout.write('Export cancelled.\n')
        return
      }
      process.stdout.write('Collecting your AWS recap. This can take a few minutes.\n')
      const controller = new AbortController()
      const abort = () => controller.abort()
      process.once('SIGINT', abort)
      process.once('SIGTERM', abort)
      try {
        report = await collectReport({
          profile: options.profile,
          year: options.year,
          regions: options.regions,
          signal: controller.signal,
        })
      } finally {
        process.off('SIGINT', abort)
        process.off('SIGTERM', abort)
      }
    }
    await saveReport(options.output, report, html)
    process.stdout.write(`Saved your recap to ${resolve(options.output)}\n`)
    if (options.cloudshell)
      process.stdout.write(
        'In CloudShell, choose Actions → Download file and enter the path above.\n',
      )
    process.stdout.write(
      extname(options.output).toLowerCase() === '.json'
        ? 'Import the JSON file into AWS Wrapped to play the recap.\n'
        : 'Open the saved HTML file in your browser. Keep this report private.\n',
    )
    return
  }
  const local = await startLocalServer({
    html,
    port: options.port,
    config: {
      year: report?.year ?? options.year,
      profile: options.profile,
      regions: options.regions,
      demo: options.demo,
      ...(report ? { report } : {}),
    },
  })
  const nextStep =
    report || options.demo
      ? 'Use the arrows to explore your recap. Choose Share to preview a card.'
      : (options.profile || options.regions
          ? 'Check your profile and year.'
          : 'Choose Use AWS profile, then select your profile and year.') +
        '\nReview the query fees, then choose Generate my Wrapped.\nYou can also try the demo or import a Cost Explorer CSV.'
  process.stdout.write(
    `\nAWS Wrapped is ready\n${local.url}\n\nOpen the local link above if the browser didn't open. Keep Terminal running.\n${nextStep}\n\nYour recap runs on this device. AWS collection starts only when you choose Generate.\nPress Ctrl+C to stop.\n`,
  )
  const stop = async () => {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
    await local.close()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  local.server.once('close', () => {
    process.off('SIGINT', stop)
    process.off('SIGTERM', stop)
  })
  if (!options.noOpen) {
    try {
      await openBrowser(local.url)
    } catch {
      process.stdout.write('Open the local URL above in your browser.\n')
    }
  }
  return local
}

async function isEntrypoint(): Promise<boolean> {
  if (!process.argv[1]) return false
  try {
    return pathToFileURL(await realpath(process.argv[1])).href === import.meta.url
  } catch {
    return resolve(process.argv[1]) === fileURLToPath(import.meta.url)
  }
}
if (await isEntrypoint()) {
  main().catch((error: unknown) => {
    const message =
      error instanceof CliUsageError ||
      error instanceof AwsCollectionError ||
      error instanceof ReportValidationError
        ? error.message
        : 'Could not start AWS Wrapped. Check your local setup, or run aws-wrapped --help.'
    process.exitCode = 1
    process.stderr.write(`AWS Wrapped — ${message}\n`, () => {
      // A credential helper is outside our control and might still hold stdio.
      if (error instanceof AwsCollectionError && ['ABORTED', 'TIMEOUT'].includes(error.code))
        process.exit(1)
    })
  })
}
