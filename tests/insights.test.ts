import { describe, expect, it } from 'vitest'
import {
  analyze,
  compact,
  integer,
  money,
  pct,
  period,
  place,
  serviceName,
  shortDate,
} from '../src/core/insights'
import { createDemoReport } from '../src/core/demo'
import type { CostRow, Report } from '../src/core/types'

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
function row(service: string, amount: number, date = '2025-01-02', region?: string): CostRow {
  return { service, amount, date, ...(region ? { region } : {}) }
}
const lambda = 'AWS Lambda'
const s3 = 'Amazon Simple Storage Service'
const watch = 'AmazonCloudWatch'

function displayFields(value: ReturnType<typeof analyze>) {
  // The report itself is the caller's input. These fields are public, derived story text.
  return {
    costs: value.costs,
    services: value.services,
    top: value.top,
    award: value.award,
    regions: value.regions,
  }
}

describe('billing insights', () => {
  it('includes credits in net cost while keeping service shares within 100 percent', () => {
    const result = analyze(report([row(lambda, 100), row(s3, 20), row('Credits', -45)]))
    expect(result.total).toBe(75)
    expect(result.serviceBase).toBe(120)
    expect(result.services).toEqual([
      { name: 'Lambda', value: 100 },
      { name: 'S3', value: 20 },
    ])
    expect(result.services.every((service) => service.value / result.serviceBase <= 1)).toBe(true)
    expect(
      result.services.reduce((sum, service) => sum + service.value / result.serviceBase, 0),
    ).toBeCloseTo(1)
  })

  it('ranks service net totals rather than their largest individual charge', () => {
    const result = analyze(
      report([
        row(lambda, 100),
        row(lambda, -95, '2025-01-03'),
        row(s3, 20),
        row('Amazon DynamoDB', 0),
        row('AmazonCloudWatch', -3),
      ]),
    )
    expect(result.total).toBe(22)
    expect(result.top).toEqual({ name: 'S3', value: 20 })
    expect(result.services.map((service) => service.name)).toEqual(['S3', 'Lambda'])
    expect(result.costs.find((service) => service.name === 'CloudWatch')?.value).toBe(-3)
  })

  it('keeps support, taxes, commitments and marketplace charges out of service personalities', () => {
    const result = analyze(
      report([
        row('Tax', 500),
        row('AWS Support (Enterprise)', 400),
        row('AWS Marketplace', 300),
        row('Savings Plans for AWS Compute usage', 200),
        row(lambda, 5),
      ]),
    )
    expect(result.total).toBe(1405)
    expect(result.services).toEqual([{ name: 'Lambda', value: 5 }])
    expect(result.award.name).toBe('The Serverless DJ')
  })

  it('combines service aliases before ranking and summing', () => {
    const result = analyze(report([row('S3', 5), row(s3, 7), row('Lambda', 8), row(lambda, 3)]))
    expect(result.services).toEqual([
      { name: 'S3', value: 12 },
      { name: 'Lambda', value: 11 },
    ])
    expect(result.total).toBe(23)
  })

  it('uses alphabetic service ordering when costs tie', () => {
    const result = analyze(report([row(s3, 10), row(lambda, 10), row(watch, 10)]))
    expect(result.services.map((service) => service.name)).toEqual(['CloudWatch', 'Lambda', 'S3'])
    expect(result.award.name).toBe('The Lookout')
  })

  it('does not make a service ranking from total-only CSV data', () => {
    const result = analyze(report([row('All services', 123)]))
    expect(result.total).toBe(123)
    expect(result.services).toEqual([])
    expect(result.top).toBeUndefined()
    expect(result.award.name).toBe('The Timekeeper')
  })

  it('marks only observed months as active and excludes missing months from the average', () => {
    const result = analyze(report([row(lambda, 12, '2025-01-02'), row(lambda, 30, '2025-03-02')]))
    expect(result.months.map((month) => month.name)).toEqual(['January', 'March'])
    expect(result.allMonths).toHaveLength(12)
    expect(result.allMonths[1]).toMatchObject({ name: 'February', active: false, value: 0 })
    expect(result.monthlyAverage).toBe(21)
    expect(result.peakMonth).toMatchObject({ name: 'March', value: 30 })
  })

  it('preserves an explicitly observed zero month', () => {
    const result = analyze(
      report([row(lambda, 0, '2025-01-01'), row(lambda, 40, '2025-02-01')], {
        granularity: 'MONTHLY',
      }),
    )
    expect(result.months).toHaveLength(2)
    expect(result.monthlyAverage).toBe(20)
    expect(result.allMonths[0]).toMatchObject({ active: true, value: 0 })
  })

  it('does not invent daily statistics from monthly rows', () => {
    const result = analyze(
      report([row(lambda, 10, '2025-01-01'), row(lambda, 100, '2025-02-01')], {
        granularity: 'MONTHLY',
      }),
    )
    expect(result.days).toEqual([])
    expect(result.strongestDay).toBeUndefined()
    expect(result.peakRatio).toBeUndefined()
  })

  it('aggregates multiple services and regions into one daily cost', () => {
    const result = analyze(
      report([
        row(lambda, 10, '2025-01-02', 'us-east-1'),
        row(lambda, 5, '2025-01-02', 'us-west-2'),
        row(s3, 5, '2025-01-02', 'us-east-1'),
        row(lambda, 10, '2025-01-03', 'us-east-1'),
      ]),
    )
    expect(result.days).toEqual([
      { name: '2025-01-02', value: 20 },
      { name: '2025-01-03', value: 10 },
    ])
    expect(result.strongestDay?.name).toBe('2025-01-02')
    expect(result.peakRatio).toBeCloseTo(4 / 3)
    expect(result.regions).toEqual([
      { name: 'us-east-1', value: 25 },
      { name: 'us-west-2', value: 5 },
    ])
    expect(result.regionalBase).toBe(30)
  })

  it('keeps absent region data absent and excludes nonpositive region totals', () => {
    const result = analyze(
      report([
        row(lambda, 50),
        row(lambda, 20, '2025-01-02', 'us-east-1'),
        row(s3, -20, '2025-01-03', 'us-east-1'),
        row(s3, 4, '2025-01-03', 'eu-west-1'),
      ]),
    )
    expect(result.total).toBe(54)
    expect(result.regions).toEqual([{ name: 'eu-west-1', value: 4 }])
    expect(result.regionalBase).toBe(4)
  })

  it('avoids claiming a peak from a single day', () => {
    const result = analyze(report([row(lambda, 100), row(s3, 2)]))
    expect(result.days).toHaveLength(1)
    expect(result.strongestDay).toBeUndefined()
    expect(result.peakRatio).toBeUndefined()
  })

  it('uses deterministic date ordering for equally expensive days', () => {
    const result = analyze(report([row(lambda, 100, '2025-04-30'), row(lambda, 100, '2025-02-28')]))
    expect(result.strongestDay?.name).toBe('2025-02-28')
    expect(result.peakRatio).toBeUndefined()
    expect(result.peakMonth?.name).toBe('February')
  })

  it('does not produce a positive peak ratio from zero or negative overall costs', () => {
    for (const adjustment of [-10, -20]) {
      const result = analyze(report([row(lambda, 10), row('Credits', adjustment, '2025-01-03')]))
      expect(result.peakRatio).toBeUndefined()
    }
  })

  it('keeps valid zero and negative reports finite', () => {
    for (const amount of [0, -0, -5]) {
      const result = analyze(report([row(lambda, amount)]))
      expect(Number.isFinite(result.total)).toBe(true)
      expect(Number.isFinite(result.monthlyAverage)).toBe(true)
      expect(result.serviceBase).toBe(0)
      expect(result.regionalBase).toBe(0)
      expect(result.award.name).toBe('The Minimalist')
      expect(Object.is(result.total, -0)).toBe(false)
    }
  })

  it('retains an actual positive subnanodollar total and service', () => {
    const result = analyze(report([row(lambda, 5e-10)]))
    expect(result.total).toBe(5e-10)
    expect(result.top).toEqual({ name: 'Lambda', value: 5e-10 })
  })

  it('keeps large supported amounts finite across totals and ratios', () => {
    const result = analyze(
      report([
        row(lambda, 1e18, '2025-01-02', 'us-east-1'),
        row(s3, 5e17, '2025-01-03', 'us-west-2'),
      ]),
    )
    for (const value of [
      result.total,
      result.serviceBase,
      result.regionalBase,
      result.monthlyAverage,
      result.peakRatio,
    ]) {
      expect(Number.isFinite(value)).toBe(true)
    }
    expect(result.total).toBe(1.5e18)
    expect(result.services.every((service) => service.value / result.serviceBase <= 1)).toBe(true)
  })

  it('omits a nonfinite daily ratio after extreme cancellation', () => {
    const result = analyze(
      report([
        row(lambda, 1e12, '2025-01-02'),
        row('Credits', -1e12, '2025-01-03'),
        row(s3, 1e-300, '2025-01-04'),
      ]),
    )
    expect(result.peakRatio === undefined || Number.isFinite(result.peakRatio)).toBe(true)
  })

  it('does not mutate caller rows, dates, warnings or activity', () => {
    const source = report([row(s3, 5), row(lambda, 10)], {
      warnings: ['Imported coverage is partial.'],
      activity: {
        start: '2025-06-01',
        end: '2025-12-31',
        regions: ['us-east-1'],
        lambdaInvocations: 8,
      },
    })
    const original = structuredClone(source)
    analyze(source)
    expect(source).toEqual(original)
  })
})

