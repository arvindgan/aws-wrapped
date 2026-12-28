import type { CostRow, Report } from './types.js'

/** The demo is deterministic, fictional, and deliberately independent of any local AWS session. */
export function createDemoReport(year: number): Report {
  const totals: [string, string, number][] = [
    ['AWS Lambda', 'us-east-1', 1640.6],
    ['AmazonCloudWatch', 'us-east-1', 2881.42],
    ['Amazon Simple Storage Service', 'ap-south-1', 1352.77],
    ['Amazon DynamoDB', 'us-west-2', 1212.8],
    ['Amazon Virtual Private Cloud', 'eu-west-1', 380.12],
    ['Amazon API Gateway', 'us-east-1', 558.48],
    ['Amazon CloudFront', 'ap-southeast-1', 632.1],
    ['AWS Secrets Manager', 'us-east-1', 19.2],
    ['AWS CodeBuild', 'us-west-2', 162.8],
    ['Amazon Bedrock', 'us-west-2', 1077.6],
    ['AWS Key Management Service', 'us-east-1', 12.48],
    ['Amazon Simple Queue Service', 'us-east-1', 75.1],
    ['Amazon Elastic Compute Cloud - Compute', 'eu-central-1', 449.14],
    ['Amazon Route 53', 'us-east-1', 9.24],
  ]
  const costs: CostRow[] = []
  const start = year + '-01-01'
  const end = year + '-12-31'
  const dayCount = (Date.parse(end) - Date.parse(start)) / 86400000 + 1
  const season = [0.56, 0.65, 0.88, 0.68, 1.25, 0.76, 1.04, 0.83, 1.12, 1.66, 1.26, 1.38]
  const dates = Array.from({ length: dayCount }, (_, i) =>
    new Date(Date.parse(start) + 86400000 * i).toISOString().slice(0, 10),
  )
  totals.forEach(([service, region, amount], s) => {
    const weights = dates.map((date, i) => {
      const month = Number(date.slice(5, 7)) - 1
      if (service === 'Amazon Bedrock' && month < 8) return 0
      if (date.endsWith('-10-14') && s === 1) return 35
      return season[month] * (1 + Math.sin(i / 3.6 + s) * 0.21 + Math.cos(i * 3.2 + s / 2) * 0.17)
    })
    const total = weights.reduce((sum, w) => sum + w, 0)
    let cumulative = 0
    let posted = 0
    weights.forEach((w, i) => {
      cumulative += w
      const cents = Math.round((amount * 100 * cumulative) / total)
      if (cents !== posted)
        costs.push({ date: dates[i], service, region, amount: (cents - posted) / 100 })
      posted = cents
    })
  })
  return {
    version: 1,
    source: 'demo',
    year,
    start,
    end,
    granularity: 'DAILY',
    currency: 'USD',
    metric: 'Unblended cost',
    costs,
    warnings: [],
    activity: {
      start,
      end,
      regions: ['us-east-1', 'us-west-2'],
      lambdaInvocations: 84312964,
      lambdaErrors: 11804,
      trail: { start: year + '-10-03', end, writes: 346, topAction: 'UpdateFunctionCode' },
    },
  }
}
