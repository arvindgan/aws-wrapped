import Papa from 'papaparse'
import type { CostRow, Granularity, Report } from './types'
import { canonicalAwsService } from './csv-services'

export const MAX_CSV_BYTES = 5 * 1024 * 1024
const MAX_CELLS = 250_000
const MAX_ROWS = 15_000
const MAX_COLUMNS = 500
const MAX_AMOUNT = 1e12
const DAY_MS = 86_400_000
const EXPORT_HELP =
  'Export a Cost Explorer report grouped only by Service, with Daily or Monthly granularity.'
const NUMERIC_HELP =
  'The CSV contains an invalid cost. Download the original CSV from Cost Explorer without editing its numbers.'
const PRIVATE_LABEL = /(?:arn:|https?:\/\/|@|\b\d{12}\b|\b(?:AKIA|ASIA)[A-Z0-9]{16}\b|[<>]|^[=+])/i
const FORBIDDEN_GROUP =
  /(?:linked\s*account|account\s*(?:id|name)|resource|usage\s*type|operation|availability\s*zone|cost\s*category|tag|instance\s*type|region|purchase\s*option|charge\s*type)/i
const DATE_HEAD = /^(?:service|date|time|period|month|day|billing period|costs?)$/i
const CURRENCY_CODES =
  'USD|EUR|GBP|INR|JPY|AUD|CAD|CHF|CNY|BRL|KRW|SGD|ZAR|NOK|SEK|DKK|NZD|MXN|TRY|PLN|HKD|AED|SAR|IDR|MYR|THB|TWD|VND|CLP|COP|ILS|PEN|CZK|HUF|RON|PHP'
const CURRENCY_RE = new RegExp(`\\b(${CURRENCY_CODES})\\b`, 'gi')
const UNIT_SUFFIX = new RegExp(`\\s*\\(\\s*(\\$|€|£|₹|¥|${CURRENCY_CODES})\\s*\\)\\s*$`, 'i')
const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
}

interface Period {
  date: string
  monthly: boolean
}
interface ParsedTable {
  costs: CostRow[]
  periods: Period[]
  currency: string
  warnings: string[]
  metric: string
}

function fail(message: string): never {
  throw new Error(message)
}
function clean(value: string): string {
  return value
    .trim()
    .replace(/^\uFEFF/, '')
    .replace(/[\u00a0\u202f]/g, ' ')
}
function bare(value: string): string {
  return clean(value).replace(UNIT_SUFFIX, '').trim()
}
function total(value: string): boolean {
  return /^(?:total(?: costs?| amount)?|service total|grand total)$/i.test(bare(value))
}
function metadata(value: string): boolean {
  return /^(?:unit|currency)$/i.test(clean(value))
}

function parsePeriod(value: string): Period | undefined {
  const text = clean(value).replace(/\*$/, '').trim()
  let match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(text)
  let year: number, month: number, day: number, monthly: boolean
  if (match) {
    year = Number(match[1])
    month = Number(match[2])
    day = Number(match[3] ?? 1)
    monthly = !match[3]
  } else {
    match = /^([A-Za-z]+)[ -]+(\d{4})$/.exec(text)
    if (!match || !MONTHS[match[1].toLowerCase()]) return undefined
    year = Number(match[2])
    month = MONTHS[match[1].toLowerCase()]
    day = 1
    monthly = true
  }
  if (year < 2006 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return undefined
  const date = new Date(Date.UTC(year, month - 1, day))
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return undefined
  return { date: date.toISOString().slice(0, 10), monthly }
}

function parseMoney(value: string): number {
  let text = clean(value)
  if (text === '' || text === '-' || text === '—') return 0
  let negative = false
  if (/^\(.*\)$/.test(text)) {
    negative = true
    text = text.slice(1, -1).trim()
  }
  const currencyToken = `(?:${CURRENCY_CODES}|[$€£₹¥])`
  text = text.replace(new RegExp(`^(${currencyToken})\\s*`, 'i'), '').trim()
  text = text.replace(new RegExp(`\\s*(${currencyToken})$`, 'i'), '').trim()
  text = text.replace(new RegExp(`^([+-])\\s*(${currencyToken})\\s*`, 'i'), '$1').trim()
  if (/^[+-]?\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(text)) text = text.replace(/,/g, '')
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) fail(NUMERIC_HELP)
  const amount = Number(text) * (negative ? -1 : 1)
  if (
    !Number.isFinite(amount) ||
    Math.abs(amount) > MAX_AMOUNT ||
    (negative && text.startsWith('-'))
  )
    fail(NUMERIC_HELP)
  return Object.is(amount, -0) ? 0 : amount
}

