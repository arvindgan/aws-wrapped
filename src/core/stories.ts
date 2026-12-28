import { compact, integer, money, pct, tiedCost, place, shortDate, type Insights } from './insights'

export const paint = {
  iris: '#bba5ff',
  melon: '#ff964c',
  pop: '#ffb3df',
  lime: '#d6f77b',
  pool: '#98dfff',
  sand: '#ffe499',
  midnight: '#191623',
  milk: '#fff5de',
} as const
export type Tone = keyof typeof paint
export type SceneId =
  | 'intro'
  | 'guess'
  | 'top'
  | 'trio'
  | 'streak'
  | 'jump'
  | 'trend'
  | 'weekend'
  | 'spend'
  | 'peak'
  | 'region'
  | 'lambda'
  | 'trail'
  | 'roast'
  | 'personality'
export interface Scene {
  id: SceneId
  tone: Tone
  label: string
  title: string
  line: string
  body: string
  note?: string
  count?: number
}
export function quizOptions(insights: Insights) {
  // Stable scramble across renders and privacy changes.
  const options = insights.services.slice(0, 3).map((item) => item.name)
  const offset = (insights.report.year + insights.services.length + 1) % 3
  return [...options.slice(offset), ...options.slice(0, offset)]
}
const range = (start: string, end: string) => shortDate(start) + ' – ' + shortDate(end)
const factor = (ratio: number) =>
  ratio >= 1000 ? compact(ratio) + '×' : Number(ratio.toFixed(1)).toLocaleString('en-US') + '×'
const plural = (count: number, word: string) => word + (count === 1 ? '' : 's')

