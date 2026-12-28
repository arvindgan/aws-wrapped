import { canonicalAwsService } from './csv-services.js'
import type { Report } from './types.js'

export type Item = { name: string; value: number }
export type Month = Item & { active: boolean; index: number }
export type Personality = {
  name: string
  quip: string
  reason: string
}

const aliases: Record<string, string> = {
  AmazonCloudWatch: 'CloudWatch',
  'Amazon Simple Storage Service': 'S3',
  'Amazon Elastic Compute Cloud - Compute': 'EC2',
  'EC2 - Other': 'EC2 Other',
  'Amazon Virtual Private Cloud': 'VPC',
  'Amazon Relational Database Service': 'RDS',
  'Amazon Elastic Kubernetes Service': 'EKS',
  'Amazon Elastic Container Service': 'ECS',
  'Amazon EC2 Container Registry (ECR)': 'ECR',
  'Amazon Elastic Load Balancing': 'Load Balancing',
  'Amazon Simple Queue Service': 'SQS',
  'Amazon Simple Notification Service': 'SNS',
  'Amazon Simple Email Service': 'SES',
  'AWS Key Management Service': 'KMS',
  'Amazon Managed Streaming for Apache Kafka': 'MSK',
  'Amazon Elastic File System': 'EFS',
  'Amazon DocumentDB (with MongoDB compatibility)': 'DocumentDB',
  'Amazon Managed Workflows for Apache Airflow': 'MWAA',
  'Amazon Managed Service for Prometheus': 'Prometheus',
  'Amazon SimpleDB': 'SimpleDB',
  'Amazon OpenSearch Service': 'OpenSearch',
  'AWS Certificate Manager': 'ACM',
  'AWS Private Certificate Authority': 'Private CA',
  'AWS Database Migration Service': 'DMS',
  'AWS Application Migration Service': 'MGN',
  'AWS Elastic Disaster Recovery': 'DRS',
  'Amazon Interactive Video Service': 'IVS',
  'AWS Elemental MediaConvert': 'MediaConvert',
  'AWS Elemental MediaLive': 'MediaLive',
  'AWS Elemental MediaPackage': 'MediaPackage',
  'Savings Plans for AWS Compute usage': 'Savings Plans',
}
const billingOnly =
  /^(?:All services|Other AWS services|Tax|Credits|Refunds|Savings Plans|Marketplace|Support(?: |$)|Premium Support)/
const monthNames = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Never use untrusted service labels as fallback text in a card. */
export function serviceName(raw: string): string {
  const safe = canonicalAwsService(raw)
  return safe ? (aliases[safe] ?? safe.replace(/^(AWS|Amazon) /, '')) : 'Other AWS services'
}

export const tiedCost = (a: number, b: number) =>
  a === b || Math.abs(a - b) <= Number.EPSILON * 64 * Math.max(Math.abs(a), Math.abs(b))
export const integer = (n: number) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n)
export const compact = (value: number) =>
  new Intl.NumberFormat('en-US', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(value)
export const pct = (ratio: number) =>
  new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 }).format(ratio)
export function money(value: number, currency: string, short = false) {
  const safeCurrency = /^[A-Z]{3}$/.test(currency) ? currency : 'USD'
  const price = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: safeCurrency,
    currencyDisplay: 'symbol',
    ...(short && Math.abs(value) >= 10000
      ? { notation: 'compact', minimumFractionDigits: 0, maximumFractionDigits: 2 }
      : {}),
  })
  if (value !== 0 && price.format(Math.abs(value)) === price.format(0)) {
    return (
      (value < 0 ? '−<' : '<') +
      price.format(10 ** -(price.resolvedOptions().maximumFractionDigits ?? 2))
    )
  }
  return price.format(value === 0 ? 0 : value)
}

export function shortDate(date: string, long = false) {
  return new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
    month: long ? 'long' : 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}
export function period(report: Pick<Report, 'start' | 'end' | 'year'>) {
  if (report.start === report.year + '-01-01' && report.end === report.year + '-12-31')
    return String(report.year)
  return (
    shortDate(report.start) +
    (report.start === report.end ? '' : ' – ' + shortDate(report.end)) +
    ', ' +
    report.year
  )
}

