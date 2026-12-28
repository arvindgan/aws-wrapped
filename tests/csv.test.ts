import { readFileSync } from 'node:fs'
import { describe, expect, it, vi, afterEach } from 'vitest'
import { availableCsvYears, MAX_CSV_BYTES, parseCostCsv } from '../src/core/csv'
import { canonicalAwsService } from '../src/core/csv-services'

const monthly = `Service,Amazon Simple Storage Service($),AWS Lambda($),Total costs($)
Service total,30,70,100
2025-01-01,10,20,30
2025-02-01,20,50,70`
const transposed = `Service,Service total,January 2025,February 2025
Total costs,100,30,70
S3,30,10,20
Lambda,70,20,50`
const sum = (text: string) => parseCostCsv(text).costs.reduce((n, row) => n + row.amount, 0)

afterEach(() => vi.useRealTimers())

describe('Cost Explorer CSV importer', () => {
  it('reads the documented dates-as-rows layout without counting totals twice', () => {
    const report = parseCostCsv(monthly)
    expect(report).toMatchObject({
      source: 'csv',
      version: 1,
      year: 2025,
      currency: 'USD',
      start: '2025-01-01',
      end: '2025-02-28',
      granularity: 'MONTHLY',
      metric: 'Imported cost',
    })
    expect(report.costs).toHaveLength(4)
    expect(sum(monthly)).toBe(100)
    expect(report.costs.map((c) => c.service)).toContain('AWS Lambda')
  })

  it('reads the transposed console table with canonical names and the same total', () => {
    expect(parseCostCsv(transposed).costs).toEqual(parseCostCsv(monthly).costs)
    expect(sum(transposed)).toBe(100)
  })

  it('reads a BOM, Windows line endings, trailing blank lines and quoted headers', () => {
    const csv =
      '\uFEFF"Service","AWS Lambda($)","Total costs($)"\r\n"Service total","4","4"\r\n"2025-01-02","4","4"\r\n\r\n'
    expect(sum(csv)).toBe(4)
    expect(parseCostCsv(csv).granularity).toBe('DAILY')
  })

  it('keeps daily dates and accurate inclusive bounds', () => {
    const csv = 'Service,Lambda($),Total costs($)\n2025-05-02,1,1\n2025-05-03,2,2'
    expect(parseCostCsv(csv)).toMatchObject({
      start: '2025-05-02',
      end: '2025-05-03',
      granularity: 'DAILY',
    })
  })

  it('preserves negative credits and subcent precision', () => {
    const csv =
      'Service,S3($),Credit($),Total costs($)\n2025-05-02,10.000000000000001,-2.123456789012345,7.876543210987656'
    const report = parseCostCsv(csv)
    expect(report.costs.find((row) => row.service === 'Credits')?.amount).toBe(-2.123456789012345)
    expect(sum(csv)).toBeCloseTo(7.876543210987656, 12)
  })

  it('supports quoted thousands, scientific notation and accounting negatives', () => {
    const csv = 'Service,S3(USD),Credits(USD),Total costs(USD)\n2025-01-02,"$1,200.50",(200.50),1e3'
    expect(sum(csv)).toBe(1000)
  })

  it('handles empty and dash cells as zero costs', () => {
    expect(sum('Service,S3($),Lambda($),Total costs($)\n2025-01-02,,-,0')).toBe(0)
  })

  it('imports total-only files while disclosing missing service detail', () => {
    const report = parseCostCsv('Date,Total costs(USD)\n2025-01-02,7\n2025-01-03,4\nTotal costs,11')
    expect(report.costs.every((row) => row.service === 'All services')).toBe(true)
    expect(report.warnings.join(' ')).toMatch(/total costs only/)
    expect(report.costs.reduce((n, row) => n + row.amount, 0)).toBe(11)
  })

  it('supports transposed total-only files', () => {
    expect(sum('Service,2025-01,2025-02,Service total\nTotal costs,7,4,11')).toBe(11)
  })

  it('selects the latest year by default and filters before building the recap', () => {
    const csv = 'Service,S3($)\n2024-12-01,3\n2025-01-01,7'
    expect(availableCsvYears(csv)).toEqual([2025, 2024])
    expect(parseCostCsv(csv).costs).toHaveLength(1)
    expect(parseCostCsv(csv).costs[0].amount).toBe(7)
    expect(parseCostCsv(csv, 2024).costs[0].amount).toBe(3)
    expect(() => parseCostCsv(csv, 2023)).toThrow(/selected year/)
  })

  it('preserves EUR instead of implying USD', () => {
    const csv = 'Service,S3(EUR),Total costs(EUR)\n2025-01-02,€7.2,€7.2'
    expect(parseCostCsv(csv).currency).toBe('EUR')
  })

  it('supports currency metadata columns', () => {
    const csv = 'Service,S3,Total costs,Currency\n2025-01-02,7.2,7.2,GBP'
    expect(parseCostCsv(csv).currency).toBe('GBP')
  })

  it('uses explicit currency metadata to resolve yen symbols', () => {
    expect(parseCostCsv('Service,S3(¥),Currency\n2025-01-02,¥7,JPY').currency).toBe('JPY')
  })

  it('warns when currency and monthly granularity have to be inferred', () => {
    const report = parseCostCsv(
      transposed.replace('January 2025', '2025-01-01').replace('February 2025', '2025-02-01'),
    )
    expect(report.warnings.join(' ')).toMatch(/does not specify a currency/)
    expect(report.warnings.join(' ')).toMatch(/treated as monthly/)
  })

  it('does not pretend missing daily or monthly periods are zero usage', () => {
    expect(parseCostCsv('Service,S3($)\n2025-01-02,1\n2025-01-04,2').warnings.join(' ')).toMatch(
      /Some days are missing/,
    )
    expect(parseCostCsv('Service,S3($)\n2025-01-01,1\n2025-03-01,2').warnings.join(' ')).toMatch(
      /Some months are missing/,
    )
  })

  it('caps an in-progress month to the import date', () => {
    vi.useFakeTimers().setSystemTime(new Date('2026-12-15T12:00:00Z'))
    const report = parseCostCsv('Service,S3($)\n2026-12-01,1')
    expect(report.end).toBe('2026-12-15')
    expect(report.warnings.join(' ')).toMatch(/still in progress/)
  })

  it('never echoes unfamiliar service labels into the report or its warnings', () => {
    const csv = 'Service,S3($),secret customer name($),internal project($)\n2025-01-02,2,3,4'
    const report = parseCostCsv(csv)
    expect(report.costs.find((row) => row.service === 'Other AWS services')?.amount).toBe(7)
    expect(JSON.stringify(report)).not.toMatch(/secret customer|internal project/)
    expect(report.warnings.join(' ')).toMatch(/Unrecognized service labels/)
  })

  it.each([
    ['unrelated account grouping', 'Linked account,123456789012($)\n2025-01-02,2'],
    [
      'resource identifiers disguised as services',
      'Service,S3($),arn:aws:s3:::secret($)\n2025-01-02,2,3',
    ],
    ['account identifiers disguised as services', 'Service,S3($),123456789012($)\n2025-01-02,2,3'],
    ['formula labels', 'Service,S3($),=HYPERLINK("evil")\n2025-01-02,2,3'],
    ['html labels', 'Service,S3($),<script>alert(1)</script>\n2025-01-02,2,3'],
    ['CUR files', 'identity/LineItemId,bill/PayerAccountId\na,123456789012'],
    ['no recognizable AWS services', 'Service,secret customer name($)\n2025-01-02,2'],
    ['mixed currencies', 'Service,S3(USD),Lambda(EUR)\n2025-01-02,2,3'],
    ['currency disagreement', 'Service,S3(EUR)\n2025-01-02,$2'],
    ['ambiguous yen', 'Service,S3(¥)\n2025-01-02,2'],
    ['currency token inside number', 'Service,S3(USD)\n2025-01-02,1USD2'],
    ['usage mixed with cost', 'Service,S3($),Lambda(Requests)\n2025-01-02,2,1000'],
    ['invalid amount', 'Service,S3($)\n2025-01-02,NaN'],
    ['nonfinite amount', 'Service,S3($)\n2025-01-02,1e999'],
    ['huge amount', 'Service,S3($)\n2025-01-02,999999999999999'],
    ['invalid date', 'Service,S3($)\n2025-02-30,2'],
    ['ambiguous date', 'Service,S3($)\n01/02/2025,2'],
    ['ragged rows', 'Service,S3($),Lambda($)\n2025-01-02,2'],
    ['broken quoting', 'Service,S3($)\n2025-01-02,"2'],
    ['duplicate service columns', 'Service,S3($),S3($)\n2025-01-02,2,2'],
    ['duplicate time rows', 'Service,S3($)\n2025-01-02,2\n2025-01-02,2'],
    ['duplicate time columns', 'Service,2025-01,2025-01\nS3,2,2'],
    ['duplicate service rows', 'Service,2025-01,2025-02\nS3,2,2\nS3,2,2'],
    ['duplicate total rows', 'Service,S3($)\nService total,2\nService total,2\n2025-01-02,2'],
    ['daily and explicit monthly', 'Service,S3($)\n2025-01,2\n2025-02-03,2'],
    ['wrong per-period total', 'Service,S3($),Total costs($)\n2025-01-02,2,7'],
    ['wrong service total', 'Service,S3($)\nService total,7\n2025-01-02,2'],
    ['wrong transposed total', 'Service,Service total,2025-01,2025-02\nS3,7,2,2'],
    ['empty input', ''],
    ['no data', 'Service,S3($)'],
    ['NUL byte', 'Service,S3($)\n2025-01-02,\0'],
  ])('rejects %s with an actionable message', (_name, csv) => {
    expect(() => parseCostCsv(csv)).toThrow(Error)
    try {
      parseCostCsv(csv)
    } catch (error) {
      expect((error as Error).message).not.toMatch(
        /secret customer|123456789012|arn:aws|HYPERLINK|<script>/,
      )
    }
  })

  it('checks totals against the whole file before filtering the year', () => {
    const csv = 'Service,S3($),Total costs($)\nService total,10,10\n2024-12-01,3,3\n2025-01-01,7,7'
    expect(parseCostCsv(csv, 2025).costs[0].amount).toBe(7)
    expect(() => parseCostCsv(csv.replace('2024-12-01,3,3', '2024-12-01,3,8'), 2025)).toThrow(
      /totals/,
    )
  })

  it('rejects forecast periods rather than calling them actual spending', () => {
    vi.useFakeTimers().setSystemTime(new Date('2025-06-01T00:00:00Z'))
    expect(() => parseCostCsv('Service,S3($)\n2025-07-01,2')).toThrow(/future/)
  })

  it('bounds memory use before parsing oversized files', () => {
    expect(() => parseCostCsv('x'.repeat(MAX_CSV_BYTES + 1))).toThrow(/5 MB/)
  })

  it('accepts legitimate SDK and console service aliases', () => {
    expect(canonicalAwsService('EC2-Other')).toBe('EC2 - Other')
    expect(canonicalAwsService('VPC')).toBe('Amazon Virtual Private Cloud')
    expect(canonicalAwsService('CloudWatch')).toBe('AmazonCloudWatch')
    expect(canonicalAwsService('Amazon Elastic Compute Cloud - Compute')).toBe(
      'Amazon Elastic Compute Cloud - Compute',
    )
    expect(canonicalAwsService('totally made up')).toBeUndefined()
  })

  it.each(['example-monthly.csv', 'example-daily.csv'])(
    'imports the distributed %s fixture',
    (name) => {
      const csv = readFileSync(new URL(`../examples/${name}`, import.meta.url), 'utf8')
      expect(parseCostCsv(csv).costs.length).toBeGreaterThan(10)
      expect(availableCsvYears(csv)).toEqual([2026])
    },
  )
})
