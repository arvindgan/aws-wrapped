import { afterEach, describe, expect, it, vi } from 'vitest'
import { request } from 'node:http'
import type { Report } from '../src/core/types.js'
import {
  escapeScriptJson,
  injectConfig,
  offlineHtml,
  startLocalServer,
  validateReport,
  type LocalServer,
} from '../src/server/http.js'
import { AwsCollectionError } from '../src/server/aws.js'

const HTML =
  '<!doctype html><html><head><title>Wrapped</title></head><body><script type="application/json" id="aw-config">{}</script><script>window.test = true</script></body></html>'
const REPORT: Report = {
  version: 1,
  source: 'aws',
  year: 2026,
  start: '2026-01-01',
  end: '2026-12-20',
  currency: 'USD',
  metric: 'Unblended cost',
  granularity: 'MONTHLY',
  costs: [{ date: '2026-01-01', service: 'AWS Lambda', amount: 12 }],
  warnings: [],
}
const sessions: LocalServer[] = []
async function boot(overrides: Partial<Parameters<typeof startLocalServer>[0]> = {}) {
  const result = await startLocalServer({
    html: HTML,
    collect: vi.fn().mockResolvedValue(REPORT),
    profiles: vi.fn().mockResolvedValue(['default', 'work']),
    ...overrides,
  })
  sessions.push(result)
  return result
}
afterEach(async () => {
  await Promise.all(sessions.splice(0).map((server) => server.close()))
})
function headers(server: LocalServer) {
  return {
    'X-AWS-Wrapped-Token': server.token,
    'Content-Type': 'application/json',
    Origin: server.url.slice(0, -1),
  }
}
async function collect(server: LocalServer, data: unknown = { year: 2026, consent: true }) {
  return fetch(`${server.url}api/collect`, {
    method: 'POST',
    headers: headers(server),
    body: JSON.stringify(data),
  })
}

describe('local HTTP privacy boundary', () => {
  it('does no profile or AWS work at startup and embeds a unique token', async () => {
    const collectFn = vi.fn().mockResolvedValue(REPORT)
    const profiles = vi.fn().mockResolvedValue([])
    const first = await boot({
      collect: collectFn,
      profiles,
      config: { year: 2026, profile: 'work' },
    })
    const second = await boot()
    const response = await fetch(first.url)
    const html = await response.text()
    expect(html).toContain(first.token)
    expect(html).toContain('"profile":"work"')
    expect(html).toContain('<script nonce=')
    expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'none'")
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(first.token).not.toBe(second.token)
    expect(collectFn).not.toHaveBeenCalled()
    expect(profiles).not.toHaveBeenCalled()
  })
  it('requires a token for every API and explicit consent before AWS collection', async () => {
    const fn = vi.fn().mockResolvedValue(REPORT)
    const server = await boot({ collect: fn })
    expect((await fetch(`${server.url}api/profiles`)).status).toBe(403)
    expect((await collect(server, { year: 2026 })).status).toBe(400)
    expect(fn).not.toHaveBeenCalled()
    const profiles = await fetch(`${server.url}api/profiles`, { headers: headers(server) })
    expect(await profiles.json()).toEqual({ profiles: ['default', 'work'] })
    expect((await collect(server)).status).toBe(200)
    expect(fn).toHaveBeenCalledOnce()
  })
  it('rejects hostile Origin, Host, null origin and cross-site requests', async () => {
    const server = await boot()
    for (const origin of ['https://example.com', 'null', 'http://localhost:9999']) {
      const response = await fetch(`${server.url}api/profiles`, {
        headers: { ...headers(server), Origin: origin },
      })
      expect(response.status).toBe(403)
    }
    expect((await fetch(server.url, { headers: { 'Sec-Fetch-Site': 'cross-site' } })).status).toBe(
      403,
    )
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const req = request(server.url, { headers: { Host: 'malicious.example' } }, (res) => {
        res.resume()
        resolve(res.statusCode)
      })
      req.on('error', reject)
      req.end()
    })
    expect(status).toBe(403)
  })
  it('serves no arbitrary files or unrecognized API routes', async () => {
    const server = await boot()
    for (const path of ['.env', '../package.json', 'api/../../package.json', 'api/credentials']) {
      expect((await fetch(`${server.url}${path}`, { headers: headers(server) })).status).toBe(404)
    }
  })
  it('rejects invalid JSON, content types, profile names and regions', async () => {
    const server = await boot()
    const malformed = await fetch(`${server.url}api/collect`, {
      method: 'POST',
      headers: headers(server),
      body: '{',
    })
    expect(malformed.status).toBe(400)
    const text = await fetch(`${server.url}api/collect`, {
      method: 'POST',
      headers: { ...headers(server), 'Content-Type': 'text/plain' },
      body: '{}',
    })
    expect(text.status).toBe(415)
    for (const body of [
      { year: 2026, consent: true, profile: 'name\nattack' },
      { year: 9999, consent: true },
      { year: 2026, consent: true, regions: ['https://evil.test'] },
    ]) {
      expect((await collect(server, body)).status).toBe(400)
    }
  })
  it('forwards selected options only and returns aggregate report', async () => {
    const fn = vi.fn().mockResolvedValue(REPORT)
    const server = await boot({ collect: fn })
    const response = await collect(server, {
      year: 2026,
      consent: true,
      profile: 'personal',
      regions: ['us-east-1'],
      secret: 'discard-me',
    })
    expect(await response.json()).toEqual({ report: REPORT })
    expect(fn.mock.calls[0][0]).toMatchObject({
      year: 2026,
      profile: 'personal',
      regions: ['us-east-1'],
    })
    expect(fn.mock.calls[0][0]).not.toHaveProperty('secret')
  })
  it('does not leak raw exception details', async () => {
    const server = await boot({
      collect: vi.fn().mockRejectedValue(new Error('SECRET arn:aws:iam::123456789012:user/test')),
    })
    const response = await collect(server)
    expect(response.status).toBe(500)
    expect(await response.text()).not.toMatch(/SECRET|123456789012/)
  })
  it('returns actionable known AWS errors', async () => {
    const server = await boot({
      collect: vi
        .fn()
        .mockRejectedValue(
          new AwsCollectionError('ACCESS_DENIED', 'Billing read access is required.'),
        ),
    })
    const response = await collect(server)
    expect(response.status).toBe(400)
    expect(await response.json()).toEqual({ error: 'Billing read access is required.' })
  })
  it('prevents overlapping collection and aborts work when the client disconnects', async () => {
    let signal: AbortSignal | undefined
    let finish: ((report: Report) => void) | undefined
    const fn = vi.fn((options) => {
      signal = options.signal
      return new Promise<Report>((resolve) => {
        finish = resolve
      })
    })
    const server = await boot({ collect: fn })
    const controller = new AbortController()
    const pending = fetch(`${server.url}api/collect`, {
      method: 'POST',
      headers: headers(server),
      body: JSON.stringify({ year: 2026, consent: true }),
      signal: controller.signal,
    }).catch(() => undefined)
    await vi.waitFor(() => expect(fn).toHaveBeenCalledOnce())
    expect((await collect(server)).status).toBe(409)
    controller.abort()
    await pending
    await vi.waitFor(() => expect(signal?.aborted).toBe(true))
    finish!(REPORT)
  })
  it('exports a standalone report without local token or profile', async () => {
    const server = await boot({ config: { profile: 'private-profile' } })
    const response = await fetch(`${server.url}api/export`, {
      method: 'POST',
      headers: headers(server),
      body: JSON.stringify({
        report: { ...REPORT, token: 'private-token', profile: 'private-profile' },
      }),
    })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('aws-2026.wrapped.html')
    const exported = await response.text()
    expect(exported).toContain('"mode":"offline"')
    expect(exported).toContain("connect-src 'none'")
    expect(exported).not.toContain(server.token)
    expect(exported).not.toContain('private-profile')
    expect(exported).not.toContain('private-token')
  })
})

