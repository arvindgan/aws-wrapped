import { describe, expect, it } from 'vitest'
import { analyze } from '../src/core/insights'
import { createDemoReport } from '../src/core/demo'
import { buildScenes, quizOptions, type SceneId } from '../src/core/stories'
import type { CostRow, Report } from '../src/core/types'

const lambda = 'AWS Lambda'
const watch = 'AmazonCloudWatch'
const s3 = 'Amazon Simple Storage Service'
const dynamo = 'Amazon DynamoDB'
function row(service: string, amount: number, date = '2025-01-02', region?: string): CostRow {
  return { service, amount, date, ...(region ? { region } : {}) }
}
function report(costs: CostRow[] = [], overrides: Partial<Report> = {}): Report {
  return {
    version: 1,
    source: 'csv',
    year: 2025,
    start: '2025-01-01',
    end: '2025-12-31',
    granularity: 'DAILY',
    currency: 'USD',
    metric: 'Imported cost',
    costs,
    warnings: [],
    ...overrides,
  }
}
const ids = (source: Report) => buildScenes(analyze(source)).map((scene) => scene.id)
const scene = (source: Report, id: SceneId, showMoney = false) =>
  buildScenes(analyze(source), showMoney).find((card) => card.id === id)

describe('recap story selection', () => {
  it('produces a complete fictional story with unique scene identifiers', () => {
    const result = ids(createDemoReport(2025))
    expect(result).toEqual([
      'intro',
      'guess',
      'top',
      'spend',
      'peak',
      'region',
      'lambda',
      'trail',
      'roast',
      'personality',
    ])
    expect(new Set(result).size).toBe(result.length)
  })

  it('supports one-service reports without a guessing game or generic roast', () => {
    expect(ids(report([row(lambda, 5)]))).toEqual(['intro', 'top', 'spend', 'personality'])
    expect(scene(report([row(lambda, 5)]), 'intro')?.line).toContain('service on your bill')
  })

  it('supports total-only imports with no service or activity stories', () => {
    expect(ids(report([row('All services', 5)]))).toEqual(['spend', 'personality'])
  })

  it('keeps empty reports free of invented bill and usage statistics', () => {
    const cards = buildScenes(analyze(report()))
    expect(cards.map((card) => card.id)).toEqual(['personality'])
    expect(JSON.stringify(cards)).not.toMatch(/net zero|net cost was zero|invocation/i)
  })

  it('keeps valid zero-cost bills distinct from missing data', () => {
    const source = report([row(lambda, 0)])
    expect(ids(source)).toEqual(['spend', 'personality'])
    expect(scene(source, 'spend')?.title.toLowerCase()).toContain('zero')
    expect(scene(source, 'spend')?.body).toContain('add up to zero')
  })

  it('describes negative bills as credit and keeps adjustments out of rankings', () => {
    const source = report([row('Credits', -10)])
    expect(ids(source)).toEqual(['spend', 'personality'])
    expect(scene(source, 'spend')?.title).toBe('In credit.')
    expect(scene(source, 'spend')?.body).toContain('Credits and adjustments')
  })

  it('uses real monthly data without inferring a most expensive day', () => {
    const source = report([row(lambda, 5, '2025-01-01'), row(lambda, 100, '2025-02-01')], {
      granularity: 'MONTHLY',
    })
    expect(ids(source)).not.toContain('peak')
    expect(scene(source, 'spend')?.title).toBe('February')
  })

  it('does not add a peak card for a small variation from average', () => {
    const source = report([row(lambda, 110, '2025-01-02'), row(lambda, 100, '2025-01-03')])
    expect(ids(source)).not.toContain('peak')
  })

  it('does not quiz the user when the largest service costs tie', () => {
    const source = report([row(lambda, 10), row(s3, 10), row(dynamo, 5)])
    expect(ids(source)).not.toContain('guess')
    expect(scene(source, 'top')?.line).toMatch(/tied/)
  })

  it('recognizes service ties despite binary decimal summation differences', () => {
    const source = report([
      row(lambda, 0.1),
      row(lambda, 0.2, '2025-01-03'),
      row(s3, 0.3),
      row(dynamo, 0.01),
    ])
    expect(ids(source)).not.toContain('guess')
    expect(scene(source, 'top')?.line).toMatch(/tied/)
  })

  it('recognizes monthly ties despite binary decimal summation differences', () => {
    const source = report([row(lambda, 0.1), row(s3, 0.2), row(lambda, 0.3, '2025-02-02')])
    expect(scene(source, 'spend')?.line).toMatch(/tied/)
  })

  it('does not describe one tied region as the unique winner', () => {
    const source = report([
      row(lambda, 0.1, '2025-01-02', 'us-east-1'),
      row(s3, 0.2, '2025-01-02', 'us-east-1'),
      row(lambda, 0.3, '2025-01-02', 'eu-west-1'),
    ])
    const card = scene(source, 'region')!
    expect(card.line + ' ' + card.body).toMatch(/tied|shared|joint/)
  })

  it('keeps the quiz answer set stable and limited to reported services', () => {
    const stats = analyze(report([row(lambda, 20), row(watch, 10), row(s3, 5), row(dynamo, 1)]))
    const first = quizOptions(stats)
    expect(first).toEqual(quizOptions(stats))
    expect(new Set(first)).toEqual(new Set(['Lambda', 'CloudWatch', 'S3']))
    expect(first).toHaveLength(3)
  })

  it('does not create currency strings in hidden-money scenes', () => {
    for (const currency of ['USD', 'EUR', 'INR', 'JPY', 'KWD']) {
      const demo = { ...createDemoReport(2025), currency }
      const cards = buildScenes(analyze(demo))
      expect(JSON.stringify(cards)).not.toMatch(/\$|€|₹|¥|KWD|10,463\.85|2,881\.42/)
      expect(
        buildScenes(analyze(demo), true).some((card) => /\$|€|₹|¥|KWD/.test(JSON.stringify(card))),
      ).toBe(true)
    }
  })

  it('changes monetary presentation without changing the available story sequence', () => {
    const stats = analyze(createDemoReport(2025))
    expect(buildScenes(stats, true).map((card) => card.id)).toEqual(
      buildScenes(stats, false).map((card) => card.id),
    )
  })

  it('does not infer NAT Gateway usage or waste from VPC costs', () => {
    const cards = buildScenes(
      analyze(report([row('Amazon Virtual Private Cloud', 500), row(lambda, 10)])),
    )
    expect(JSON.stringify(cards)).not.toMatch(/NAT|wast|idle|unused|saving/i)
  })

  it('preserves observed zero invocations as an activity card', () => {
    const source = report([], {
      activity: {
        start: '2025-11-01',
        end: '2025-12-31',
        regions: ['us-east-1'],
        lambdaInvocations: 0,
      },
    })
    expect(ids(source)).toEqual(['lambda', 'personality'])
    expect(scene(source, 'lambda')).toMatchObject({ title: '0', count: 0 })
    expect(scene(source, 'lambda')?.note).toContain('Nov 1 – Dec 31')
  })

  it('uses error-only metrics without inventing an invocation count', () => {
    const source = report([], {
      activity: {
        start: '2025-11-01',
        end: '2025-12-31',
        regions: ['us-east-1'],
        lambdaErrors: 12,
      },
    })
    const card = scene(source, 'lambda')!
    expect(card).toMatchObject({ title: '12', count: 12 })
    expect(card.line).toContain('errors')
    expect(JSON.stringify(card)).not.toMatch(/invocation/)
  })

  it('does not turn absent activity data into zero activity', () => {
    const source = report([], { activity: { start: '2025-11-01', end: '2025-12-31', regions: [] } })
    expect(ids(source)).toEqual(['personality'])
  })

  it('labels a CloudTrail sample with its shorter date window and lower-bound count', () => {
    const source = report([], {
      activity: {
        start: '2025-01-01',
        end: '2025-12-31',
        regions: ['us-east-1'],
        trail: {
          start: '2025-12-01',
          end: '2025-12-31',
          writes: 200,
          truncated: true,
          topAction: 'UpdateFunctionCode',
        },
      },
    })
    const card = scene(source, 'trail')!
    expect(card.title).toBe('200+')
    expect(card.note).toContain('Dec 1 – Dec 31')
    expect(card.note).toContain('Partial sample')
    expect(card.body).toContain('UpdateFunctionCode')
    expect(JSON.stringify(card)).not.toMatch(/deployment|annual|full year/i)
  })

  it('handles observed zero recent writes without omitting the card', () => {
    const source = report([], {
      activity: {
        start: '2025-01-01',
        end: '2025-12-31',
        regions: ['us-east-1'],
        trail: { start: '2025-12-01', end: '2025-12-31', writes: 0 },
      },
    })
    const card = scene(source, 'trail')!
    expect(card.title).toBe('0')
    expect(card.line).toContain('events observed')
    expect(card.body).not.toContain('Most frequent')
  })

  it('uses the explicit CloudWatch comparison only when grounded in reported costs', () => {
    const source = report([row(watch, 200), row(lambda, 100)])
    const card = scene(source, 'roast')!
    expect(card.title).toBe('2×')
    expect(card.line).toContain('CloudWatch as on Lambda')
  })

  it('keeps arbitrary service labels out of all card text', () => {
    const source = report([
      row('customer-prod', 99999),
      row('fictional-secret', 99999),
      row(lambda, 10),
    ])
    const cards = JSON.stringify(buildScenes(analyze(source), true))
    expect(cards).not.toMatch(/customer-prod|fictional-secret/)
  })
})
