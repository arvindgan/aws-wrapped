import { creator } from './author'
import { buildScenes, type SceneId, type Tone } from './stories'
import { compact, money, pct, place, type Insights } from './insights'

export type ShareScene = Exclude<SceneId, 'guess'>
export const publicShareUrl = creator.site
export const publicShareHost = new URL(publicShareUrl).hostname
// Compose URLs are deliberately constant. Recap details belong in the user's image/caption.
export const socialComposeLinks = {
  x:
    'https://x.com/intent/tweet?' +
    new URLSearchParams({
      text: 'What’s your cloud personality? Make your AWS Wrapped. #AWSWrapped',
      url: publicShareUrl,
    }),
  linkedin:
    'https://www.linkedin.com/sharing/share-offsite/?' +
    new URLSearchParams({ url: publicShareUrl }),
} as const
/** The only input to the public image renderer. Never attach a report or raw import here. */
export interface PublicCard {
  demo: boolean
  id: ShareScene
  tone: Tone
  label: string
  title: string
  caption: string
  description: string
  values: { label: string; value: string }[]
  columns?: { name: string; fraction: number; ratio: string }[]
  months?: {
    name: string
    positive: number
    negative: number
    highlight: boolean
    missing: boolean
  }[]
  coverage?: string
  total?: string
}

// Keep partial activity windows meaningful without publishing the user's reporting dates.
function coverage(label: string, dates: { start: string; end: string }) {
  const days = 1 + (Date.parse(dates.end) - Date.parse(dates.start)) / 86_400_000
  return label + ' · ' + days + '-day window'
}
const personal = (value: string) => value.replace(/\byour\b/g, 'my').replace(/\bYour\b/g, 'My')
export function publicCard(data: Insights, id: ShareScene, includeMoney = false): PublicCard {
  const { report, top, services, peakMonth, regions } = data
  const scene = buildScenes(data, false).find((s) => s.id === id)
  if (!scene) throw new Error('This card is unavailable in the current report.')
  const values: PublicCard['values'] = []
  const card: PublicCard = {
    id,
    demo: report.source === 'demo',
    tone: scene.tone,
    label: personal(scene.label),
    title: scene.title,
    caption: personal(scene.line),
    description: '',
    values,
  }
  if (includeMoney && data.hasCosts) card.total = money(data.total, report.currency)
  if (id === 'personality') {
    card.caption = ''
    card.description = scene.line
    if (top) values.push({ label: 'Top service', value: top.name })
    if (services.length > 0)
      values.push({ label: 'Billed services', value: String(services.length) })
    if (peakMonth && data.months.length > 1 && peakMonth.value > 0)
      values.push({ label: 'Peak month', value: peakMonth.name })
    if (report.activity?.lambdaInvocations !== undefined && values.length < 3) {
      values.push({ label: 'Lambda calls', value: compact(report.activity.lambdaInvocations) })
      card.coverage = coverage('Lambda in selected regions', report.activity)
    }
    if (!values.length && report.activity?.trail) {
      const trail = report.activity.trail
      values.push({
        label: 'Recent writes',
        value: compact(trail.writes) + (trail.truncated ? '+' : ''),
      })
      card.coverage = coverage(
        trail.truncated ? 'CloudTrail sample' : 'CloudTrail in selected regions',
        trail,
      )
    }
    if (!values.length)
      values.push({ label: 'Months in report', value: String(data.months.length) })
  } else if (id === 'top') {
    card.columns = services.slice(0, 5).map((s) => ({
      name: s.name,
      fraction: s.value / top.value,
      ratio: pct(s.value / data.serviceBase),
    }))
    card.description = 'Share of positive net costs for recognized services'
  } else if (id === 'spend') {
    const high = Math.max(0, ...data.months.map((m) => m.value)),
      low = Math.min(0, ...data.months.map((m) => m.value))
    const range = high - low || 1
    card.months = data.allMonths.map((m) => ({
      name: m.name.slice(0, 1),
      positive: Math.max(m.value, 0) / range,
      negative: Math.abs(Math.min(m.value, 0)) / range,
      highlight: m.index === peakMonth?.index,
      missing: !m.active,
    }))
    card.description = personal(scene.body)
  } else if (id === 'region') {
    // Never pass through an arbitrary region-like string from a hand-edited report.
    if (!regions.length || place(regions[0].name) === regions[0].name) {
      card.title = String(regions.length)
      card.caption =
        regions.length === 1 ? 'region with positive net cost.' : 'regions with positive net cost.'
      card.description = 'Home is where the cloud is.'
    } else card.description = personal(scene.body)
  } else if (id === 'trail') {
    // No raw action names, event details, regions or user-supplied labels.
    const trail = report.activity!.trail!
    card.description = card.coverage = coverage(
      trail.truncated ? 'Partial sample' : 'Recent activity',
      trail,
    )
  } else if (id === 'lambda') {
    const activity = report.activity!
    card.description = card.coverage = coverage('Selected AWS regions', activity)
  } else if (id === 'peak') {
    card.description = 'My most expensive day on AWS.'
  } else if (id === 'intro') {
    card.description = scene.body
  } else {
    card.description = scene.body
  }
  return card
}

export function shareCaption(card: PublicCard) {
  const intro = card.demo ? 'A fictional AWS account, wrapped.' : 'My AWS Wrapped'
  const line =
    card.id === 'personality'
      ? 'Cloud personality — ' + card.title + '.'
      : card.title + ' ' + card.caption
  const values = card.values.map(({ label, value }) => label + ' — ' + value)
  return [
    intro,
    line,
    ...values,
    card.coverage,
    card.total ? 'Net cost — ' + card.total : '',
    'What’s your cloud personality? ' + publicShareUrl,
    '#AWSWrapped by ' + creator.handle,
  ]
    .filter(Boolean)
    .join('\n')
}

/** Capability checks never open a share sheet or send anything. Invoke share on a click only. */
export function nativeSharePayload(
  card: PublicCard,
  file: File,
  canShare: (data: ShareData) => boolean,
): ShareData | undefined {
  const full = { title: 'AWS Wrapped', text: shareCaption(card), files: [file] }
  for (const payload of [full, { files: [file] }]) {
    try {
      if (canShare(payload)) return payload
    } catch {
      // Some browsers reject mixed file/text payloads but can still share the image.
    }
  }
  return undefined
}