describe('service vocabulary and grounded personalities', () => {
  it.each([
    ['AWS Lambda', 'Lambda'],
    ['EC2-Instances', 'EC2'],
    ['Amazon Simple Storage Service', 'S3'],
    ['AmazonCloudWatch', 'CloudWatch'],
    ['Amazon API Gateway', 'API Gateway'],
    ['Amazon EC2 Container Registry (ECR)', 'ECR'],
  ])('maps %s to the trusted public name %s', (raw, expected) => {
    expect(serviceName(raw)).toBe(expected)
  })

  it.each([
    'customer-prod',
    'finance@fictional.example',
    '123456789012',
    'arn:aws:s3:::fictional',
    '<script>alert(1)</script>',
    '__proto__',
    'constructor',
    'toString',
    '',
  ])('masks unfamiliar service text %s', (raw) => {
    expect(serviceName(raw)).toBe('Other AWS services')
  })

  it('combines unknown services and excludes private labels from derived story fields', () => {
    const result = analyze(
      report([row('customer-prod', 999), row('fictional-secret-project', 1), row(lambda, 10)]),
    )
    expect(result.costs).toContainEqual({ name: 'Other AWS services', value: 1000 })
    expect(result.top).toEqual({ name: 'Lambda', value: 10 })
    const display = JSON.stringify(displayFields(result))
    expect(display).not.toContain('customer-prod')
    expect(display).not.toContain('fictional-secret-project')
  })

  it('only gives the logging comparison when both services have positive costs', () => {
    expect(analyze(report([row(watch, 200)])).watchVsLambda).toBeUndefined()
    expect(analyze(report([row(watch, 200), row(lambda, 0)])).watchVsLambda).toBeUndefined()
    expect(analyze(report([row(watch, 200), row(lambda, -1)])).watchVsLambda).toBeUndefined()
    expect(analyze(report([row(watch, 200), row(lambda, 100)])).watchVsLambda).toBe(2)
  })

  it('omits negligible or numerically extreme logging comparisons', () => {
    expect(analyze(report([row(watch, 104), row(lambda, 100)])).watchVsLambda).toBeUndefined()
    expect(analyze(report([row(watch, 105), row(lambda, 100)])).watchVsLambda).toBe(1.05)
    expect(analyze(report([row(watch, 1e9), row(lambda, 1)])).watchVsLambda).toBeUndefined()
  })

  it('bases logging personality on the top service', () => {
    expect(analyze(report([row(watch, 200), row(lambda, 100)])).award.name).toBe(
      'The Log Collector',
    )
    expect(analyze(report([row(s3, 300), row(watch, 200), row(lambda, 100)])).award.name).toBe(
      'The Archivist',
    )
  })

  it('does not label unavailable billing as zero-cost spending', () => {
    const result = analyze(report())
    expect(result.hasCosts).toBe(false)
    expect(result.services).toEqual([])
    expect(result.months).toEqual([])
    expect(result.award.reason.toLowerCase()).not.toMatch(
      /net cost was zero|cost was zero|cost was.*below/,
    )
  })

  it('does not label an activity-only report with zero datapoints as free spending', () => {
    const result = analyze(
      report([], {
        activity: {
          start: '2025-11-01',
          end: '2025-12-31',
          regions: ['us-east-1'],
          lambdaInvocations: 0,
          lambdaErrors: 0,
        },
      }),
    )
    expect(result.hasCosts).toBe(false)
    expect(result.report.activity?.lambdaInvocations).toBe(0)
    expect(result.award.reason.toLowerCase()).not.toMatch(
      /net cost was zero|cost was zero|cost was.*below/,
    )
  })

  it('supports activity-only results while preserving their actual shorter coverage', () => {
    const activity = {
      start: '2025-11-01',
      end: '2025-12-31',
      regions: ['us-east-1'],
      lambdaInvocations: 10,
    }
    const result = analyze(report([], { activity }))
    expect(result.award.name).toBe('The Event Maker')
    expect(result.report.activity).toEqual(activity)
    expect(result.report.activity).not.toHaveProperty('lambdaErrors')
  })

  it('preserves sampled CloudTrail limits and never infers annual deployments', () => {
    const trail = {
      start: '2025-12-01',
      end: '2025-12-31',
      writes: 200,
      topAction: 'UpdateFunctionCode',
      truncated: true,
    }
    const result = analyze(
      report([], {
        activity: { start: '2025-01-01', end: '2025-12-31', regions: ['us-east-1'], trail },
      }),
    )
    expect(result.award.name).toBe('The Operator')
    expect(result.report.activity?.trail).toEqual(trail)
    expect(JSON.stringify(result.award)).not.toMatch(/deployment|annual|year/i)
  })
})