function closeEnough(a: number, b: number, count: number): boolean {
  // Accommodate CSVs saved with displayed cent precision, while checking the total.
  return (
    Math.abs(a - b) <= Math.max(0.01, count * 0.005, Math.max(Math.abs(a), Math.abs(b)) * 1e-10)
  )
}

function reconcile(declared: string, computed: number, count: number): void {
  if (!clean(declared) || clean(declared) === '-' || clean(declared) === '—') return
  if (!closeEnough(parseMoney(declared), computed, count)) {
    fail(
      'The CSV totals do not match its service costs. Export the complete report grouped only by Service and try again.',
    )
  }
}

function getCurrency(rows: string[][]): { currency: string; inferred: boolean } {
  const currencies = new Set<string>()
  let dollars = false
  let yen = false
  for (const row of rows)
    for (const cell of row) {
      for (const match of cell.matchAll(CURRENCY_RE)) currencies.add(match[1].toUpperCase())
      if (cell.includes('€')) currencies.add('EUR')
      if (cell.includes('£')) currencies.add('GBP')
      if (cell.includes('₹')) currencies.add('INR')
      if (cell.includes('$')) dollars = true
      if (cell.includes('¥')) yen = true
    }
  if (currencies.size > 1) fail('This CSV mixes currencies. Export one currency at a time.')
  const currency = [...currencies][0]
  if (yen && !['JPY', 'CNY'].includes(currency)) {
    fail(
      'The CSV uses an ambiguous currency symbol. Export with an explicit currency code such as JPY or CNY.',
    )
  }
  if (
    dollars &&
    currency &&
    !['USD', 'CAD', 'AUD', 'SGD', 'NZD', 'HKD', 'MXN'].includes(currency)
  ) {
    fail('The currency labels in this CSV disagree. Download a fresh Cost Explorer CSV.')
  }
  return { currency: currency ?? 'USD', inferred: !currency && !dollars }
}

function serviceLabel(value: string): { label: string; known: boolean } {
  const label = bare(value)
  if (
    !label ||
    label.length > 200 ||
    PRIVATE_LABEL.test(label) ||
    /[\u0000-\u001f\u007f]/.test(label)
  ) {
    fail(`This file contains labels that may identify an account or resource. ${EXPORT_HELP}`)
  }
  if (/(?:usage\s*quantity|\((?:hrs?|hours?|gb|gb-mo|requests?|units?)\))\s*$/i.test(label)) {
    fail('This CSV includes usage quantities. Export costs grouped only by Service.')
  }
  const canonical = canonicalAwsService(label)
  return { label: canonical ?? 'Other AWS services', known: !!canonical }
}

