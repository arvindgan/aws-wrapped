import type { Report } from '../core/types'
import { validateReport } from '../core/validate-report'

export type Config = {
  mode?: 'local' | 'offline'
  token?: string
  profile?: string
  year?: number
  regions?: string[]
  demo?: boolean
  report?: Report
}

const raw = document.getElementById('aw-config')!
export const config: Config = JSON.parse(raw.textContent || '{}')
raw.textContent = '{}'
export const isLocal = config.mode === 'local' && !!config.token
export const isHosted = !config.mode && /^https?:$/.test(location.protocol)
export const thisYear = new Date().getUTCFullYear()
export const year = config.report?.year ?? config.year ?? thisYear

/** Keep an immutable copy of the *public assets* for an offline save. Never serialize the live UI. */
const publicAssets = !isLocal
  ? {
      style: document.getElementById('aw-style')!.outerHTML,
      script: document.currentScript!.outerHTML,
      licenses: document.getElementById('aw-licenses')!.outerHTML,
      csp: document
        .querySelector('meta[http-equiv="Content-Security-Policy"]')!
        .outerHTML.replace("connect-src 'self'", "connect-src 'none'")
        .replace("media-src 'self'", 'media-src')
        .replace("img-src 'self'", 'img-src'),
    }
  : null

export async function localApi(
  path: 'profiles' | 'collect' | 'export',
  body?: object,
  signal?: AbortSignal,
): Promise<Response> {
  if (!isLocal) throw new Error('Start the local app to use an AWS profile.')
  let result: Response
  try {
    result = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'X-AWS-Wrapped-Token': config.token!,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      redirect: 'error',
      signal,
    })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error(
      'Could not reach the local app. Check that the command is still running in your terminal.',
    )
  }
  if (!result.ok) {
    const failure = await result.json().catch(() => ({}))
    throw new Error(failure.error || 'The local app could not complete your request.')
  }
  return result
}

export function download(blob: Blob, filename: string) {
  const link = document.createElement('a')
  const url = URL.createObjectURL(blob)
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export async function savePrivateReport(report: Report) {
  const filename = 'aws-' + report.year + '.wrapped.html'
  if (isLocal) {
    const response = await localApi('export', { report })
    return download(await response.blob(), filename)
  }
  const { style, script, csp, licenses } = publicAssets!
  const payload = JSON.stringify({ mode: 'offline', report: validateReport(report) }).replace(
    /[<>&\u2028\u2029]/g,
    (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
  )
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8">' +
    csp +
    '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer">' +
    '<title>AWS Wrapped · Private recap</title>' +
    style +
    '</head><body><div id="root"></div>' +
    '<script type="application/json" id="aw-config">' +
    payload +
    '</script>' +
    licenses +
    script +
    '</body></html>'
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), filename)
}