const places: Record<string, string> = {
  'us-east-1': 'N. Virginia',
  'us-east-2': 'Ohio',
  'us-west-1': 'N. California',
  'us-west-2': 'Oregon',
  'af-south-1': 'Cape Town',
  'ap-east-1': 'Hong Kong',
  'ap-east-2': 'Taipei',
  'ap-south-1': 'Mumbai',
  'ap-south-2': 'Hyderabad',
  'ap-northeast-1': 'Tokyo',
  'ap-northeast-2': 'Seoul',
  'ap-northeast-3': 'Osaka',
  'ap-southeast-1': 'Singapore',
  'ap-southeast-2': 'Sydney',
  'ap-southeast-3': 'Jakarta',
  'ap-southeast-4': 'Melbourne',
  'ap-southeast-5': 'Malaysia',
  'ap-southeast-6': 'New Zealand',
  'ap-southeast-7': 'Thailand',
  'ca-central-1': 'Canada Central',
  'ca-west-1': 'Calgary',
  'eu-central-1': 'Frankfurt',
  'eu-central-2': 'Zurich',
  'eu-north-1': 'Stockholm',
  'eu-south-1': 'Milan',
  'eu-south-2': 'Spain',
  'eu-west-1': 'Ireland',
  'eu-west-2': 'London',
  'eu-west-3': 'Paris',
  'il-central-1': 'Tel Aviv',
  'me-south-1': 'Bahrain',
  'me-central-1': 'UAE',
  'sa-east-1': 'São Paulo',
  'mx-central-1': 'Mexico',
}
export const place = (region: string) => (Object.hasOwn(places, region) ? places[region] : region)
const byValue = (a: Item, b: Item) => b.value - a.value || a.name.localeCompare(b.name)
const entries = (map: Map<string, number>) =>
  [...map].map(([name, value]) => ({ name, value })).sort(byValue)

function personality(
  services: Item[],
  activity: Report['activity'],
  months: Month[],
  total: number,
  hasCosts: boolean,
): Personality {
  const leader = services[0]?.name
  const map = new Map(services.map((item) => [item.name, item.value]))
  const spend = (name: string) => map.get(name) ?? 0
  if (!leader) {
    if (activity?.lambdaInvocations)
      return {
        name: 'The Event Maker',
        reason: 'Your Lambda functions handled events in the selected regions.',
        quip: 'Always ready for a callback.',
      }
    if (activity?.trail?.writes)
      return {
        name: 'The Operator',
        reason: 'CloudTrail recorded write events in your reporting window.',
        quip: 'Every now and then, you change things up.',
      }
    if (!hasCosts)
      return {
        name: 'The Cloud Explorer',
        reason: 'No billing totals were available for this recap.',
        quip: 'There’s more to the cloud than the bill.',
      }
    if (total <= 0)
      return {
        name: 'The Minimalist',
        reason: 'Your reported net cost was zero or below.',
        quip: 'The best line on a bill is a zero.',
      }
    return {
      name: 'The Timekeeper',
      reason: 'Your recap is based on period totals.',
      quip:
        months.length > 1 ? 'Keeping tabs, one month at a time.' : 'One snapshot is all it takes.',
    }
  }
  if (
    spend('CloudWatch') > spend('Lambda') &&
    !tiedCost(spend('CloudWatch'), spend('Lambda')) &&
    spend('Lambda') > 0 &&
    leader === 'CloudWatch'
  ) {
    return {
      name: 'The Log Collector',
      reason: 'CloudWatch cost more than Lambda.',
      quip: 'You gave the backstage crew top billing.',
    }
  }
  const identities: Record<string, [string, string]> = {
    CloudWatch: ['The Lookout', 'You even keep an eye on the things keeping an eye on things.'],
    S3: ['The Archivist', 'Somewhere in there, final_final_v3 is still going strong.'],
    Bedrock: ['The Prompt Poet', 'You had a way with words. And tokens.'],
    SageMaker: ['The Model Maker', 'You spent the year training for this.'],
    EKS: ['The Conductor', 'So many pods. One person holding the baton.'],
    ECS: ['The Ship Captain', 'You found a container for everything.'],
    EC2: ['The Fleet Captain', 'You like your servers where you can see them.'],
    'EC2 Other': ['The Side Quest', 'Even the extras got a starring role.'],
    Lambda: ['The Serverless DJ', 'Drop an event. Spin up a function. Repeat.'],
    DynamoDB: ['The Key Keeper', 'You know the value of a good key.'],
    RDS: ['The Record Keeper', 'Your relationships are strictly relational.'],
    VPC: ['The Networker', 'You always find a route back home.'],
    CloudFront: ['The Globe Trotter', 'You live life on the edge.'],
    'API Gateway': ['The Gatekeeper', 'So many requests, so little time.'],
    'Route 53': ['The Navigator', 'Always pointing people in the right direction.'],
    CodeBuild: ['The Builder', 'Another day, another build.'],
    SQS: ['The Queue Master', 'Everything in its own good time.'],
  }
  if (services.length >= 25)
    return {
      name: 'The Collector',
      reason: 'At least 25 distinct services had positive net costs.',
      quip: 'You treated the service catalog like a tasting menu.',
    }
  const [name, quip] =
    identities[leader] ??
    (services.length <= 2
      ? ['The Specialist', 'You know exactly what you like.']
      : ['The Cloud Explorer', 'You found your own corner of the cloud.'])
  return { name, quip, reason: leader + ' topped the recognized services by cost.' }
}

