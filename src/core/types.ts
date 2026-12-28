// Wire format shared by the local collector, browser, CSV importer and offline export.
// Keep this aggregate-only. Never include profile, account, resource names, IDs or ARNs.
export type Source = 'demo' | 'csv' | 'aws'
export type Granularity = 'DAILY' | 'MONTHLY'
export interface CostRow {
  /** UTC calendar date YYYY-MM-DD. Monthly rows use day 01. */
  date: string
  /** AWS service display name as shown by Cost Explorer. */
  service: string
  amount: number
  region?: string
}
export interface Activity {
  /** UTC inclusive bounds for CloudWatch sums. */
  start: string
  end: string
  regions: string[]
  lambdaInvocations?: number
  lambdaErrors?: number
  dynamoReadUnits?: number
  dynamoWriteUnits?: number
  /** CloudTrail sampled window, separate from annual metrics. */
  trail?: { start: string; end: string; writes: number; topAction?: string; truncated?: boolean }
}
export interface Report {
  version: 1
  source: Source
  year: number
  /** Inclusive UTC dates, format YYYY-MM-DD. */
  start: string
  end: string
  granularity: Granularity
  currency: string
  /** Example "Unblended cost". */
  metric: string
  costs: CostRow[]
  activity?: Activity
  warnings: string[]
}
export interface CollectOptions {
  profile?: string
  year: number
  /** Opt-in CloudWatch and CloudTrail, in these regions only. */
  regions?: string[]
  signal?: AbortSignal
}
