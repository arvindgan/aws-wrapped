import type { Report } from './types.js'

const MAX_COST_ROWS = 100_000
const DATE = /^\d{4}-\d{2}-\d{2}$/
const REGION = /^[a-z]{2}(?:-[a-z]+)+-\d+$/
export class ReportValidationError extends Error {}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new ReportValidationError('Expected a JSON object.')
  return value as Record<string, unknown>
}
export function textField(value: unknown, max = 200): string {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  )
    throw new ReportValidationError('The report contains an invalid text field.')
  return value
}
function safeReportText(value: unknown, max = 200): string {
  const text = textField(value, max)
  if (
    /arn:|\b\d{12}\b|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(
      text,
    )
  )
    throw new ReportValidationError(
      'Remove account identifiers and credentials from the report before importing it.',
    )
  return text
}
function dateField(value: unknown): string {
  const date = textField(value, 10)
  if (
    !DATE.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    new Date(date).toISOString().slice(0, 10) !== date
  )
    throw new ReportValidationError('The report contains an invalid date.')
  return date
}
function finite(value: unknown, nonnegative = false): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > 1e18 ||
    (nonnegative && value < 0)
  )
    throw new ReportValidationError('The report contains an invalid number.')
  return value
}
export function yearField(value: unknown): number {
  if (
    !Number.isInteger(value) ||
    (value as number) < 2006 ||
    (value as number) > new Date().getUTCFullYear()
  )
    throw new ReportValidationError('Choose a reporting year between 2006 and the current year.')
  return value as number
}
export function regionFields(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.length > 8 ||
    value.some((item) => typeof item !== 'string' || !REGION.test(item) || item.length > 40)
  )
    throw new ReportValidationError('Choose up to eight valid AWS regions.')
  return [...new Set(value as string[])]
}

/** Rebuild from known fields so exported files cannot accidentally carry credentials. */
export function validateReport(value: unknown): Report {
  const data = record(value)
  if (
    data.version !== 1 ||
    typeof data.source !== 'string' ||
    !['demo', 'csv', 'aws'].includes(data.source) ||
    typeof data.granularity !== 'string' ||
    !['DAILY', 'MONTHLY'].includes(data.granularity)
  )
    throw new ReportValidationError('This report format is not supported.')
  if (
    !Array.isArray(data.costs) ||
    data.costs.length > MAX_COST_ROWS ||
    !Array.isArray(data.warnings) ||
    data.warnings.length > 100
  )
    throw new ReportValidationError('The report is too large or incomplete.')
  const report: Report = {
    version: 1,
    source: data.source as Report['source'],
    year: yearField(data.year),
    start: dateField(data.start),
    end: dateField(data.end),
    currency: textField(data.currency, 3),
    metric: safeReportText(data.metric, 100),
    granularity: data.granularity as Report['granularity'],
    costs: data.costs.map((raw) => {
      const row = record(raw)
      return {
        date: dateField(row.date),
        service: safeReportText(row.service, 150),
        amount: finite(row.amount),
        ...(row.region === undefined ? {} : { region: regionFields([row.region])[0] }),
      }
    }),
    warnings: data.warnings.map((warning) => safeReportText(warning, 600)),
  }
  if (!/^[A-Z]{3}$/.test(report.currency))
    throw new ReportValidationError('The report needs a three-letter currency code such as USD.')
  if (report.costs.some((row) => row.date < report.start || row.date > report.end))
    throw new ReportValidationError('The report contains costs outside its reporting period.')
  if (![report.start, report.end].every((date) => date.startsWith(report.year + '-')))
    throw new ReportValidationError('The dates must be in the reporting year.')
  if (report.start > report.end)
    throw new ReportValidationError('The report dates are out of order.')
  if (data.activity !== undefined) {
    const activity = record(data.activity)
    report.activity = {
      start: dateField(activity.start),
      end: dateField(activity.end),
      regions: regionFields(activity.regions),
    }
    if (
      report.activity.start > report.activity.end ||
      !report.activity.start.startsWith(report.year + '-') ||
      !report.activity.end.startsWith(report.year + '-')
    )
      throw new ReportValidationError('The activity dates are out of order.')
    for (const key of [
      'lambdaInvocations',
      'lambdaErrors',
      'dynamoReadUnits',
      'dynamoWriteUnits',
    ] as const) {
      if (activity[key] !== undefined) {
        const amount = finite(activity[key], true)
        if (key.startsWith('lambda') && !Number.isSafeInteger(amount))
          throw new ReportValidationError('Invalid Lambda activity count.')
        report.activity[key] = amount
      }
    }
    if (activity.trail !== undefined) {
      const trail = record(activity.trail)
      report.activity.trail = {
        start: dateField(trail.start),
        end: dateField(trail.end),
        writes: finite(trail.writes, true),
        ...(trail.topAction === undefined
          ? {}
          : { topAction: safeReportText(trail.topAction, 100) }),
        ...(trail.truncated === undefined ? {} : { truncated: trail.truncated === true }),
      }
      if (
        report.activity.trail.start > report.activity.trail.end ||
        report.activity.trail.start < report.activity.start ||
        report.activity.trail.end > report.activity.end ||
        !Number.isSafeInteger(report.activity.trail.writes)
      )
        throw new ReportValidationError('The activity dates are out of order.')
    }
  }
  return report
}

/** Import only the embedded report. Never attach a downloaded document to the DOM. */
export function parseSavedReport(contents: string, format: 'json' | 'html'): Report {
  let value: unknown
  if (format === 'html') {
    const opening = '<script type="application/json" id="aw-config">'
    const start = contents.indexOf(opening)
    const end = contents.indexOf('</script>', start + opening.length)
    const invalid = new ReportValidationError('Choose a private HTML recap saved from AWS Wrapped.')
    if (start < 0 || end < 0) throw invalid
    try {
      const config = record(JSON.parse(contents.slice(start + opening.length, end)))
      if (config.mode !== 'offline' || !config.report) throw invalid
      value = config.report
    } catch {
      throw invalid
    }
  } else {
    try {
      value = JSON.parse(contents)
    } catch {
      throw new ReportValidationError('Invalid JSON. Choose a JSON file exported by AWS Wrapped.')
    }
  }
  const report = validateReport(value)
  if (!report.costs.length && !report.activity)
    throw new ReportValidationError('This file has no spending or activity. Try another export.')
  return report
}