export function buildScenes(insights: Insights, showMoney = false): Scene[] {
  const {
    report,
    services,
    serviceBase,
    months,
    top,
    peakMonth,
    regions,
    regionalBase,
    total,
    strongestDay,
    peakRatio,
    watchVsLambda,
    award,
    trio,
    streak,
    jump,
    trend,
    weekend,
  } = insights
  const { activity, currency } = report
  const formatter = (n: number) => money(n, currency, true)
  const cards: Scene[] = []
  if (services.length)
    cards.push({
      id: 'intro',
      tone: 'iris',
      label: 'The lineup',
      title: integer(services.length),
      count: services.length,
      line: services.length === 1 ? 'AWS service on your bill.' : 'AWS services on your bill.',
      body:
        services.length === 1
          ? 'A solo act. No opening band.'
          : services.length >= 12
            ? 'That’s a whole festival lineup.'
            : 'Small lineup. Big plans.',
      note: 'Recognized services with a positive net cost',
    })
  if (services.length >= 3 && !tiedCost(services[0].value, services[1].value))
    cards.push({
      id: 'guess',
      tone: 'sand',
      label: 'Quick guess',
      title: 'Who took the top spot?',
      line: '',
      body: 'Which service cost you the most?',
    })
  if (top)
    cards.push({
      id: 'top',
      tone: 'melon',
      label: 'Your top services',
      title: top.name,
      line:
        services.length > 1 && tiedCost(top.value, services[1].value)
          ? 'tied for first place.'
          : services.length > 1
            ? 'got top billing.'
            : 'was your headline act.',
      body:
        pct(top.value / serviceBase) +
        ' of your ranked service costs.' +
        (showMoney ? ' That’s ' + formatter(top.value) + '.' : ''),
      note: 'Positive net service costs only',
    })
  if (trio)
    cards.push({
      id: 'trio',
      tone: 'lime',
      label: 'The power trio',
      title: pct(trio.share),
      line: 'of ranked costs. Just three services.',
      body:
        trio.services[0].name +
        ', ' +
        trio.services[1].name +
        ' and ' +
        trio.services[2].name +
        '. A trio with expensive taste.',
      note: 'Three largest positive net service totals',
    })
  if (peakMonth && months.length > 1 && peakMonth.value > 0) {
    const tied = months.some((m) => m !== peakMonth && tiedCost(m.value, peakMonth.value))
    const share = months.reduce((amount, m) => amount + Math.max(0, m.value), 0)
    cards.push({
      id: 'spend',
      tone: 'midnight',
      label: 'The monthly mix',
      title: peakMonth.name,
      line: tied ? 'tied for your highest bill.' : 'was your biggest month.',
      body: showMoney
        ? formatter(peakMonth.value) +
          ' in ' +
          peakMonth.name +
          '. ' +
          formatter(total) +
          ' net across the full report.'
        : pct(peakMonth.value / share) + ' of the total from positive months landed here.',
      note: 'Net cost by calendar month',
    })
  } else if (insights.hasCosts) {
    cards.push({
      id: 'spend',
      tone: 'midnight',
      label: 'Your bill',
      title: showMoney
        ? formatter(total)
        : total > 0
          ? 'On the books.'
          : total < 0
            ? 'In credit.'
            : 'Net zero.',
      line: showMoney ? 'net cost in this report.' : '',
      body:
        total < 0
          ? 'Credits and adjustments outweighed the charges.'
          : total === 0
            ? 'All the costs in this window add up to zero.'
            : 'Each bar shows the net cost for a month with data.',
      note: 'Net cost by calendar month',
    })
  }
  if (jump)
    cards.push({
      id: 'jump',
      tone: 'melon',
      label: 'The plot twist',
      title: '+' + pct(jump.change),
      line: jump.from.name + ' → ' + jump.to.name + '.',
      body:
        (jump.tied
          ? 'One of your largest month-to-month jumps.'
          : 'Your largest month-to-month jump.') + ' The sequel had a bigger budget.',
      note: 'Net cost · Comparable complete months · Small starting bills excluded',
    })
  if (strongestDay && peakRatio && peakRatio >= 1.2)
    cards.push({
      id: 'peak',
      tone: 'pop',
      label: 'Peak day',
      title: shortDate(strongestDay.name, true),
      line: 'hit ' + factor(peakRatio) + ' your daily average.',
      body: showMoney
        ? formatter(strongestDay.value) + ' in a single day. What did you ship?'
        : 'One day, one very loud bill. What did you ship?',
      note: 'Highest cost among reported days · UTC',
    })
  if (weekend)
    cards.push({
      id: 'weekend',
      tone: 'sand',
      label: 'The weekend shift',
      title: pct(Math.abs(weekend.change)) + (weekend.change > 0 ? ' more' : ' less'),
      line: 'per day on weekends.',
      body:
        weekend.change > 0
          ? 'Saturday and Sunday beat the weekday average. Your bill worked weekends.'
          : 'Saturday and Sunday came in below the weekday average. Even your bill had weekend plans.',
      note:
        'Daily net averages · ' +
        integer(weekend.weekendDays) +
        ' weekend days / ' +
        integer(weekend.weekdayDays) +
        ' weekdays · UTC',
    })
  if (regions.length) {
    const region = regions[0]
    const city = place(region.name)
    cards.push({
      id: 'region',
      tone: 'pool',
      label: 'Home region',
      title: city,
      line:
        regions.length > 1
          ? tiedCost(regions[1].value, region.value)
            ? 'tied for top region.'
            : 'was your cloud capital.'
          : 'was your one and only.',
      body:
        regions.length > 1
          ? pct(region.value / regionalBase) +
            ' of your ranked regional spend landed here, across ' +
            integer(regions.length) +
            ' regions in all.'
          : 'One region with positive net cost. No jet lag.',
      note: region.name + ' · Positive net region totals',
    })
  }
  if (streak)
    cards.push({
      id: 'streak',
      tone: 'pop',
      label: 'The longest residency',
      title: integer(streak.count) + ' months',
      count: streak.count,
      line: 'of ' + streak.service + ' at number one.',
      body: streak.from.name + ' through ' + streak.to.name + '. Some acts don’t leave the stage.',
      note:
        'Consecutive complete months · Untied service leader' +
        (streak.tied ? ' · Earliest of equal-length runs' : ''),
    })
  if (
    activity &&
    (activity.lambdaInvocations !== undefined || activity.lambdaErrors !== undefined)
  ) {
    const inv = activity.lambdaInvocations
    const count = inv ?? activity.lambdaErrors!
    const detail =
      inv !== undefined && activity.lambdaErrors !== undefined
        ? integer(activity.lambdaErrors) +
          ' reported ' +
          plural(activity.lambdaErrors, 'error') +
          '.'
        : ''
    cards.push({
      id: 'lambda',
      tone: 'lime',
      label: 'AWS Lambda',
      title: compact(count),
      count,
      line:
        inv !== undefined
          ? 'Lambda ' + plural(count, 'invocation') + '.'
          : 'reported Lambda ' + plural(count, 'error') + '.',
      body:
        (count >= 1000 ? integer(count) + ' to be exact. ' : '') +
        (detail || 'Across the regions with available data.'),
      note:
        range(activity.start, activity.end) +
        ' · ' +
        integer(activity.regions.length) +
        ' ' +
        plural(activity.regions.length, 'region') +
        ' queried',
    })
  }
  if (activity?.trail) {
    const { writes, topAction, truncated, start, end } = activity.trail
    cards.push({
      id: 'trail',
      tone: 'iris',
      label: 'CloudTrail · Recent activity',
      title: integer(writes) + (truncated ? '+' : ''),
      count: writes,
      line: 'write ' + plural(writes, 'event') + ' observed.',
      body:
        topAction && topAction !== 'OtherAction'
          ? topAction + ' was the most frequent action in your sample.'
          : 'From the recent management events available in your selected regions.',
      note: range(start, end) + ' · ' + (truncated ? 'Partial sample' : 'Recent window'),
    })
  }
  if (trend)
    cards.push({
      id: 'trend',
      tone: 'pool',
      label: 'The closing act',
      title: pct(Math.abs(trend.change)) + (trend.change > 0 ? ' up' : ' down'),
      line: 'From ' + trend.from.name + ' to ' + trend.to.name + '.',
      body:
        trend.change > 0
          ? 'Your latest complete month had a bigger bill than your first. The encore got expensive.'
          : 'Your latest complete month had a smaller bill than your first. A quieter closing act.',
      note: 'Net cost · First and latest complete months',
    })
  if (watchVsLambda) {
    cards.push({
      id: 'roast',
      tone: 'sand',
      label: 'A gentle roast',
      title: factor(watchVsLambda),
      line: 'as much on CloudWatch as on Lambda.',
      body: 'Apparently the real app was the logs we made along the way.',
    })
  } else if (top && services.length > 1) {
    const amount = pct(top.value / serviceBase)
    const punchlines: Record<string, string> = {
      S3: 'How many of those files are called “final”?',
      EC2: 'Some people rent apartments. You rent computers.',
      CloudWatch: 'You came. You saw. You logged the whole thing.',
      Lambda: 'So much for a function that takes a break between calls.',
      VPC: 'All those connections and you still prefer to work alone.',
      'EC2 Other': 'Even AWS put it in “Other”.',
      EKS: 'You really committed to the bit about needing Kubernetes.',
      Bedrock: 'You might want to stop saying “please” to the model.',
      DynamoDB: 'All that money and you still have to bring your own keys.',
    }
    cards.push({
      id: 'roast',
      tone: 'sand',
      label: 'A gentle roast',
      title: amount,
      line: 'of ranked costs went to ' + top.name + '.',
      body: punchlines[top.name] ?? 'There’s always one friend who orders the lobster.',
    })
  }
  cards.push({
    id: 'personality',
    tone: 'midnight',
    label: 'Your cloud personality',
    title: award.name,
    line: award.quip,
    body: award.reason,
  })
  return cards
}