export type Trio = { services: Item[]; share: number }
export type Streak = { service: string; count: number; from: Month; to: Month; tied: boolean }
export type MonthChange = { from: Month; to: Month; change: number; tied?: boolean }
export type Weekend = {
  weekendAverage: number
  weekdayAverage: number
  change: number
  weekendDays: number
  weekdayDays: number
  start: string
  end: string
}
const DAY = 86_400_000

/** Percentages need a useful denominator. Currency precision makes this consistent
 * for zero-decimal currencies and currencies with three decimal places. */
function minorUnit(currency: string) {
  const code = /^[A-Z]{3}$/.test(currency) ? currency : 'USD'
  const digits =
    new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).resolvedOptions()
      .maximumFractionDigits ?? 2
  return 10 ** -digits
}

function calendarInsights(
  report: Report,
  allMonths: Month[],
  perDay: Map<string, number>,
  monthlyServices: Map<string, number>[],
) {
  const today = new Date().toISOString().slice(0, 10)
  const completeMonths = allMonths.filter((month) => {
    if (!month.active) return false
    const first = `${report.year}-${String(month.index + 1).padStart(2, '0')}-01`
    const last = new Date(Date.UTC(report.year, month.index + 1, 0)).toISOString().slice(0, 10)
    if (first < report.start || last > report.end || (report.source !== 'demo' && last >= today))
      return false
    if (report.granularity === 'MONTHLY') return true
    // An absent date is unknown. It must never be silently counted as a zero day.
    for (let time = Date.parse(first); time <= Date.parse(last); time += DAY) {
      if (!perDay.has(new Date(time).toISOString().slice(0, 10))) return false
    }
    return true
  })
  const complete = new Set(completeMonths.map((month) => month.index))
  let streak: Streak | undefined
  let current: Streak | undefined
  for (const month of allMonths) {
    const ranked = entries(monthlyServices[month.index]).filter(
      (item) => !billingOnly.test(item.name) && item.value > 0,
    )
    const leader = ranked[0]
    if (
      !complete.has(month.index) ||
      month.value <= 0 ||
      !leader ||
      (ranked[1] && tiedCost(leader.value, ranked[1].value))
    ) {
      current = undefined
      continue
    }
    current =
      current && current.service === leader.name && current.to.index + 1 === month.index
        ? { ...current, count: current.count + 1, to: month }
        : { service: leader.name, count: 1, from: month, to: month, tied: false }
    if (current.count < 2) continue
    if (!streak || current.count > streak.count) streak = { ...current, tied: false }
    else if (current.count === streak.count && current.from.index !== streak.from.index)
      streak.tied = true
  }
  const peakPositive = Math.max(0, ...completeMonths.map((month) => month.value))
  // Skip starts below 100 minor currency units or 5% of the largest complete month.
  // This avoids dramatic percentages generated by negligible or credit-cancelled bases.
  const minimumBase = Math.max(minorUnit(report.currency) * 100, peakPositive * 0.05)
  const compare = (from: Month, to: Month): MonthChange | undefined => {
    if (from.value < minimumBase || to.value <= 0) return undefined
    const change = (to.value - from.value) / from.value
    return Number.isFinite(change) && Math.abs(change) >= 0.01 && !tiedCost(from.value, to.value)
      ? { from, to, change }
      : undefined
  }
  let jump: MonthChange | undefined
  for (let i = 1; i < completeMonths.length; i++) {
    const from = completeMonths[i - 1],
      to = completeMonths[i]
    if (from.index + 1 !== to.index) continue
    const change = compare(from, to)
    if (!change || change.change <= 0) continue
    if (!jump || (change.change > jump.change && !tiedCost(change.change, jump.change)))
      jump = { ...change, tied: false }
    else if (tiedCost(change.change, jump.change)) jump.tied = true
  }
  // A two-month report would repeat the jump card. Keep the endpoint story for
  // reports with at least three complete months, even if the middle is not monotonic.
  const trend =
    completeMonths.length >= 3
      ? compare(completeMonths[0], completeMonths[completeMonths.length - 1])
      : undefined

  let weekend: Weekend | undefined
  if (report.granularity === 'DAILY') {
    const yesterday = new Date(Date.parse(today) - DAY).toISOString().slice(0, 10)
    const end = report.source === 'demo' || report.end < today ? report.end : yesterday
    const span = Math.round((Date.parse(end) - Date.parse(report.start)) / DAY) + 1
    if (span >= 28 && span <= 366) {
      let weekends = 0,
        weekdays = 0,
        weekendSum = 0,
        weekdaySum = 0,
        largest = 0
      let covered = true
      for (let time = Date.parse(report.start); time <= Date.parse(end); time += DAY) {
        const date = new Date(time)
        const value = perDay.get(date.toISOString().slice(0, 10))
        if (value === undefined || value < 0 || !Number.isFinite(value)) {
          covered = false
          break
        }
        largest = Math.max(largest, value)
        if (date.getUTCDay() === 0 || date.getUTCDay() === 6) {
          weekends++
          weekendSum += value
        } else {
          weekdays++
          weekdaySum += value
        }
      }
      const weekdayAverage = weekdays ? weekdaySum / weekdays : 0
      const weekendAverage = weekends ? weekendSum / weekends : 0
      const change = (weekendAverage - weekdayAverage) / weekdayAverage
      if (
        covered &&
        weekends >= 8 &&
        weekdays >= 20 &&
        weekdayAverage >= Math.max(minorUnit(report.currency) * 10, largest * 0.01) &&
        Number.isFinite(change) &&
        Math.abs(change) >= 0.01
      ) {
        weekend = {
          weekendAverage,
          weekdayAverage,
          change,
          weekendDays: weekends,
          weekdayDays: weekdays,
          start: report.start,
          end,
        }
      }
    }
  }
  return { completeMonths, streak, jump, trend, weekend }
}