describe('display formatting', () => {
  it('preserves small positive monetary values visibly', () => {
    expect(money(0.00001, 'USD')).toBe('<$0.01')
    expect(money(0.1, 'JPY')).toBe('<¥1')
    expect(money(0.00001, 'KWD')).toContain('0.001')
  })

  it('formats currency, compact amounts, credits and negative zero', () => {
    expect(money(1234.56, 'USD')).toBe('$1,234.56')
    expect(money(-1234.56, 'USD')).toBe('-$1,234.56')
    expect(money(-0, 'USD')).toBe('$0.00')
    expect(money(1e6, 'USD', true)).toBe('$1M')
    expect(money(12, 'invalid')).toBe('$12.00')
    expect(money(12, 'EUR')).toBe('€12.00')
  })

  it('formats large counts and fractions consistently', () => {
    expect(integer(84312964)).toBe('84,312,964')
    expect(compact(84312964)).toBe('84.3M')
    expect(pct(0.125)).toBe('12.5%')
  })

  it('uses UTC calendar dates at year boundaries and leap days', () => {
    expect(shortDate('2024-02-29')).toBe('Feb 29')
    expect(shortDate('2025-01-01', true)).toBe('January 1')
    expect(shortDate('2025-12-31')).toBe('Dec 31')
  })

  it('distinguishes complete-year, partial-year and single-day periods', () => {
    expect(period({ start: '2025-01-01', end: '2025-12-31', year: 2025 })).toBe('2025')
    expect(period({ start: '2025-06-01', end: '2025-11-30', year: 2025 })).toBe(
      'Jun 1 – Nov 30, 2025',
    )
    expect(period({ start: '2025-06-01', end: '2025-06-01', year: 2025 })).toBe('Jun 1, 2025')
  })

  it('uses friendly region names and retains unfamiliar valid region codes', () => {
    expect(place('us-east-1')).toBe('N. Virginia')
    expect(place('ap-south-1')).toBe('Mumbai')
    expect(place('eu-fictional-1')).toBe('eu-fictional-1')
  })
})