describe('safe offline report serialization', () => {
  it('escapes script terminators, Unicode line separators and replacement metacharacters', () => {
    const dangerous = "</script><script>alert(1)</script> $& $` $' \u2028\u2029"
    const config = { mode: 'offline' as const, report: { ...REPORT, warnings: [dangerous] } }
    const result = injectConfig(HTML, config)
    expect(result.match(/<script/g)).toHaveLength(2)
    const embedded = result.match(/id="aw-config">(.*?)<\/script>/)![1]
    expect(JSON.parse(embedded)).toEqual(config)
    expect(escapeScriptJson(config)).not.toContain('</script>')
  })
  it('rebuilds report objects using only known fields', () => {
    const report = validateReport({
      ...REPORT,
      accessKey: 'private',
      costs: [{ ...REPORT.costs[0], accountId: '123456789012' }],
    })
    expect(report).toEqual(REPORT)
  })
  it('rejects unsupported shapes, dates, number values and oversized reports', () => {
    for (const report of [
      null,
      {},
      { ...REPORT, version: 2 },
      { ...REPORT, start: '2026-02-31' },
      { ...REPORT, costs: [{ ...REPORT.costs[0], amount: Infinity }] },
      { ...REPORT, costs: new Array(100_001).fill(REPORT.costs[0]) },
      { ...REPORT, end: '2025-01-01' },
      { ...REPORT, currency: 'invalid' },
      { ...REPORT, warnings: ['Account 123456789012'] },
      {
        ...REPORT,
        costs: [{ ...REPORT.costs[0], service: 'arn:aws:iam::123456789012:user/test' }],
      },
    ]) {
      expect(() => validateReport(report)).toThrow()
    }
  })
  it('preserves negative credits and optional activity with bounded region values', () => {
    const report = {
      ...REPORT,
      costs: [{ ...REPORT.costs[0], amount: -5 }],
      activity: {
        start: '2026-01-01',
        end: '2026-12-20',
        regions: ['us-east-1'],
        lambdaInvocations: 123,
        trail: {
          start: '2026-12-01',
          end: '2026-12-20',
          writes: 20,
          topAction: 'CreateFunction',
          truncated: true,
        },
      },
    }
    expect(validateReport(report)).toEqual(report)
    expect(offlineHtml(HTML, report)).toContain('Content-Security-Policy')
  })
})

describe('portable report shape validation', () => {
  it.each([
    { source: ['aws'] },
    { granularity: ['DAILY'] },
    { start: '2025-12-31' },
    { end: '2027-12-31' },
    {
      activity: {
        start: '2026-01-01',
        end: '2026-12-20',
        regions: ['us-east-1'],
        lambdaInvocations: 1.25,
      },
    },
    {
      activity: {
        start: '2026-01-01',
        end: '2026-12-20',
        regions: ['us-east-1'],
        trail: { start: '2025-12-01', end: '2026-12-20', writes: 17 },
      },
    },
  ])('rejects unsupported metadata or reporting periods, case %#', (data) => {
    expect(() => validateReport({ ...REPORT, ...data })).toThrow()
  })
})
