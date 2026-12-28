import {
  CostExplorerClient,
  GetCostAndUsageCommand,
  type GetCostAndUsageCommandInput,
  type GetCostAndUsageCommandOutput,
} from '@aws-sdk/client-cost-explorer'
import {
  CloudWatchClient,
  GetMetricDataCommand,
  type GetMetricDataCommandInput,
  type GetMetricDataCommandOutput,
} from '@aws-sdk/client-cloudwatch'
import {
  CloudTrailClient,
  LookupEventsCommand,
  type LookupEventsCommandInput,
  type LookupEventsCommandOutput,
} from '@aws-sdk/client-cloudtrail'
import { fromIni, fromNodeProviderChain } from '@aws-sdk/credential-providers'
import { loadSharedConfigFiles } from '@smithy/shared-ini-file-loader'
import type { Activity, CollectOptions, CostRow, Report } from '../core/types.js'

const DAY = 86_400_000
export const AWS_COLLECTION_LIMITS = Object.freeze({
  regions: 8,
  costPages: 25,
  metricPagesPerRegion: 4,
  trailPagesPerRegion: 4,
  trailEventsPerPage: 50,
})

/** Only these errors, never raw SDK errors, may cross the local API boundary. */
export class AwsCollectionError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'AwsCollectionError'
  }
}

export interface AwsDataSource {
  getCosts(
    input: GetCostAndUsageCommandInput,
    signal?: AbortSignal,
  ): Promise<GetCostAndUsageCommandOutput>
  getMetrics(
    region: string,
    input: GetMetricDataCommandInput,
    signal?: AbortSignal,
  ): Promise<GetMetricDataCommandOutput>
  lookupEvents(
    region: string,
    input: LookupEventsCommandInput,
    signal?: AbortSignal,
  ): Promise<LookupEventsCommandOutput>
  close?(): void
}
export interface AwsCollectorDependencies {
  now?: () => Date
  open?: (options: CollectOptions) => AwsDataSource
  /** Returns profile names. The production implementation never resolves credentials. */
  loadProfiles?: () => Promise<string[]>
  pause?: (milliseconds: number, signal?: AbortSignal) => Promise<void>
}

const isoDay = (date: Date) => date.toISOString().slice(0, 10)
const midnight = (date: Date) => new Date(`${isoDay(date)}T00:00:00.000Z`)
function cancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new AwsCollectionError('ABORTED', 'Collection was cancelled.')
}
function safeError(
  error: unknown,
  context: 'billing' | 'metrics' | 'events' | 'profiles',
): AwsCollectionError {
  if (error instanceof AwsCollectionError) return error
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : ''
  if (
    name === 'CredentialsProviderError' &&
    error instanceof Error &&
    /requires multi-factor authentication|no MFA code callback/i.test(error.message)
  )
    return new AwsCollectionError(
      'MFA_REQUIRED',
      'This profile requires an interactive MFA code. Use a signed-in IAM Identity Center profile, an authenticated CloudShell session, or a Cost Explorer CSV.',
    )
  if (/AbortError/.test(name)) return new AwsCollectionError('ABORTED', 'Collection was cancelled.')
  if (/Timeout/.test(name))
    return new AwsCollectionError(
      'TIMEOUT',
      'AWS took too long to respond. Check your connection and try again.',
    )
  if (
    /CredentialsProviderError|TokenProviderError|UnauthorizedSSOTokenError|ExpiredToken|InvalidClientToken|UnrecognizedClient|InvalidGrant/.test(
      name,
    )
  ) {
    return new AwsCollectionError(
      'AUTH',
      'Your AWS session is unavailable or expired. Sign in to your selected AWS profile again, or import a Cost Explorer CSV.',
    )
  }
  if (/AccessDenied|Unauthorized|OperationNotPermitted/.test(name)) {
    const permission =
      context === 'billing'
        ? 'Cost Explorer'
        : context === 'metrics'
          ? 'CloudWatch metrics'
          : context === 'events'
            ? 'CloudTrail event history'
            : 'local AWS profile files'
    return new AwsCollectionError(
      'ACCESS_DENIED',
      `Access to ${permission} is unavailable. Use a profile with the required read permissions, or import a Cost Explorer CSV.`,
    )
  }
  if (/DataUnavailable|BillExpiration|BillingViewHealthStatus/.test(name))
    return new AwsCollectionError(
      'BILLING_UNAVAILABLE',
      'Billing data is unavailable. Open Cost Explorer in the AWS console and check that it is enabled and its data is ready, or import a CSV.',
    )
  if (/LimitExceeded|Throttl|TooManyRequests/.test(name))
    return new AwsCollectionError(
      'THROTTLED',
      'AWS rate-limited this collection. Wait a moment and try again.',
    )
  return new AwsCollectionError(
    'AWS_UNAVAILABLE',
    `Could not read AWS ${context}. Check your connection, AWS session and read permissions, or import a Cost Explorer CSV.`,
  )
}

