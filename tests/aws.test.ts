import { describe, expect, it, vi } from 'vitest'
import {
  AwsCollectionError,
  createAwsCollector,
  AWS_COLLECTION_LIMITS,
  type AwsDataSource,
} from '../src/server/aws.js'
import type { GetCostAndUsageCommandOutput } from '@aws-sdk/client-cost-explorer'

const date = (value: string) => new Date(value)
const now = () => date('2026-12-27T19:00:00Z')
const costPage = (
  amount = '24.50',
  extra: Partial<GetCostAndUsageCommandOutput> = {},
): GetCostAndUsageCommandOutput => ({
  $metadata: {},
  ResultsByTime: [
    {
      TimePeriod: { Start: '2026-01-01', End: '2026-01-02' },
      Groups: [
        {
          Keys: ['AWS Lambda', 'us-east-1'],
          Metrics: { UnblendedCost: { Amount: amount, Unit: 'USD' } },
        },
      ],
    },
  ],
  ...extra,
})
function fixture(overrides: Partial<AwsDataSource> = {}, clock = now) {
  const source: AwsDataSource = {
    getCosts: vi.fn(async () => costPage()),
    getMetrics: vi.fn(async () => ({ $metadata: {}, MetricDataResults: [] })),
    lookupEvents: vi.fn(async () => ({ $metadata: {}, Events: [] })),
    close: vi.fn(),
    ...overrides,
  }
  const open = vi.fn(() => source)
  const pause = vi.fn(async () => {})
  return {
    source,
    open,
    pause,
    collector: createAwsCollector({
      now: clock,
      open,
      pause,
      loadProfiles: async () => ['personal', 'work'],
    }),
  }
}

