import { describe, expect, it } from 'vitest'
import { createDemoReport } from '../src/core/demo'
import { publicCard, shareCaption } from '../src/core/share'
import { analyze } from '../src/core/insights'
import { buildScenes } from '../src/core/stories'
import { validateReport } from '../src/core/validate-report'

describe('public images and captions', () => {
  const sample = createDemoReport(2025)
  const insights = analyze(sample)
  const cards = buildScenes(insights).filter((scene) => scene.id !== 'guess')
  for (const scene of cards) {
    if (scene.id === 'guess') continue
    const id = scene.id
    it('keeps money out of the ' + id + ' image by default', () => {
      const safe = publicCard(insights, id)
      expect(safe.demo).toBe(true)
      expect(safe).not.toHaveProperty('report')
      expect(safe).not.toHaveProperty('period')
      expect(safe).not.toHaveProperty('year')
      expect(safe).not.toHaveProperty('total')
      expect(safe).not.toHaveProperty('costs')
      expect(JSON.stringify(safe)).not.toMatch(
        /USD|\$|10463|10,463|2881|2,881|UpdateFunctionCode|us-east-1/,
      )
      expect(shareCaption(safe)).toContain('@arvtalkscloud')
      expect(shareCaption(safe).match(/https?:\/\/\S+/g)).toEqual(['https://awswrapped.com'])
      expect(shareCaption(safe)).toContain('fictional')
      const visible = publicCard(insights, id, true)
      expect(visible.total).toMatch(/^\$/)
      expect(shareCaption(visible)).toContain(visible.total!)
      expect(publicCard(insights, id)).toEqual(safe)
    })
  }
  it('does not pass imported labels into public images, captions or region names', () => {
    const report = validateReport({
      ...sample,
      source: 'csv',
      profile: 'private-name',
      warnings: ['private-warning'],
      metric: 'private-metric',
      costs: [
        {
          service: 'private-service',
          region: 'zz-confidential-1',
          date: sample.start,
          amount: 550,
        },
        { service: 'AWS Lambda', date: sample.start, amount: 2 },
      ],
      activity: {
        ...sample.activity,
        trail: { ...sample.activity!.trail, topAction: 'PrivateAction' },
      },
    })
    const stats = analyze(report)
    for (const scene of buildScenes(stats)) {
      if (scene.id === 'guess') continue
      const safe = publicCard(stats, scene.id)
      expect(JSON.stringify(safe) + shareCaption(safe)).not.toMatch(/private|confidential|550|552/i)
    }
  })
  it('does not infer a zero bill or include money without billing coverage', () => {
    const result = publicCard(analyze({ ...sample, costs: [] }), 'personality', true)
    expect(result).not.toHaveProperty('total')
    expect(result.values.map((s) => s.label)).not.toContain('Billed services')
  })
  it('describes partial activity by duration without sharing reporting dates', () => {
    const activity = { ...sample.activity!, start: '2025-10-01' }
    const stats = analyze({ ...sample, source: 'aws', costs: [], activity })
    for (const id of ['lambda', 'personality'] as const) {
      const card = publicCard(stats, id)
      expect(card.coverage).toContain('92-day window')
      expect(shareCaption(card)).toContain('92-day window')
      expect(shareCaption(card)).not.toMatch(/Oct 1|Dec 31|2025/)
    }
    const trailData = analyze({
      ...sample,
      source: 'aws',
      costs: [],
      activity: { ...activity, lambdaInvocations: undefined, lambdaErrors: undefined },
    })
    for (const id of ['trail', 'personality'] as const) {
      const card = publicCard(trailData, id)
      expect(card.coverage).toContain('90-day window')
      expect(shareCaption(card)).toContain('90-day window')
      expect(shareCaption(card)).not.toMatch(/Oct 3|Dec 31|2025/)
    }
  })
  it('avoids claiming CloudWatch costs more than Lambda in a rounding tie', () => {
    const stats = analyze({
      ...sample,
      costs: [
        { date: sample.start, service: 'AmazonCloudWatch', amount: 0.1 + 0.2 },
        { date: sample.start, service: 'AWS Lambda', amount: 0.3 },
      ],
    })
    expect(stats.award.name).not.toBe('The Log Collector')
  })
  it('cannot export an unavailable story', () => {
    expect(() => publicCard(analyze({ ...sample, costs: [] }), 'spend')).toThrow('unavailable')
  })
})