function createDataSource(options: CollectOptions): AwsDataSource {
  const credentials = options.profile
    ? fromIni({ profile: options.profile })
    : fromNodeProviderChain()
  // Explicit credentials prevent accidental use of another profile through environment precedence.
  // Disable SDK retries to keep the documented request budget predictable.
  const cost = new CostExplorerClient({ region: 'us-east-1', credentials, maxAttempts: 1 })
  const metrics = new Map<string, CloudWatchClient>()
  const events = new Map<string, CloudTrailClient>()
  async function request<T>(
    run: (signal: AbortSignal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    const timeout = AbortSignal.timeout(20_000)
    const combined = signal ? AbortSignal.any([signal, timeout]) : timeout
    // A configured credential helper can stall before the SDK reaches its
    // HTTP handler. Release the UI even when that helper ignores cancellation.
    cancelled(signal)
    let interrupt!: () => void
    const stopped = new Promise<never>((_, reject) => {
      interrupt = () => reject(combined.reason)
      combined.addEventListener('abort', interrupt, { once: true })
    })
    try {
      return await Promise.race([run(combined), stopped])
    } catch (error) {
      cancelled(signal)
      if (timeout.aborted)
        throw new AwsCollectionError(
          'TIMEOUT',
          'AWS took too long to respond. Check your connection and try again.',
        )
      throw error
    } finally {
      combined.removeEventListener('abort', interrupt)
    }
  }
  return {
    getCosts: (input, signal) =>
      request(
        (abortSignal) => cost.send(new GetCostAndUsageCommand(input), { abortSignal }),
        signal,
      ),
    getMetrics: (region, input, signal) => {
      let client = metrics.get(region)
      if (!client) {
        client = new CloudWatchClient({ region, credentials, maxAttempts: 1 })
        metrics.set(region, client)
      }
      return request(
        (abortSignal) => client!.send(new GetMetricDataCommand(input), { abortSignal }),
        signal,
      )
    },
    lookupEvents: (region, input, signal) => {
      let client = events.get(region)
      if (!client) {
        client = new CloudTrailClient({ region, credentials, maxAttempts: 1 })
        events.set(region, client)
      }
      return request(
        (abortSignal) => client!.send(new LookupEventsCommand(input), { abortSignal }),
        signal,
      )
    },
    close() {
      cost.destroy()
      metrics.forEach((client) => client.destroy())
      events.forEach((client) => client.destroy())
    },
  }
}

async function pause(milliseconds: number, signal?: AbortSignal) {
  cancelled(signal)
  await new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer)
      reject(new AwsCollectionError('ABORTED', 'Collection was cancelled.'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, milliseconds)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
async function profilesFromFiles() {
  const { configFile, credentialsFile } = await loadSharedConfigFiles({ ignoreCache: true })
  return [...new Set([...Object.keys(configFile), ...Object.keys(credentialsFile)])]
    .filter(
      (name) =>
        name.length > 0 &&
        name.length <= 128 &&
        !/[\x00-\x1f\x7f]/.test(name) &&
        !/^(?:sso-session|services)[. ]/.test(name),
    )
    .sort((a, b) => a.localeCompare(b))
}

function validateOptions(options: CollectOptions, now: Date) {
  if (!Number.isInteger(options.year) || options.year < 2006 || options.year > now.getUTCFullYear())
    throw new AwsCollectionError(
      'INVALID_YEAR',
      'Choose a reporting year from 2006 through the current year.',
    )
  if (
    options.profile !== undefined &&
    (typeof options.profile !== 'string' ||
      !options.profile.trim() ||
      options.profile.length > 128 ||
      /[\x00-\x1f\x7f]/.test(options.profile))
  )
    throw new AwsCollectionError('INVALID_PROFILE', 'Choose a valid local AWS profile.')
  const regions = [...new Set(options.regions ?? [])]
  if (
    regions.length > AWS_COLLECTION_LIMITS.regions ||
    regions.some(
      (region) =>
        typeof region !== 'string' ||
        !/^[a-z]{2}-(?:[a-z]+-)+\d$/.test(region) ||
        /^(cn-|us-gov-|us-iso)/.test(region),
    )
  )
    throw new AwsCollectionError(
      'INVALID_REGIONS',
      'Choose up to eight commercial AWS regions for optional activity metrics.',
    )
  return regions
}
function safeService(value: unknown) {
  if (
    typeof value !== 'string' ||
    !value ||
    value.length > 150 ||
    /[\x00-\x1f\x7f]|arn:|\d{12}|@/.test(value)
  )
    return 'Other AWS services'
  return value
}
function safeRegion(value: unknown): string | undefined {
  return typeof value === 'string' && /^[a-z]{2}-(?:[a-z]+-)+\d$/.test(value) ? value : undefined
}

async function readCosts(source: AwsDataSource, start: Date, end: Date, signal?: AbortSignal) {
  const costs = new Map<string, CostRow>()
  let currency: string | undefined
  let estimated = false
  let token: string | undefined
  const seenTokens = new Set<string>()
  for (let page = 0; page < AWS_COLLECTION_LIMITS.costPages; page++) {
    cancelled(signal)
    const response = await source.getCosts(
      {
        TimePeriod: { Start: isoDay(start), End: isoDay(end) },
        Granularity: 'DAILY',
        Metrics: ['UnblendedCost'],
        GroupBy: [
          { Type: 'DIMENSION', Key: 'SERVICE' },
          { Type: 'DIMENSION', Key: 'REGION' },
        ],
        ...(token ? { NextPageToken: token } : {}),
      },
      signal,
    )
    for (const period of response.ResultsByTime ?? []) {
      const date = period.TimePeriod?.Start
      if (!date || date < isoDay(start) || date >= isoDay(end) || !/^\d{4}-\d{2}-\d{2}$/.test(date))
        throw new AwsCollectionError(
          'INVALID_DATA',
          'AWS returned an unexpected billing period. Please try again.',
        )
      estimated ||= period.Estimated === true
      for (const group of period.Groups ?? []) {
        const metric = group.Metrics?.UnblendedCost
        const amount =
          metric?.Amount === undefined || metric.Amount.trim() === '' ? NaN : Number(metric.Amount)
        if (!Number.isFinite(amount))
          throw new AwsCollectionError(
            'INVALID_DATA',
            'AWS returned an invalid cost amount. Please try again.',
          )
        const unit = metric?.Unit
        if (unit && !/^[A-Z]{3}$/.test(unit))
          throw new AwsCollectionError(
            'INVALID_DATA',
            'AWS returned an unsupported billing currency.',
          )
        if (currency && unit && currency !== unit)
          throw new AwsCollectionError(
            'MIXED_CURRENCIES',
            'This billing view contains multiple currencies. Export a Cost Explorer CSV for one currency.',
          )
        currency ??= unit
        const service = safeService(group.Keys?.[0])
        const region = safeRegion(group.Keys?.[1])
        const key = JSON.stringify([date, service, region])
        // One service/region/date group is unique, including when a date spans pages.
        if (costs.has(key))
          throw new AwsCollectionError(
            'INVALID_DATA',
            'AWS returned overlapping billing results. Please try again.',
          )
        costs.set(key, { date, service, amount, ...(region ? { region } : {}) })
      }
    }
    token = response.NextPageToken
    if (!token)
      return {
        costs: [...costs.values()].sort(
          (a, b) =>
            a.date.localeCompare(b.date) ||
            a.service.localeCompare(b.service) ||
            (a.region ?? '').localeCompare(b.region ?? ''),
        ),
        currency: currency ?? 'USD',
        estimated,
      }
    if (seenTokens.has(token))
      throw new AwsCollectionError(
        'INCOMPLETE_BILLING',
        'AWS repeated a billing page. Import a Cost Explorer CSV to get a complete spending recap.',
      )
    seenTokens.add(token)
  }
  throw new AwsCollectionError(
    'INCOMPLETE_BILLING',
    'This billing view exceeded the 25-request collection limit. Import a Cost Explorer CSV to get a complete spending recap.',
  )
}

async function readLambda(
  source: AwsDataSource,
  region: string,
  start: Date,
  end: Date,
  signal?: AbortSignal,
) {
  const points: Record<string, Map<number, number>> = { invocations: new Map(), errors: new Map() }
  let token: string | undefined
  const seenTokens = new Set<string>()
  for (let page = 0; page < AWS_COLLECTION_LIMITS.metricPagesPerRegion; page++) {
    cancelled(signal)
    const response = await source.getMetrics(
      region,
      {
        StartTime: start,
        EndTime: end,
        ScanBy: 'TimestampAscending',
        MaxDatapoints: 100_800,
        MetricDataQueries: [
          ['invocations', 'Invocations'],
          ['errors', 'Errors'],
        ].map(([Id, MetricName]) => ({
          Id,
          MetricStat: {
            Metric: { Namespace: 'AWS/Lambda', MetricName, Dimensions: [] },
            Period: 86_400,
            Stat: 'Sum',
          },
          ReturnData: true,
        })),
        ...(token ? { NextToken: token } : {}),
      },
      signal,
    )
    for (const result of response.MetricDataResults ?? []) {
      if (!result.Id || !(result.Id in points)) continue
      if (
        result.StatusCode === 'InternalError' ||
        result.StatusCode === 'Forbidden' ||
        (result.StatusCode === 'PartialData' && !response.NextToken)
      )
        throw new AwsCollectionError(
          'INCOMPLETE_METRICS',
          'Some Lambda metrics are incomplete and were omitted.',
        )
      if ((result.Values?.length ?? 0) !== (result.Timestamps?.length ?? 0))
        throw new AwsCollectionError(
          'INCOMPLETE_METRICS',
          'Some Lambda metrics are incomplete and were omitted.',
        )
      for (let index = 0; index < (result.Values?.length ?? 0); index++) {
        const timestamp = result.Timestamps![index].getTime()
        const value = result.Values![index]
        if (!Number.isFinite(value) || value < 0 || !Number.isFinite(timestamp))
          throw new AwsCollectionError(
            'INCOMPLETE_METRICS',
            'Some Lambda metrics are incomplete and were omitted.',
          )
        if (timestamp >= start.getTime() && timestamp < end.getTime())
          points[result.Id].set(timestamp, value)
      }
    }
    token = response.NextToken
    if (!token) {
      const sum = (values: Map<number, number>) =>
        values.size ? [...values.values()].reduce((total, value) => total + value, 0) : undefined
      return { invocations: sum(points.invocations), errors: sum(points.errors) }
    }
    if (seenTokens.has(token)) break
    seenTokens.add(token)
  }
  throw new AwsCollectionError(
    'INCOMPLETE_METRICS',
    'Lambda metrics exceeded the collection limit and were omitted.',
  )
}

async function readTrail(
  source: AwsDataSource,
  region: string,
  start: Date,
  end: Date,
  wait: typeof pause,
  signal?: AbortSignal,
) {
  let token: string | undefined
  const seenTokens = new Set<string>()
  const events = new Map<string, string>()
  for (let page = 0; page < AWS_COLLECTION_LIMITS.trailPagesPerRegion; page++) {
    cancelled(signal)
    if (page > 0) await wait(550, signal)
    const response = await source.lookupEvents(
      region,
      {
        StartTime: start,
        EndTime: new Date(end.getTime() - 1),
        LookupAttributes: [{ AttributeKey: 'ReadOnly', AttributeValue: 'false' }],
        MaxResults: AWS_COLLECTION_LIMITS.trailEventsPerPage,
        ...(token ? { NextToken: token } : {}),
      },
      signal,
    )
    for (const event of response.Events ?? []) {
      // Never parse CloudTrailEvent, which contains account identity and resource details.
      if (
        event.ReadOnly !== 'false' ||
        !event.EventId ||
        !event.EventTime ||
        event.EventTime < start ||
        event.EventTime >= end
      )
        continue
      const action =
        event.EventName && /^[A-Za-z][A-Za-z0-9]{0,79}$/.test(event.EventName)
          ? event.EventName
          : 'OtherAction'
      events.set(event.EventId, action)
    }
    token = response.NextToken
    if (!token) return { events, truncated: false }
    if (seenTokens.has(token)) break
    seenTokens.add(token)
  }
  return { events, truncated: true }
}

/** Dependency injection keeps tests offline and makes permission and paging failures reproducible. */
export function createAwsCollector(dependencies: AwsCollectorDependencies = {}) {
  const now = dependencies.now ?? (() => new Date())
  const open = dependencies.open ?? createDataSource
  const wait = dependencies.pause ?? pause
  return {
    async listProfiles(): Promise<string[]> {
      try {
        return await (dependencies.loadProfiles ?? profilesFromFiles)()
      } catch (error) {
        throw safeError(error, 'profiles')
      }
    },
    async collectReport(options: CollectOptions): Promise<Report> {
      cancelled(options.signal)
      const today = midnight(now())
      const regions = validateOptions(options, today)
      const requestedStart = new Date(Date.UTC(options.year, 0, 1))
      const requestedEnd = new Date(Math.min(Date.UTC(options.year + 1, 0, 1), today.getTime()))
      if (requestedStart >= requestedEnd)
        throw new AwsCollectionError(
          'NO_COMPLETED_DAYS',
          'There are no completed UTC days in that reporting year yet. Choose the previous year.',
        )
      const billingEarliest = new Date(
        Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 13, 1),
      )
      const start = new Date(Math.max(requestedStart.getTime(), billingEarliest.getTime()))
      if (start >= requestedEnd)
        throw new AwsCollectionError(
          'HISTORY_UNAVAILABLE',
          'That year is outside the available daily billing history. Import a saved Cost Explorer CSV for that year.',
        )
      const report: Report = {
        version: 1,
        source: 'aws',
        year: options.year,
        start: isoDay(start),
        end: isoDay(new Date(requestedEnd.getTime() - DAY)),
        granularity: 'DAILY',
        currency: 'USD',
        metric: 'Unblended cost',
        costs: [],
        warnings: [],
      }
      if (start > requestedStart)
        report.warnings.push(
          `Billing history begins on ${isoDay(start)}. This recap covers only the available part of ${options.year}.`,
        )
      if (options.year === today.getUTCFullYear())
        report.warnings.push(
          `Year-to-date through ${report.end} UTC. Recent billing data may still change.`,
        )
      report.warnings.push(
        'Costs use the selected credential’s primary billing view. An organization management account can include member-account spending. Activity covers only the signed-in account and selected regions.',
      )
      let source: AwsDataSource
      try {
        source = open(options)
      } catch (error) {
        throw safeError(error, 'billing')
      }
      let billingError: AwsCollectionError | undefined
      let billingAvailable = false
      try {
        try {
          const result = await readCosts(source, start, requestedEnd, options.signal)
          report.costs = result.costs
          report.currency = result.currency
          billingAvailable = true
          if (result.estimated)
            report.warnings.push(
              'AWS marks some billing dates as estimated. These totals can change as billing settles.',
            )
          if (!result.costs.length)
            report.warnings.push('Cost Explorer returned no cost rows for this period.')
        } catch (error) {
          cancelled(options.signal)
          billingError = safeError(error, 'billing')
          if (['ABORTED', 'AUTH', 'MFA_REQUIRED', 'TIMEOUT'].includes(billingError.code))
            throw billingError
          report.warnings.push(billingError.message)
        }
        if (regions.length) {
          const metricStart = new Date(
            Math.max(requestedStart.getTime(), today.getTime() - 454 * DAY),
          )
          const activity: Activity = { start: isoDay(metricStart), end: report.end, regions: [] }
          let invocationSum = 0,
            errorSum = 0,
            invocationSeen = false,
            errorSeen = false
          for (const region of regions) {
            cancelled(options.signal)
            try {
              const result = await readLambda(
                source,
                region,
                metricStart,
                requestedEnd,
                options.signal,
              )
              activity.regions.push(region)
              if (result.invocations !== undefined) {
                invocationSum += result.invocations
                invocationSeen = true
              }
              if (result.errors !== undefined) {
                errorSum += result.errors
                errorSeen = true
              }
            } catch (error) {
              cancelled(options.signal)
              const safe = safeError(error, 'metrics')
              if (safe.code === 'ABORTED') throw safe
              report.warnings.push(`Lambda metrics for ${region} were omitted. ${safe.message}`)
            }
          }
          if (invocationSeen) activity.lambdaInvocations = invocationSum
          if (errorSeen) activity.lambdaErrors = errorSum
          if (metricStart > requestedStart)
            report.warnings.push(
              `Lambda metrics begin on ${isoDay(metricStart)} because older metrics have expired.`,
            )
          if (!invocationSeen && !errorSeen)
            report.warnings.push(
              'No Lambda datapoints were available in the selected regions. Missing data is left blank.',
            )
          if (activity.regions.length < regions.length)
            report.warnings.push(
              'Lambda totals cover only successfully queried regions and may be partial.',
            )
          const trailStart = new Date(
            Math.max(requestedStart.getTime(), today.getTime() - 89 * DAY),
          )
          if (trailStart < requestedEnd) {
            const allEvents = new Map<string, string>()
            let truncated = false,
              successfulRegions = 0
            for (const region of regions) {
              cancelled(options.signal)
              try {
                const result = await readTrail(
                  source,
                  region,
                  trailStart,
                  requestedEnd,
                  wait,
                  options.signal,
                )
                successfulRegions++
                truncated ||= result.truncated
                for (const [id, action] of result.events) allEvents.set(id, action)
              } catch (error) {
                cancelled(options.signal)
                const safe = safeError(error, 'events')
                if (safe.code === 'ABORTED') throw safe
                truncated = true
                report.warnings.push(
                  `CloudTrail events for ${region} were omitted. ${safe.message}`,
                )
              }
            }
            if (successfulRegions) {
              const actions = new Map<string, number>()
              for (const action of allEvents.values())
                actions.set(action, (actions.get(action) ?? 0) + 1)
              const topAction = [...actions].sort(
                (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
              )[0]?.[0]
              activity.trail = {
                start: isoDay(trailStart),
                end: report.end,
                writes: allEvents.size,
                ...(topAction ? { topAction } : {}),
                truncated,
              }
              report.warnings.push(
                `CloudTrail covers non-read management events from ${isoDay(trailStart)} through ${report.end}, with at most 200 recent events per selected region. This is a recent activity window.`,
              )
              if (truncated)
                report.warnings.push(
                  'CloudTrail is a partial sample. Its count is a lower bound and its top action describes only collected events.',
                )
            }
          } else
            report.warnings.push(
              'CloudTrail event history no longer covers the selected reporting year.',
            )
          report.activity = activity
        }
        cancelled(options.signal)
        if (
          !billingAvailable &&
          report.activity?.lambdaInvocations === undefined &&
          report.activity?.lambdaErrors === undefined &&
          !report.activity?.trail
        )
          throw (
            billingError ??
            new AwsCollectionError(
              'NO_DATA',
              'No AWS data was available. Try another profile or import a Cost Explorer CSV.',
            )
          )
        return report
      } finally {
        source.close?.()
      }
    },
  }
}

const collector = createAwsCollector()
export const collectReport = collector.collectReport
export const listProfiles = collector.listProfiles
