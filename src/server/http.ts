import { createServer, type IncomingMessage, type ServerResponse, type Server } from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import type { AddressInfo } from 'node:net'
import type { CollectOptions, Report } from '../core/types.js'
import { AwsCollectionError, collectReport, listProfiles } from './aws.js'
import {
  ReportValidationError,
  record,
  textField,
  yearField,
  regionFields,
  validateReport,
} from '../core/validate-report.js'
export { validateReport } from '../core/validate-report.js'

const CONFIG_ELEMENT = '<script type="application/json" id="aw-config">{}</script>'
const MAX_BODY = 16 * 1024 * 1024

export interface AppConfig {
  mode: 'local' | 'offline'
  token?: string
  year?: number
  profile?: string
  regions?: string[]
  demo?: boolean
  report?: Report
}
export interface LocalServerOptions {
  html: string
  config?: Omit<AppConfig, 'mode' | 'token'>
  port?: number
  collect?: (options: CollectOptions) => Promise<Report>
  profiles?: () => Promise<string[]>
}
export interface LocalServer {
  server: Server
  url: string
  token: string
  close(): Promise<void>
}

/** Escaping prevents imported strings from terminating the JSON script element. */
export function escapeScriptJson(value: unknown): string {
  return JSON.stringify(value).replace(
    /[<>&\u2028\u2029]/g,
    (char) =>
      ({
        '<': '\\u003c',
        '>': '\\u003e',
        '&': '\\u0026',
        '\u2028': '\\u2028',
        '\u2029': '\\u2029',
      })[char]!,
  )
}

export function injectConfig(html: string, config: AppConfig): string {
  if (!html.includes(CONFIG_ELEMENT))
    throw new Error(
      'The built website is missing its configuration placeholder. Run npm run build and try again.',
    )
  return html.replace(
    CONFIG_ELEMENT,
    () => `<script type="application/json" id="aw-config">${escapeScriptJson(config)}</script>`,
  )
}

export function offlineHtml(html: string, report: Report): string {
  const result = injectConfig(html, { mode: 'offline', report: validateReport(report) })
  // This document must be useful without a server. The browser blocks outgoing requests.
  const policy =
    "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
  return result.replace(
    /<head(?:\s[^>]*)?>/i,
    (head) => `${head}<meta http-equiv="Content-Security-Policy" content="${policy}">`,
  )
}

class RequestError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

function parseCollection(value: unknown): CollectOptions {
  const data = record(value)
  if (data.consent !== true)
    throw new RequestError(
      400,
      'Confirm read access and AWS API charges before generating your recap.',
    )
  let profile: string | undefined
  if (data.profile !== undefined && data.profile !== '') {
    profile = textField(data.profile, 128)
    if (!profile.trim() || /[\x00-\x1f\x7f]/.test(profile))
      throw new RequestError(400, 'Choose a valid AWS profile.')
  }
  return {
    year: yearField(data.year),
    ...(profile ? { profile } : {}),
    ...(data.regions === undefined ? {} : { regions: regionFields(data.regions) }),
  }
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if ((req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new RequestError(415, 'Send the request as application/json.')
  const declared = Number(req.headers['content-length'])
  if (declared > MAX_BODY)
    throw new RequestError(413, 'This report is too large. Import a smaller report.')
  const chunks: Buffer[] = []
  let length = 0
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    length += buffer.length
    if (length > MAX_BODY)
      throw new RequestError(413, 'This report is too large. Import a smaller report.')
    chunks.push(buffer)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'The request contains invalid JSON.')
  }
}
function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
}
function constantToken(candidate: string | string[] | undefined, token: string): boolean {
  if (typeof candidate !== 'string') return false
  const a = Buffer.from(candidate)
  const b = Buffer.from(token)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function startLocalServer(options: LocalServerOptions): Promise<LocalServer> {
  const token = randomBytes(32).toString('base64url')
  const nonce = randomBytes(24).toString('base64url')
  const html = injectConfig(options.html, { ...options.config, mode: 'local', token }).replace(
    '<script>',
    () => `<script nonce="${nonce}">`,
  )
  let origin = ''
  let collecting = false
  const activeCollections = new Set<AbortController>()
  const collect = options.collect ?? collectReport
  const profiles = options.profiles ?? listProfiles
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
    res.setHeader(
      'Content-Security-Policy',
      `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'`,
    )
    try {
      if (req.headers.host !== new URL(origin).host)
        throw new RequestError(403, 'This app is available only through its local address.')
      const requestOrigin = req.headers.origin
      if (requestOrigin !== undefined && requestOrigin !== origin)
        throw new RequestError(403, 'Requests must come from this local app.')
      if (req.headers['sec-fetch-site'] === 'cross-site')
        throw new RequestError(403, 'Requests must come from this local app.')
      const path = req.url
      if (req.method === 'GET' && path === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(html)
        return
      }
      if (req.method === 'GET' && path === '/favicon.ico') {
        res.writeHead(204)
        res.end()
        return
      }
      if (!path?.startsWith('/api/')) throw new RequestError(404, 'Page not found.')
      if (!constantToken(req.headers['x-aws-wrapped-token'], token))
        throw new RequestError(403, 'Reload this local app to reconnect.')
      if (req.method === 'GET' && path === '/api/profiles') {
        try {
          json(res, 200, { profiles: await profiles() })
        } catch {
          throw new RequestError(
            500,
            'Could not read local AWS profile names. You can use your default AWS session or import a CSV.',
          )
        }
        return
      }
      if (req.method === 'POST' && path === '/api/collect') {
        const collection = parseCollection(await readJson(req))
        if (res.destroyed) return
        // Keep this check and lock synchronous, even if two bodies arrive in chunks.
        if (collecting)
          throw new RequestError(
            409,
            'A recap is already being collected. Wait for it to finish or cancel it.',
          )
        collecting = true
        const controller = new AbortController()
        activeCollections.add(controller)
        const stop = () => {
          if (!res.writableEnded) controller.abort()
        }
        res.on('close', stop)
        try {
          const report = await collect({ ...collection, signal: controller.signal })
          if (!res.destroyed) json(res, 200, { report: validateReport(report) })
        } finally {
          collecting = false
          activeCollections.delete(controller)
          res.off('close', stop)
        }
        return
      }
      if (req.method === 'POST' && path === '/api/export') {
        const body = record(await readJson(req))
        const report = validateReport(body.report)
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Disposition': `attachment; filename="aws-${report.year}.wrapped.html"`,
        })
        res.end(offlineHtml(options.html, report))
        return
      }
      throw new RequestError(404, 'Endpoint not found.')
    } catch (error) {
      if (res.destroyed || res.writableEnded) return
      if (error instanceof RequestError) json(res, error.status, { error: error.message })
      else if (error instanceof ReportValidationError) json(res, 400, { error: error.message })
      else if (error instanceof AwsCollectionError)
        json(res, error.code === 'ABORTED' ? 499 : 400, { error: error.message })
      else
        json(res, 500, {
          error:
            'Could not complete this request. Check your AWS session and billing permissions, or try importing a CSV.',
        })
    }
  })
  server.requestTimeout = 30_000
  server.headersTimeout = 10_000
  server.keepAliveTimeout = 5_000
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(options.port ?? 0, '127.0.0.1', () => {
      server.off('error', reject)
      resolve()
    })
  })
  const address = server.address() as AddressInfo
  origin = `http://127.0.0.1:${address.port}`
  return {
    server,
    url: `${origin}/`,
    token,
    close: async () => {
      for (const controller of activeCollections) controller.abort()
      server.closeAllConnections()
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
    },
  }
}