// Every AWS operation is injected. These tests never inspect local AWS files or make network requests.
describe('AWS collector', () => {
  it('queries billing only unless regions are explicitly selected', async () => {
    const { collector, source } = fixture()
    const report = await collector.collectReport({ year: 2026, profile: 'personal' })
    expect(report.costs).toEqual([
      { date: '2026-01-01', service: 'AWS Lambda', amount: 24.5, region: 'us-east-1' },
    ])
    expect(report.start).toBe('2026-01-01')
    expect(report.end).toBe('2026-12-26')
    expect(report.activity).toBeUndefined()
    expect(source.getMetrics).not.toHaveBeenCalled()
    expect(source.lookupEvents).not.toHaveBeenCalled()
    expect(source.getCosts).toHaveBeenCalledWith(
      expect.objectContaining({
        TimePeriod: { Start: '2026-01-01', End: '2026-12-27' },
        Granularity: 'DAILY',
        Metrics: ['UnblendedCost'],
        GroupBy: [
          { Type: 'DIMENSION', Key: 'SERVICE' },
          { Type: 'DIMENSION', Key: 'REGION' },
        ],
      }),
      undefined,
    )
    expect(source.close).toHaveBeenCalledOnce()
    expect(JSON.stringify(report)).not.toContain('personal')
  })
  it('loads profile names without creating a client', async () => {
    const { collector, open } = fixture()
    expect(await collector.listProfiles()).toEqual(['personal', 'work'])
    expect(open).not.toHaveBeenCalled()
  })
  it('uses an exclusive next-January end for completed years', async () => {
    const { collector, source } = fixture({}, () => date('2027-01-07T10:00:00Z'))
    const report = await collector.collectReport({ year: 2026 })
    expect(report.end).toBe('2026-12-31')
    expect(source.getCosts).toHaveBeenCalledWith(
      expect.objectContaining({ TimePeriod: { Start: '2026-01-01', End: '2027-01-01' } }),
      undefined,
    )
  })
  it('clamps expired daily history and labels the shortened period', async () => {
    const { collector, source } = fixture({
      getCosts: vi.fn(async () => ({ $metadata: {}, ResultsByTime: [] })),
    })
    const report = await collector.collectReport({ year: 2025 })
    expect(report.start).toBe('2025-11-01')
    expect(report.end).toBe('2025-12-31')
    expect(report.warnings.join(' ')).toContain('only the available part')
    expect(source.getCosts).toHaveBeenCalledWith(
      expect.objectContaining({ TimePeriod: { Start: '2025-11-01', End: '2026-01-01' } }),
      undefined,
    )
  })
  it.each([2005, 2027, 2026.1, NaN])(
    'rejects invalid year %s before client creation',
    async (year) => {
      const { collector, open } = fixture()
      await expect(collector.collectReport({ year })).rejects.toMatchObject({
        code: 'INVALID_YEAR',
      })
      expect(open).not.toHaveBeenCalled()
    },
  )
  it('rejects expired history before client creation', async () => {
    const { collector, open } = fixture()
    await expect(collector.collectReport({ year: 2024 })).rejects.toMatchObject({
      code: 'HISTORY_UNAVAILABLE',
    })
    expect(open).not.toHaveBeenCalled()
  })
  it('does not create a future end window on January 1', async () => {
    const { collector, open } = fixture({}, () => date('2026-01-01T23:59:59Z'))
    await expect(collector.collectReport({ year: 2026 })).rejects.toMatchObject({
      code: 'NO_COMPLETED_DAYS',
    })
    expect(open).not.toHaveBeenCalled()
  })
  it.each([
    { regions: ['not-a-region'] },
    { regions: ['cn-north-1'] },
    { regions: ['us-gov-west-1'] },
    { regions: Array.from({ length: 9 }, (_, i) => `us-test-${i}`) },
  ])('validates region selection $regions', async ({ regions }) => {
    const { collector, open } = fixture()
    await expect(collector.collectReport({ year: 2026, regions })).rejects.toMatchObject({
      code: 'INVALID_REGIONS',
    })
    expect(open).not.toHaveBeenCalled()
  })
  it('paginates groups within a date without dropping data or double-counting totals', async () => {
    const getCosts = vi
      .fn()
      .mockResolvedValueOnce(costPage('24.50', { NextPageToken: 'page2' }))
      .mockResolvedValueOnce({
        $metadata: {},
        ResultsByTime: [
          {
            TimePeriod: { Start: '2026-01-01', End: '2026-01-02' },
            Estimated: true,
            Total: { UnblendedCost: { Amount: '999' } },
            Groups: [
              {
                Keys: ['Amazon S3', 'eu-west-1'],
                Metrics: { UnblendedCost: { Amount: '-4.50', Unit: 'USD' } },
              },
            ],
          },
        ],
      })
    const { collector } = fixture({ getCosts })
    const report = await collector.collectReport({ year: 2026 })
    expect(report.costs.reduce((sum, row) => sum + row.amount, 0)).toBe(20)
    expect(getCosts.mock.calls[1][0].NextPageToken).toBe('page2')
    expect(report.warnings.join(' ')).toContain('estimated')
  })
  it('rejects repeated pages instead of displaying an inflated total', async () => {
    const { collector } = fixture({
      getCosts: vi.fn(async () => costPage('1', { NextPageToken: 'repeat' })),
    })
    await expect(collector.collectReport({ year: 2026 })).rejects.toMatchObject({
      code: 'INVALID_DATA',
    })
  })
  it('bounds paid Cost Explorer requests and omits incomplete billing', async () => {
    let count = 0
    const getCosts = vi.fn(async () => ({
      $metadata: {},
      NextPageToken: `page${++count}`,
      ResultsByTime: [],
    }))
    const { collector } = fixture({ getCosts })
    await expect(collector.collectReport({ year: 2026 })).rejects.toMatchObject({
      code: 'INCOMPLETE_BILLING',
    })
    expect(getCosts).toHaveBeenCalledTimes(AWS_COLLECTION_LIMITS.costPages)
  })
  it.each(['NaN', 'Infinity', '', 'not money'])('rejects invalid money %s', async (amount) => {
    const { collector } = fixture({ getCosts: vi.fn(async () => costPage(amount)) })
    await expect(collector.collectReport({ year: 2026 })).rejects.toMatchObject({
      code: 'INVALID_DATA',
    })
  })
  it('keeps valid zero billing rows', async () => {
    const { collector } = fixture({ getCosts: vi.fn(async () => costPage('0')) })
    expect((await collector.collectReport({ year: 2026 })).costs[0].amount).toBe(0)
  })
  it('does not mix currencies', async () => {
    const page = costPage()
    page.ResultsByTime![0].Groups!.push({
      Keys: ['Amazon S3', 'us-east-1'],
      Metrics: { UnblendedCost: { Amount: '1', Unit: 'EUR' } },
    })
    const { collector } = fixture({ getCosts: vi.fn(async () => page) })
    await expect(collector.collectReport({ year: 2026 })).rejects.toMatchObject({
      code: 'MIXED_CURRENCIES',
    })
  })
  it('uses aggregate Lambda dimensions and adds regional daily sums', async () => {
    const getMetrics = vi.fn(async () => ({
      $metadata: {},
      MetricDataResults: [
        {
          Id: 'invocations',
          StatusCode: 'Complete' as const,
          Timestamps: [date('2026-01-01'), date('2026-01-02')],
          Values: [200, 300],
        },
        {
          Id: 'errors',
          StatusCode: 'Complete' as const,
          Timestamps: [date('2026-01-01')],
          Values: [0],
        },
      ],
    }))
    const { collector } = fixture({ getMetrics })
    const report = await collector.collectReport({
      year: 2026,
      regions: ['us-east-1', 'eu-west-1', 'us-east-1'],
    })
    expect(report.activity?.lambdaInvocations).toBe(1000)
    expect(report.activity?.lambdaErrors).toBe(0)
    expect(report.activity?.regions).toEqual(['us-east-1', 'eu-west-1'])
    expect(getMetrics).toHaveBeenCalledTimes(2)
    const query = getMetrics.mock.calls[0] as unknown as [
      string,
      {
        MetricDataQueries: Array<{
          MetricStat: { Metric: { Dimensions: unknown[] }; Period: number; Stat: string }
        }>
      },
    ]
    expect(query[1].MetricDataQueries[0].MetricStat).toMatchObject({
      Metric: { Dimensions: [] },
      Period: 86400,
      Stat: 'Sum',
    })
  })
  it('omits missing Lambda datapoints rather than asserting zero', async () => {
    const { collector } = fixture()
    const report = await collector.collectReport({ year: 2026, regions: ['us-east-1'] })
    expect(report.activity?.lambdaInvocations).toBeUndefined()
    expect(report.activity?.lambdaErrors).toBeUndefined()
    expect(report.warnings.join(' ')).toContain('Missing data is left blank')
  })
  it('allows operational recap when billing is forbidden and a zero datapoint exists', async () => {
    const { collector } = fixture({
      getCosts: vi.fn(async () => {
        throw Object.assign(new Error('arn:aws:iam::123456789012:user/secret-user'), {
          name: 'AccessDeniedException',
        })
      }),
      getMetrics: vi.fn(async () => ({
        $metadata: {},
        MetricDataResults: [
          {
            Id: 'invocations',
            StatusCode: 'Complete' as const,
            Values: [0],
            Timestamps: [date('2026-01-01')],
          },
        ],
      })),
    })
    const report = await collector.collectReport({ year: 2026, regions: ['us-east-1'] })
    expect(report.costs).toEqual([])
    expect(report.activity?.lambdaInvocations).toBe(0)
    expect(JSON.stringify(report)).not.toMatch(/123456789012|secret-user|arn:/)
    expect(report.warnings.join(' ')).toContain('Access to Cost Explorer')
  })
  it('sanitizes authentication and unknown SDK errors', async () => {
    for (const name of [
      'CredentialsProviderError',
      'ExpiredTokenException',
      'SomethingUnexpected',
    ]) {
      const { collector, source } = fixture({
        getCosts: vi.fn(async () => {
          throw Object.assign(new Error('secret path /Users/private/.aws'), { name })
        }),
      })
      await expect(collector.collectReport({ year: 2026 })).rejects.toBeInstanceOf(
        AwsCollectionError,
      )
      try {
        await collector.collectReport({ year: 2026 })
      } catch (error) {
        expect(String(error)).not.toContain('secret path')
      }
      expect(source.close).toHaveBeenCalled()
    }
  })
  it('keeps failed regional metric results out and labels the coverage', async () => {
    const { collector } = fixture({
      getMetrics: vi.fn(async (region) => {
        if (region === 'eu-west-1') throw new Error('private backend detail')
        return {
          $metadata: {},
          MetricDataResults: [
            {
              Id: 'invocations',
              StatusCode: 'Complete' as const,
              Values: [100],
              Timestamps: [date('2026-01-01')],
            },
          ],
        }
      }),
    })
    const report = await collector.collectReport({
      year: 2026,
      regions: ['us-east-1', 'eu-west-1'],
    })
    expect(report.activity?.lambdaInvocations).toBe(100)
    expect(report.activity?.regions).toEqual(['us-east-1'])
    expect(report.warnings.join(' ')).toContain('may be partial')
    expect(JSON.stringify(report)).not.toContain('private backend detail')
  })
  it('deduplicates metric timestamps across pages', async () => {
    const getMetrics = vi
      .fn()
      .mockResolvedValueOnce({
        $metadata: {},
        NextToken: 'more',
        MetricDataResults: [
          {
            Id: 'invocations',
            StatusCode: 'PartialData' as const,
            Values: [100],
            Timestamps: [date('2026-01-01')],
          },
        ],
      })
      .mockResolvedValueOnce({
        $metadata: {},
        MetricDataResults: [
          {
            Id: 'invocations',
            StatusCode: 'Complete' as const,
            Values: [100, 200],
            Timestamps: [date('2026-01-01'), date('2026-01-02')],
          },
        ],
      })
    const { collector } = fixture({ getMetrics })
    expect(
      (await collector.collectReport({ year: 2026, regions: ['us-east-1'] })).activity
        ?.lambdaInvocations,
    ).toBe(300)
  })
  it('discards incomplete metric responses', async () => {
    const { collector } = fixture({
      getMetrics: vi.fn(async () => ({
        $metadata: {},
        MetricDataResults: [
          {
            Id: 'invocations',
            StatusCode: 'PartialData' as const,
            Values: [123],
            Timestamps: [date('2026-01-01')],
          },
        ],
      })),
    })
    const report = await collector.collectReport({ year: 2026, regions: ['us-east-1'] })
    expect(report.activity?.lambdaInvocations).toBeUndefined()
    expect(report.warnings.join(' ')).toContain('incomplete')
  })
  it('bounds CloudTrail, deduplicates global events and strips raw identities', async () => {
    let page = 0
    const lookupEvents = vi.fn(async () => ({
      $metadata: {},
      NextToken: `page${++page}`,
      Events: [
        {
          EventId: 'same-global-event',
          EventName: 'CreateFunction20150331',
          EventTime: date('2026-12-20'),
          ReadOnly: 'false',
          Username: 'secret-person',
          CloudTrailEvent: '{"accountId":"123456789012"}',
        },
        {
          EventId: `event${page}`,
          EventName: 'PutObject',
          EventTime: date('2026-12-20'),
          ReadOnly: 'false',
        },
      ],
    }))
    const { collector, pause } = fixture({ lookupEvents })
    const report = await collector.collectReport({
      year: 2026,
      regions: ['us-east-1', 'eu-west-1'],
    })
    expect(lookupEvents).toHaveBeenCalledTimes(8)
    expect(pause).toHaveBeenCalledTimes(6)
    expect(report.activity?.trail).toMatchObject({
      writes: 9,
      truncated: true,
      topAction: 'PutObject',
      start: '2026-09-29',
      end: '2026-12-26',
    })
    expect(JSON.stringify(report)).not.toMatch(/secret-person|123456789012|same-global-event/)
    expect(report.warnings.join(' ')).toContain('lower bound')
  })
  it('does not read CloudTrail outside its retention window', async () => {
    const { collector, source } = fixture({
      getCosts: vi.fn(async () => ({ $metadata: {}, ResultsByTime: [] })),
    })
    await collector.collectReport({ year: 2025, regions: ['us-east-1'] })
    expect(source.lookupEvents).not.toHaveBeenCalled()
  })
  it('cancels before reading credentials or making requests', async () => {
    const { collector, open } = fixture()
    const controller = new AbortController()
    controller.abort()
    await expect(
      collector.collectReport({ year: 2026, signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'ABORTED' })
    expect(open).not.toHaveBeenCalled()
  })
  it('cancels between pages and closes clients', async () => {
    const controller = new AbortController()
    const { collector, source } = fixture({
      getCosts: vi.fn(async () => {
        controller.abort()
        return costPage('1', { NextPageToken: 'more' })
      }),
    })
    await expect(
      collector.collectReport({ year: 2026, signal: controller.signal }),
    ).rejects.toMatchObject({ code: 'ABORTED' })
    expect(source.getCosts).toHaveBeenCalledOnce()
    expect(source.close).toHaveBeenCalledOnce()
  })
})