function parseTable(text: string): ParsedTable {
  if (typeof text !== 'string' || !text.trim())
    fail('Choose a Cost Explorer CSV with at least one period of cost data.')
  if (text.length > MAX_CSV_BYTES || new TextEncoder().encode(text).length > MAX_CSV_BYTES) {
    fail('This CSV is larger than 5 MB. Export a smaller date range grouped only by Service.')
  }
  if (text.includes('\0'))
    fail('This file is not a plain-text CSV. Download a CSV directly from Cost Explorer.')
  const result = Papa.parse<string[]>(text.replace(/^\uFEFF/, ''), {
    delimiter: ',',
    skipEmptyLines: 'greedy',
    dynamicTyping: false,
  })
  if (result.errors.length)
    fail('The CSV has broken quoting or incomplete rows. Download a fresh Cost Explorer CSV.')
  const rows = result.data.map((row) => row.map(clean))
  if (rows.length < 2) fail('The CSV needs a header and at least one period of cost data.')
  if (
    rows.length > MAX_ROWS ||
    rows.some((row) => row.length > MAX_COLUMNS) ||
    rows.reduce((n, row) => n + row.length, 0) > MAX_CELLS
  ) {
    fail(
      'This CSV has too many rows or columns. Export a smaller date range grouped only by Service.',
    )
  }
  const header = rows[0]
  if (header.length < 2 || rows.some((row) => row.length !== header.length)) {
    fail(
      'The CSV rows have different numbers of columns. Download the original comma-separated Cost Explorer CSV.',
    )
  }
  const first = bare(header[0])
  if (FORBIDDEN_GROUP.test(first) || /^lineitem\/|^identity\/|^bill\//i.test(first)) {
    fail(`This grouping is not supported. ${EXPORT_HELP}`)
  }
  if (!DATE_HEAD.test(first) && first !== '')
    fail(`The CSV header was not recognized. ${EXPORT_HELP}`)
  const { currency, inferred } = getCurrency(rows)
  const warnings: string[] = [
    'This recap covers only the periods and filters in your CSV. The file does not include activity metrics or identify the cost metric used.',
  ]
  if (inferred)
    warnings.push(
      'The CSV does not specify a currency. Amounts are displayed as USD. Export with currency labels if your billing currency is different.',
    )
  let unknown = false
  let knownCount = 0
  const costs: CostRow[] = []
  const periods: Period[] = []
  const dateColumns = header.slice(1).map(parsePeriod)
  const transposed = dateColumns.some(Boolean)

  if (transposed) {
    const dates = header.map(parsePeriod)
    if (header.slice(1).some((h, i) => !dates[i + 1] && !total(h) && !metadata(h))) {
      fail(`The CSV mixes time periods with another grouping. ${EXPORT_HELP}`)
    }
    const dateIndexes = dates.map((period, i) => (period ? i : -1)).filter((i) => i >= 0)
    const totalIndexes = header.map((h, i) => (i > 0 && total(h) ? i : -1)).filter((i) => i >= 0)
    if (totalIndexes.length > 1)
      fail('The CSV has duplicate total columns. Download a fresh Cost Explorer CSV.')
    const totalRows: string[][] = []
    const serviceRows: { row: string[]; label: string; amounts: number[] }[] = []
    const seen = new Set<string>()
    for (const row of rows.slice(1)) {
      if (total(row[0])) {
        totalRows.push(row)
        continue
      }
      if (metadata(row[0]))
        fail('This CSV has an unsupported metadata row. Download the original Cost Explorer CSV.')
      const raw = bare(row[0]).toLowerCase()
      if (seen.has(raw))
        fail('The CSV repeats a service row. Import one complete export at a time.')
      seen.add(raw)
      const service = serviceLabel(row[0])
      knownCount += service.known ? 1 : 0
      unknown ||= !service.known
      const amounts = dateIndexes.map((i) => parseMoney(row[i]))
      if (totalIndexes.length)
        reconcile(
          row[totalIndexes[0]],
          amounts.reduce((a, b) => a + b, 0),
          amounts.length,
        )
      serviceRows.push({ row, label: service.label, amounts })
    }
    if (totalRows.length > 1)
      fail('The CSV repeats its total row. Import one complete export at a time.')
    for (let position = 0; position < dateIndexes.length; position++) {
      const index = dateIndexes[position]
      const period = dates[index]!
      periods.push(period)
      if (serviceRows.length) {
        const amount = serviceRows.reduce((sum, item) => sum + item.amounts[position], 0)
        if (totalRows[0]) reconcile(totalRows[0][index], amount, serviceRows.length)
        for (const item of serviceRows)
          costs.push({ date: period.date, service: item.label, amount: item.amounts[position] })
      } else if (totalRows[0]) {
        costs.push({
          date: period.date,
          service: 'All services',
          amount: parseMoney(totalRows[0][index]),
        })
      }
    }
    if (!serviceRows.length && totalRows.length) {
      knownCount++
      warnings.push(
        'This CSV contains total costs only. Service rankings and service-based personalities are unavailable.',
      )
    }
    if (totalRows[0] && totalIndexes.length) {
      reconcile(
        totalRows[0][totalIndexes[0]],
        costs.reduce((sum, row) => sum + row.amount, 0),
        costs.length,
      )
    }
  } else {
    const columns: { index: number; label: string }[] = []
    const totalIndexes: number[] = []
    const seen = new Set<string>()
    header.slice(1).forEach((h, i) => {
      const index = i + 1
      if (total(h)) {
        totalIndexes.push(index)
        return
      }
      if (metadata(h)) return
      const raw = bare(h).toLowerCase()
      if (seen.has(raw))
        fail('The CSV repeats a service column. Import one complete export at a time.')
      seen.add(raw)
      const service = serviceLabel(h)
      knownCount += service.known ? 1 : 0
      unknown ||= !service.known
      columns.push({ index, label: service.label })
    })
    if (totalIndexes.length > 1)
      fail('The CSV has duplicate total columns. Download a fresh Cost Explorer CSV.')
    const totalRows: string[][] = []
    const sums = new Map<number, number>()
    for (const row of rows.slice(1)) {
      if (total(row[0])) {
        totalRows.push(row)
        continue
      }
      const period = parsePeriod(row[0])
      if (!period)
        fail(
          'The CSV has an invalid date. Use an unmodified Cost Explorer export with YYYY-MM-DD dates.',
        )
      periods.push(period)
      let sum = 0
      for (const { index, label } of columns) {
        const amount = parseMoney(row[index])
        sum += amount
        sums.set(index, (sums.get(index) ?? 0) + amount)
        costs.push({ date: period.date, service: label, amount })
      }
      if (totalIndexes.length) {
        if (columns.length) reconcile(row[totalIndexes[0]], sum, columns.length)
        else {
          sum = parseMoney(row[totalIndexes[0]])
          costs.push({ date: period.date, service: 'All services', amount: sum })
        }
        sums.set(totalIndexes[0], (sums.get(totalIndexes[0]) ?? 0) + sum)
      }
    }
    if (totalRows.length > 1)
      fail('The CSV repeats its total row. Import one complete export at a time.')
    if (totalRows[0])
      for (const [index, sum] of sums) reconcile(totalRows[0][index], sum, periods.length)
    if (!columns.length && totalIndexes.length) {
      knownCount++
      warnings.push(
        'This CSV contains total costs only. Service rankings and service-based personalities are unavailable.',
      )
    }
  }
  if (!periods.length || !costs.length)
    fail('The CSV has no dated costs to import. Include at least one billing period.')
  if (!knownCount) fail(`No AWS service names were recognized. ${EXPORT_HELP}`)
  const unique = new Set(periods.map((period) => period.date))
  if (unique.size !== periods.length)
    fail('The CSV repeats a time period. Import one complete export at a time.')
  if (unknown)
    warnings.push(
      'Unrecognized service labels were combined as Other AWS services to keep custom names out of your recap.',
    )
  // Combining unfamiliar labels and aliases must not count them twice in downstream charts.
  const aggregated = new Map<string, CostRow>()
  for (const row of costs) {
    const key = `${row.date}\0${row.service}`
    const previous = aggregated.get(key)
    if (previous) previous.amount += row.amount
    else aggregated.set(key, { ...row })
  }
  return { costs: [...aggregated.values()], periods, currency, warnings, metric: 'Imported cost' }
}

