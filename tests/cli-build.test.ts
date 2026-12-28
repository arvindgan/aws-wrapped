import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { execFile, spawn, type ChildProcess } from 'node:child_process'
import { promisify } from 'node:util'
import { unzipSync } from 'fflate'

const execute = promisify(execFile)
const CLI = resolve('dist/cli.js')
const directories: string[] = []
const children: ChildProcess[] = []
async function workspace() {
  const directory = await mkdtemp(join(tmpdir(), 'aws-wrapped-build-test-'))
  directories.push(directory)
  return {
    directory,
    env: {
      PATH: process.env.PATH,
      HOME: directory,
      AWS_CONFIG_FILE: join(directory, 'no-config'),
      AWS_SHARED_CREDENTIALS_FILE: join(directory, 'no-credentials'),
      AWS_EC2_METADATA_DISABLED: 'true',
    },
  }
}
afterEach(async () => {
  for (const child of children.splice(0)) if (child.exitCode === null) child.kill('SIGTERM')
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe.skipIf(!existsSync(CLI))('built command smoke tests', () => {
  it('launches via an npx URL in a clean folder with no public registry access', async () => {
    const { directory, env } = await workspace()
    const bytes = await readFile('dist/web/cli.tgz')
    const requests: string[] = []
    const http = createServer((req, res) => {
      requests.push(req.url!)
      if (req.url === '/cli.tgz')
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' }).end(bytes)
      else res.writeHead(404).end()
    })
    await new Promise<void>((ok, fail) => {
      http.once('error', fail)
      http.listen(0, '127.0.0.1', ok)
    })
    try {
      const addr = http.address()
      if (!addr || typeof addr === 'string') throw new Error('Expected a loopback address')
      const root = 'http://127.0.0.1:' + addr.port
      const result = await execute('npx', ['--yes', root + '/cli.tgz', '--version'], {
        cwd: directory,
        timeout: 12000,
        env: {
          ...env,
          npm_config_cache: join(directory, 'cache'),
          npm_config_update_notifier: 'false',
          npm_config_audit: 'false',
          npm_config_registry: root + '/registry/',
          npm_config_fetch_retries: '0',
        },
      })
      expect(result.stdout.trim()).toBe(JSON.parse(await readFile('package.json', 'utf8')).version)
      expect([...new Set(requests)]).toEqual(['/cli.tgz'])
      expect(existsSync(join(directory, 'node_modules'))).toBe(false)
    } finally {
      http.closeAllConnections()
      http.close()
    }
  }, 18000)
  it('starts the public ZIP offline without installing packages or cloning the repository', async () => {
    const { directory, env } = await workspace()
    const archive = unzipSync(await readFile('dist/web/aws-wrapped-local.zip'))
    expect(Object.keys(archive).sort()).toEqual([
      'aws-wrapped/LICENSE',
      'aws-wrapped/START HERE.txt',
      'aws-wrapped/aws-wrapped.mjs',
      'aws-wrapped/package.json',
    ])
    expect(Buffer.from(archive['aws-wrapped/aws-wrapped.mjs'])).toEqual(await readFile(CLI))
    for (const [name, body] of Object.entries(archive)) {
      await writeFile(join(directory, name.slice('aws-wrapped/'.length)), body)
    }
    const result = await execute('npm', ['start', '--', '--version'], {
      cwd: directory,
      env: { ...env, npm_config_offline: 'true', npm_config_update_notifier: 'false' },
    })
    expect(result.stdout.trim().split('\n').pop()).toBe(
      JSON.parse(await readFile('package.json', 'utf8')).version,
    )
    expect(existsSync(join(directory, 'node_modules'))).toBe(false)
  })
  it('prints a version and exports a standalone fictional recap without AWS credentials', async () => {
    const { directory, env } = await workspace()
    const output = join(directory, 'demo.wrapped.html')
    const version = await execute(process.execPath, [CLI, '--version'], { env })
    expect(version.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/)
    await execute(process.execPath, [CLI, '--demo', '--year', '2026', '--output', output], { env })
    const html = await readFile(output, 'utf8')
    const data = JSON.parse(html.match(/id="aw-config">(.*?)<\/script>/)![1])
    expect(data.mode).toBe('offline')
    expect(data.report.source).toBe('demo')
    expect(data.report.costs.length).toBeGreaterThan(100)
    expect(data).not.toHaveProperty('token')
    expect(data).not.toHaveProperty('profile')
    expect(html).toContain("connect-src 'none'")
  })
  it('exports an actual supported CSV through the built command', async () => {
    const { directory, env } = await workspace()
    const output = join(directory, 'import.wrapped.json')
    await execute(
      process.execPath,
      [CLI, '--csv', resolve('examples/example-monthly.csv'), '--output', output],
      { env },
    )
    const data = JSON.parse(await readFile(output, 'utf8'))
    expect(data.source).toBe('csv')
    expect(data.granularity).toBe('MONTHLY')
    expect(data.costs.length).toBeGreaterThan(0)
  })
  it('refuses a non-interactive AWS export without consent', async () => {
    const { directory, env } = await workspace()
    await expect(
      execute(process.execPath, [CLI, '--cloudshell'], { env, cwd: directory }),
    ).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining('requires confirmation') })
    expect(existsSync(join(directory, 'aws-2026.wrapped.html'))).toBe(false)
  })
  it('opens an actual local server and exits cleanly when stopped', async () => {
    const { directory, env } = await workspace()
    await writeFile(
      env.AWS_CONFIG_FILE,
      '[profile lab]\nregion = us-east-1\n[sso-session lab-login]\nsso_region = us-east-1\n[services local]\nname = local\n',
    )
    await writeFile(env.AWS_SHARED_CREDENTIALS_FILE, '[sandbox]\nregion = us-east-2\n')
    const portable = join(directory, 'aws-wrapped.mjs')
    await copyFile(resolve('dist/web/aws-wrapped.mjs'), portable)
    const child = spawn(process.execPath, [portable, '--demo', '--no-open'], {
      cwd: directory,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    const url = await new Promise<string>((resolveUrl, reject) => {
      let output = ''
      const timer = setTimeout(() => reject(new Error('CLI did not print its local address')), 5000)
      child.stdout!.on('data', (chunk) => {
        output += chunk.toString()
        const found = output.match(/http:\/\/127\.0\.0\.1:\d+\//)
        if (found) {
          clearTimeout(timer)
          resolveUrl(found[0])
        }
      })
      child.once('error', (error) => {
        clearTimeout(timer)
        reject(error)
      })
    })
    const page = await fetch(url)
    expect(page.status).toBe(200)
    const html = await page.text()
    const config = JSON.parse(html.match(/id="aw-config">(.*?)<\/script>/)![1])
    expect(config).toMatchObject({ mode: 'local', demo: true })
    expect(typeof config.token).toBe('string')
    expect(html).toContain('<script nonce=')
    expect((await fetch(`${url}api/profiles`)).status).toBe(403)
    const response = await fetch(url + 'api/profiles', {
      headers: { 'X-AWS-Wrapped-Token': config.token },
    })
    expect(await response.json()).toEqual({ profiles: ['lab', 'sandbox'] })
    const ended = new Promise<number | null>((resolveExit) => child.once('exit', resolveExit))
    child.kill('SIGTERM')
    expect(await ended).toBe(0)
  })
})