describe('fictional demo report', () => {
  it('is deterministic, independent of local credentials and freshly allocated', () => {
    const first = createDemoReport(2025)
    const second = createDemoReport(2025)
    expect(first).toEqual(second)
    expect(first).not.toBe(second)
    expect(first.costs).not.toBe(second.costs)
    first.costs[0].amount = -999
    expect(second.costs[0].amount).toBeGreaterThan(0)
  })

  it.each([
    [2024, 366],
    [2025, 365],
  ] as const)('covers all %i dates with %i unique days', (year, days) => {
    const demo = createDemoReport(year)
    expect(demo).toMatchObject({
      source: 'demo',
      start: `${year}-01-01`,
      end: `${year}-12-31`,
      year,
    })
    const dates = new Set(demo.costs.map((cost) => cost.date))
    expect(dates.size).toBe(days)
    expect(dates.has(`${year}-02-29`)).toBe(year === 2024)
    expect(
      demo.costs.every(
        (cost) =>
          cost.date >= demo.start &&
          cost.date <= demo.end &&
          Number.isFinite(cost.amount) &&
          cost.amount > 0,
      ),
    ).toBe(true)
  })

  it('has consistent aggregate costs, top service and intentionally expensive day', () => {
    const result = analyze(createDemoReport(2025))
    expect(result.total).toBeCloseTo(10463.85, 8)
    expect(result.services).toHaveLength(14)
    expect(result.top?.name).toBe('CloudWatch')
    expect(result.top?.value).toBeCloseTo(2881.42, 8)
    expect(result.strongestDay?.name).toBe('2025-10-14')
    expect(result.award.name).toBe('The Log Collector')
    expect(result.services.reduce((sum, item) => sum + item.value, 0)).toBeCloseTo(result.total, 8)
  })

  it('preserves annual totals across leap and non-leap years', () => {
    const leap = analyze(createDemoReport(2024))
    const ordinary = analyze(createDemoReport(2025))
    expect(leap.total).toBeCloseTo(ordinary.total, 8)
    for (const service of ordinary.services) {
      expect(leap.services.find((item) => item.name === service.name)?.value).toBeCloseTo(
        service.value,
        8,
      )
    }
  })

  it('uses a recent CloudTrail sample and starts Bedrock costs in September', () => {
    const demo = createDemoReport(2025)
    expect(demo.activity?.trail).toMatchObject({
      start: '2025-10-03',
      end: '2025-12-31',
      writes: 346,
    })
    expect(
      demo.costs
        .filter((cost) => cost.service === 'Amazon Bedrock')
        .every((cost) => cost.date >= '2025-09-01'),
    ).toBe(true)
    expect(demo.activity?.lambdaErrors).toBeLessThan(demo.activity!.lambdaInvocations!)
  })

  it('contains aggregate fields and no account, credential or resource identifiers', () => {
    const demo = createDemoReport(2025)
    const serialized = JSON.stringify(demo)
    expect(serialized).not.toMatch(
      /arn:|AKIA|ASIA|accessKey|secretAccessKey|sessionToken|accountId|resourceName|profile|customer/i,
    )
    expect(
      demo.costs.every(
        (cost) => Object.keys(cost).sort().join(',') === 'amount,date,region,service',
      ),
    ).toBe(true)
  })
})