/** Aggregate from the same rows for CSV, demo and AWS. Do not add headline totals twice.
 * Billing adjustments count toward the net cost. Service shares use the sum of positive
 * recognized service totals so credits cannot produce negative or >100% chart labels. */
export function analyze(report: Report) {
  const perService = new Map<string, number>(),
    perRegion = new Map<string, number>(),
    perDay = new Map<string, number>()
  const allMonths: Month[] = monthNames.map((name, index) => ({
    name,
    index,
    active: false,
    value: 0,
  }))
  const monthlyServices = allMonths.map(() => new Map<string, number>())
  let total = 0,
    compensation = 0
  const add = (map: Map<string, number>, name: string, amount: number) =>
    map.set(name, (map.get(name) ?? 0) + amount)
  for (const { amount, service, region, date } of report.costs) {
    const y = amount - compensation,
      t = total + y
    compensation = t - total - y
    total = t
    const month = allMonths[Number(date.slice(5, 7)) - 1]
    month.active = true
    month.value += amount
    if (report.granularity === 'DAILY') add(perDay, date, amount)
    const name = serviceName(service)
    add(perService, name, amount)
    add(monthlyServices[month.index], name, amount)
    if (region && /^[a-z]{2}(?:-[a-z]+)+-\d+$/.test(region)) add(perRegion, region, amount)
  }
  const positive = ({ value }: Item) => value > 0
  const costs = entries(perService)
  const services = costs.filter((item) => !billingOnly.test(item.name) && positive(item))
  const serviceBase = services.reduce((sum, item) => sum + item.value, 0)
  const months = allMonths.filter((m) => m.active)
  const peakMonth = months.reduce<Month | undefined>(
    (peak, month) => (!peak || month.value > peak.value ? month : peak),
    undefined,
  )
  const days = entries(perDay)
  const regions = entries(perRegion).filter(positive)
  const regionalBase = regions.reduce((sum, item) => sum + item.value, 0)
  const award = personality(services, report.activity, months, total, report.costs.length > 0)
  const monthlyAverage = months.length ? total / months.length : 0
  const top = services[0]
  const lamb = services.find((s) => s.name === 'Lambda')
  const watch = services.find((s) => s.name === 'CloudWatch')
  const watchVsLambda =
    watch && lamb && watch.value / lamb.value >= 1.05 && watch.value / lamb.value <= 1e6
      ? watch.value / lamb.value
      : undefined
  const dailyAverage = days.length ? total / days.length : 0
  const strongestDay = days.length > 1 && days[0].value > 0 ? days[0] : undefined
  const peakRatio =
    strongestDay &&
    dailyAverage > 0 &&
    Number.isFinite(strongestDay.value / dailyAverage) &&
    strongestDay.value > 1.045 * dailyAverage
      ? strongestDay.value / dailyAverage
      : undefined
  const trio: Trio | undefined =
    services.length >= 4 && serviceBase > 0
      ? {
          services: services.slice(0, 3),
          share: services.slice(0, 3).reduce((sum, item) => sum + item.value, 0) / serviceBase,
        }
      : undefined
  const calendar = calendarInsights(report, allMonths, perDay, monthlyServices)
  return {
    ...calendar,
    trio,
    services,
    serviceBase,
    costs,
    top,
    total: total === 0 ? 0 : total,
    hasCosts: report.costs.length > 0,
    regions,
    regionalBase,
    days,
    months,
    allMonths,
    peakMonth,
    monthlyAverage,
    strongestDay,
    peakRatio,
    watchVsLambda,
    award,
    report,
  }
}
export type Insights = ReturnType<typeof analyze>