/** Calendar years represented by valid importable data, newest first. */
export function availableCsvYears(text: string): number[] {
  return [
    ...new Set(parseTable(text).periods.map((period) => Number(period.date.slice(0, 4)))),
  ].sort((a, b) => b - a)
}

/** Parse a Cost Explorer CSV entirely in memory. No file content leaves the device. */
export function parseCostCsv(text: string, year?: number): Report {
  const table = parseTable(text)
  const years = [...new Set(table.periods.map((period) => Number(period.date.slice(0, 4))))].sort(
    (a, b) => b - a,
  )
  const selected = year ?? years[0]
  if (!Number.isInteger(selected) || !years.includes(selected))
    fail('The selected year has no data in this CSV. Choose one of the years in the file.')
  const periods = table.periods
    .filter((period) => period.date.startsWith(`${selected}-`))
    .sort((a, b) => a.date.localeCompare(b.date))
  const costs = table.costs
    .filter((row) => row.date.startsWith(`${selected}-`))
    .sort((a, b) => a.date.localeCompare(b.date) || a.service.localeCompare(b.service))
  const explicitMonthly = periods.some((period) => period.monthly)
  const firstOfMonths = periods.every((period) => period.date.endsWith('-01'))
  if (explicitMonthly && !firstOfMonths)
    fail('The CSV mixes daily and monthly periods. Export one granularity at a time.')
  const granularity: Granularity = firstOfMonths ? 'MONTHLY' : 'DAILY'
  if (granularity === 'MONTHLY' && !explicitMonthly) {
    table.warnings.push(
      'All dates fall on the first of a month, so this CSV is treated as monthly. For a daily recap, export a range that includes other dates.',
    )
  }
  if (years.length > 1)
    table.warnings.push('This CSV contains multiple years. Only the selected year is shown.')
  if (granularity === 'DAILY') {
    const span =
      Math.round((Date.parse(periods.at(-1)!.date) - Date.parse(periods[0].date)) / DAY_MS) + 1
    if (span > periods.length)
      table.warnings.push(
        'Some days are missing from this CSV. Missing days are excluded rather than counted as zero.',
      )
  } else {
    const months = periods.map((period) => Number(period.date.slice(5, 7)))
    if (months.at(-1)! - months[0] + 1 > months.length)
      table.warnings.push(
        'Some months are missing from this CSV. Missing months are excluded rather than counted as zero.',
      )
  }
  const today = new Date().toISOString().slice(0, 10)
  if (periods.some((period) => period.date > today))
    fail('This CSV includes future periods. Export historical costs with forecasts turned off.')
  const start = periods[0].date
  let end = periods.at(-1)!.date
  if (granularity === 'MONTHLY') {
    const last = new Date(end)
    end = new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 0))
      .toISOString()
      .slice(0, 10)
    if (end > today) {
      end = today
      table.warnings.push(
        'The final month is still in progress. Its cost may change as AWS finalizes usage.',
      )
    }
  }
  if (start !== `${selected}-01-01` || end !== `${selected}-12-31`) {
    table.warnings.push('This is a partial-year recap. The date range is shown with your results.')
  }
  return {
    version: 1,
    source: 'csv',
    year: selected,
    start,
    end,
    granularity,
    currency: table.currency,
    metric: table.metric,
    costs,
    warnings: table.warnings,
  }
}
