import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createServer } from 'node:http'
import { startLocalServer } from '../src/server/http.js'
import { createDemoReport } from '../src/core/demo.js'
import { AwsCollectionError } from '../src/server/aws.js'
import type { CollectOptions } from '../src/core/types.js'

const file = resolve('dist/web/index.html')
const url = pathToFileURL(file).href
const home = async (page: Page) => {
  await page.goto(url)
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Your year')
  await page.evaluate(() => document.fonts.ready)
}
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
async function demo(page: Page) {
  await home(page)
  await button(page, 'Try demo').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
}
async function assertNoClipping(page: Page) {
  const dimensions = await page.evaluate(() => {
    const root = document.documentElement
    return [root.scrollWidth - root.clientWidth, root.scrollHeight - root.clientHeight]
  })
  expect(dimensions[0]).toBeLessThanOrEqual(1)
  expect(dimensions[1]).toBeLessThanOrEqual(2)
}
function monitorNetwork(page: Page) {
  const requests: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) requests.push(req.url())
  })
  return requests
}
test('demo works offline with navigation, interactive quiz, replay and no remote requests', async ({
  page,
  context,
}) => {
  const requests = monitorNetwork(page)
  await context.setOffline(true)
  await demo(page)
  expect(await page.locator('.seek button').count()).toBeGreaterThanOrEqual(16)
  await expect(button(page, 'Start my Wrapped')).toBeVisible()
  await button(page, 'Start my Wrapped').click()
  await expect(page.locator('[data-scene="intro"]')).toBeVisible()
  await expect(page.locator('h1')).toContainText('14')
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-scene="guess"]')).toBeVisible()
  await page.locator('.guess-list button').filter({ hasText: 'CloudWatch' }).click()
  await expect(page.locator('[data-scene="top"]')).toBeVisible()
  await expect(page.getByText('You called it!')).toBeVisible()
  await expect(page.locator('.rank-list li')).toHaveCount(5)
  await expect(page.locator('.rank-list')).toContainText('$2,881.42')
  await button(page, 'Hide costs').click()
  await expect(page.locator('.rank-list')).not.toContainText('$')
  await expect(page.locator('.rank-list')).toContainText('27.5%')
  await button(page, 'Go to The monthly mix').click()
  await page.getByRole('button', { name: /January ·/ }).click()
  await expect(page.locator('.chart-focus')).toContainText('January')
  await page.keyboard.press('End')
  await expect(page.locator('.stat')).toContainText('The Log Collector')
  await button(page, 'Replay').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await button(page, 'Exit story').click()
  await expect(button(page, 'Try demo')).toBeVisible()
  expect(requests).toEqual([])
})

test('welcome stays put with reduced motion and supports Start, Next, Home and replay', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-12-20T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-20T12:00:01Z'))
  await demo(page)
  await page.clock.runFor(15_000)
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await expect(button(page, 'Next card')).toBeVisible()
  await expect(button(page, 'View details')).toBeVisible()
  await button(page, 'Start my Wrapped').click()
  await expect(page.locator('[data-scene="intro"]')).toBeVisible()
  await page.keyboard.press('Home')
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await button(page, 'Next card').click()
  await expect(page.locator('[data-scene="intro"]')).toBeVisible()
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await page.keyboard.press('End')
  await button(page, 'Replay').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await expect(page.locator('.player span')).toContainText('01')
})

test('manual mode keeps every chapter and controls in a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await demo(page)
  const count = await page.locator('.seek button').count()
  expect(count).toBeGreaterThanOrEqual(16)
  for (const size of [
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size)
    await page.keyboard.press('Home')
    for (let i = 0; i < count; i++) {
      if (i < 4)
        await expect(page.locator('[data-scene]')).toHaveAttribute(
          'data-scene',
          ['welcome', 'intro', 'guess', 'top'][i],
        )
      if (i === count - 1) await expect(page.locator('[data-scene="personality"]')).toBeVisible()
      await expect(page.locator('.seek button[aria-current]')).toHaveCount(1)
      await expect(page.locator('.player span')).toContainText(String(i + 1).padStart(2, '0'))
      await assertNoClipping(page)
      if (i !== count - 1) await page.keyboard.press('ArrowRight')
    }
  }
})
test('each PNG format is downloadable, money opt-in resets on reopen', async ({ page }) => {
  await demo(page)
  await page.keyboard.press('End')
  await button(page, 'Get my share card').click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/costs hidden/)
  for (const [name, w, h] of [
    ['Post 4:5', 1080, 1350],
    ['Story 9:16', 1080, 1920],
  ] as const) {
    await button(page, name).click()
    await expect(dialog.getByRole('img')).toBeVisible()
    const saved = page.waitForEvent('download')
    await button(page, 'Download PNG').click()
    const png = await readFile(await (await saved).path())
    expect(png.readUInt32BE(16)).toEqual(w)
    expect(png.readUInt32BE(20)).toEqual(h)
  }
  await page.getByLabel('Include net cost').check()
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/net cost shown/)
  await page.getByRole('combobox', { name: 'Card' }).selectOption('top')
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/CloudWatch/)
  await page.keyboard.press('Escape')
  await button(page, 'Get my share card').click()
  await expect(page.getByLabel('Include net cost')).not.toBeChecked()
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/costs hidden/)
})
test('file picker recovers from invalid content and imports real example shapes', async ({
  page,
}) => {
  const requests = monitorNetwork(page)
  await home(page)
  await button(page, 'Import CSV').click()
  const upload = page.locator('input[type="file"]')
  await upload.setInputFiles({
    name: 'malformed.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('malformed'),
  })
  await expect(page.getByRole('alert')).toBeVisible()
  await upload.setInputFiles('examples/example-monthly.csv')
  await expect(page.locator('.file-preview')).toContainText('Monthly')
  await button(page, 'Remove file').click()
  await expect(page.locator('.file-preview')).not.toBeVisible()
  await upload.setInputFiles('examples/example-daily.csv')
  await expect(page.locator('.file-preview')).toContainText('Daily')
  await button(page, 'Play my Wrapped').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await expect(button(page, 'Show costs')).toBeVisible()
  await expect(page.locator('.source')).toContainText('CSV')
  await expect(page.locator('.seek')).not.toContainText('Lambda invocations')
  await button(page, 'View details').click()
  await expect(page.getByRole('dialog')).toContainText('Amounts hidden')
  await page.getByRole('dialog').getByRole('button', { name: 'Show costs' }).click()
  await expect(page.getByRole('dialog')).toContainText('$')
  expect(requests).toEqual([])
})
test('import year selection, CSV sensitivity and standalone private offline copy', async ({
  page,
  context,
}) => {
  await home(page)
  await button(page, 'Import CSV').click()
  const content =
    'Service,AWS Lambda($),secret-project($),Amazon S3($),Total costs($)\n2024-01-01,2,1,0,3\n2025-01-01,5,1,2,8'
  await page.locator('input[type=file]').setInputFiles({
    name: 'private-account.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(content),
  })
  await page.getByRole('combobox').selectOption('2024')
  await expect(page.locator('.file-preview')).toContainText('2024')
  await button(page, 'Play my Wrapped').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await button(page, 'Start my Wrapped').click()
  await expect(page.locator('.stat')).toHaveText('1')
  await button(page, 'View details').click()
  await button(page, 'Save offline recap').click()
  const saved = page.waitForEvent('download')
  await button(page, 'Save private HTML').click()
  const path = await (await saved).path()
  const html = await readFile(path, 'utf8')
  expect(html).not.toContain('secret-project')
  expect(html).not.toContain('private-account')
  expect(html).toContain("connect-src 'none'")
  const other = await context.newPage()
  const filePath = path + '.html'
  const download = await saved
  await download.saveAs(filePath)
  await other.goto(pathToFileURL(filePath).href)
  await expect(other.locator('[data-scene="welcome"]')).toBeVisible()
  await button(other, 'Start my Wrapped').click()
  await expect(other.locator('.stat')).toHaveText('1')
  await expect(other.locator('.source')).toContainText('2024')
  await other.close()
})
test('local profile listing is opt-in and no AWS call occurs before consent', async ({
  page,
  context,
}, testInfo) => {
  const html = await readFile(file, 'utf8')
  let listed = 0
  const calls: CollectOptions[] = []
  const local = await startLocalServer({
    html,
    profiles: async () => {
      listed++
      return ['studio-private', 'other']
    },
    collect: async (o) => {
      calls.push(o)
      return { ...createDemoReport(o.year), source: 'aws' }
    },
  })
  try {
    const requests = monitorNetwork(page)
    await page.goto(local.url)
    await expect(button(page, 'Use AWS profile')).toBeVisible()
    expect(listed).toBe(0)
    await button(page, 'Use AWS profile').click()
    await expect(page.getByRole('combobox').first()).toBeEnabled()
    expect(listed).toBe(1)
    await page.getByRole('combobox').first().selectOption('studio-private')
    await page.getByRole('checkbox').check()
    const generate = button(page, 'Generate my Wrapped')
    await expect(generate).toBeDisabled()
    await page.getByPlaceholder('us-east-1, eu-west-1').fill('us-west-2,eu-west-1')
    expect(calls).toHaveLength(0)
    await generate.click()
    await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
    await expect(page.locator('.source-text')).toContainText('AWS')
    await expect(button(page, 'Show costs')).toBeVisible()
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({
      profile: 'studio-private',
      regions: ['us-west-2', 'eu-west-1'],
    })
    await button(page, 'View details').click()
    await button(page, 'Save offline recap').click()
    const saved = page.waitForEvent('download')
    await button(page, 'Save private HTML').click()
    const path = testInfo.outputPath('local.wrapped.html')
    await (await saved).saveAs(path)
    const offline = await readFile(path, 'utf8')
    expect(offline).not.toContain(local.token)
    expect(offline).not.toContain('studio-private')
    expect(offline).toContain("connect-src 'none'")
    expect(requests.every((request) => request.startsWith(local.url))).toBeTruthy()
    const other = await context.newPage()
    await other.goto(pathToFileURL(path).href)
    await expect(other.locator('[data-scene="welcome"]')).toBeVisible()
    await expect(other.locator('.source-text')).toContainText('AWS')
    await other.close()
  } finally {
    await local.close()
  }
})
test('access failures offer CSV fallback and do not render raw messages', async ({ page }) => {
  const local = await startLocalServer({
    html: await readFile(file, 'utf8'),
    profiles: async () => [],
    collect: async () => {
      throw new AwsCollectionError('AUTH', 'Sign in to your AWS profile again.')
    },
  })
  try {
    await page.goto(local.url)
    await button(page, 'Use AWS profile').click()
    await button(page, 'Generate my Wrapped').click()
    await expect(page.getByRole('alert')).toContainText('Sign in')
    await button(page, 'Import a CSV instead').click()
    await expect(page.getByRole('heading', { name: 'Import your costs' })).toBeVisible()
  } finally {
    await local.close()
  }
})

test('playback respects hold, pause, questions, chart inspection and the final card', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.clock.install({ time: new Date('2026-12-20T12:00:00Z') })
  await page.clock.pauseAt(new Date('2026-12-20T12:00:01Z'))
  await demo(page)
  const chapter = async (id: string) =>
    expect(page.locator('[data-scene]')).toHaveAttribute('data-scene', id)
  const touch = async (start: boolean, x: number, y = 240) => {
    await page.locator('.stage').evaluate(
      (stage, { start, x, y }) => {
        const event = new Event(start ? 'touchstart' : 'touchend', { bubbles: true })
        Object.defineProperty(event, start ? 'touches' : 'changedTouches', {
          value: [{ clientX: x, clientY: y }],
        })
        stage.dispatchEvent(event)
      },
      { start, x, y },
    )
  }
  await page.clock.runFor(4_900)
  await chapter('welcome')
  await page.clock.runFor(1_300)
  await chapter('intro')
  await expect(page.locator('.stat')).toHaveText('14')
  await touch(true, 200)
  await page.clock.runFor(9_000)
  await chapter('intro')
  await touch(false, 201, 460)
  await button(page, 'Pause story').click()
  await page.clock.runFor(10_000)
  await chapter('intro')
  await button(page, 'Play story').click()
  await page.clock.runFor(8_100)
  await chapter('guess')
  await page.clock.runFor(13_000)
  await chapter('guess')
  await page.locator('.guess-list button').filter({ hasText: 'CloudWatch' }).click()
  await expect(page.locator('.celebration')).toBeVisible()
  await touch(true, 75)
  await touch(false, 265)
  await chapter('guess')
  await button(page, 'Reveal answer').click()
  await expect(page.locator('.answer')).toHaveCount(0)
  await button(page, 'Go to Your top services').click()
  await chapter('top')
  const topIndex = await page
    .locator('.seek button')
    .evaluateAll((buttons) =>
      buttons.findIndex((button) => button.getAttribute('aria-current') === 'step'),
    )
  await touch(true, 245)
  await touch(false, 40)
  await expect(page.locator('.seek button').nth(topIndex + 1)).toHaveAttribute(
    'aria-current',
    'step',
  )
  await button(page, 'Go to The monthly mix').click()
  await chapter('spend')
  await page.getByRole('button', { name: /January ·/ }).click()
  await page.clock.runFor(13_000)
  await chapter('spend')
  await expect(button(page, 'Play story')).toBeVisible()
  await button(page, 'Play story').click()
  await page.keyboard.press('End')
  await page.clock.runFor(12_000)
  await chapter('personality')
})
test('sound is opt-in, can be muted and uses embedded audio only', async ({ page }) => {
  const requests = monitorNetwork(page)
  await home(page)
  await expect(button(page, 'Sound off')).toHaveAttribute('aria-pressed', 'false')
  await button(page, 'Sound off').click()
  await expect(button(page, 'Sound on')).toHaveAttribute('aria-pressed', 'true')
  await button(page, 'Try demo').click()
  await button(page, 'Sound on').click()
  await expect(button(page, 'Sound off')).toHaveAttribute('aria-pressed', 'false')
  expect(requests).toEqual([])
})

test('static project site works under a subdirectory, including its launcher download and credits', async ({
  page,
}) => {
  const root = 'https://wrapped-demo.github.io/aws-wrapped/'
  const requested: string[] = []
  await page.route('**/*', async (route) => {
    const local = route.request().url()
    requested.push(local)
    if (local === root) await route.fulfill({ path: file, contentType: 'text/html; charset=utf-8' })
    else if (local === root + 'aws-wrapped.mjs')
      await route.fulfill({
        path: resolve('dist/web/aws-wrapped.mjs'),
        contentType: 'text/javascript',
      })
    else await route.abort()
  })
  await page.goto(root)
  await expect(page.locator('meta[name="twitter:creator"]')).toHaveAttribute(
    'content',
    '@arvtalkscloud',
  )
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
    'content',
    /social-preview\.png$/,
  )
  await button(page, 'About').click()
  await expect(page.getByRole('link', { name: 'View source on GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/wrapped-demo/aws-wrapped',
  )
  await page.keyboard.press('Escape')
  await expect(button(page, 'npm start')).toHaveCount(0)
  await expect(button(page, 'Copy npx aws-wrapped')).toBeVisible()
  await button(page, 'AWS profile guide').click()
  await page.getByText('Download a ZIP and use npm start').click()
  const zip = page.getByRole('link', { name: 'Download ZIP' })
  await expect(zip).toHaveAttribute('download', 'aws-wrapped-local.zip')
  await expect(zip).toHaveAttribute('href', './aws-wrapped-local.zip')
  await page.getByText('Prefer a single file?').click()
  const link = page.getByRole('link', { name: 'Download the local app' })
  await expect(link).toHaveAttribute('download', 'aws-wrapped.mjs')
  await expect(link).toHaveAttribute('href', './aws-wrapped.mjs')
  await page.keyboard.press('Escape')
  await button(page, 'Import CSV').click()
  await page.locator('input[type=file]').setInputFiles(resolve('examples/example-monthly.csv'))
  await page.locator('.file-preview').waitFor()
  await expect(page.locator('.file-preview')).not.toContainText('$')
  expect(requested.filter((u) => u !== root + 'favicon.ico')).toEqual([root])
})

test('the public guide copies the npm command and offers a working ZIP fallback', async ({
  page,
}) => {
  // Browser-managed downloads can bypass Playwright's route interception.
  // Serve the actual bytes on loopback, including the attachment header.
  const [html, zipBytes] = await Promise.all([
    readFile(file),
    readFile('dist/web/aws-wrapped-local.zip'),
  ])
  const requested: string[] = []
  const server = createServer((req, res) => {
    requested.push(req.url!)
    if (req.url === '/') {
      res.writeHead(200, {
        'content-type': 'text/html; charset=utf-8',
        'content-security-policy': "connect-src 'none'; frame-ancestors 'none'",
      })
      res.end(html)
    } else if (req.url === '/aws-wrapped-local.zip') {
      res.writeHead(200, {
        'content-type': 'application/zip',
        'content-disposition': 'attachment; filename="aws-wrapped-local.zip"',
      })
      res.end(zipBytes)
    } else res.writeHead(404).end()
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  try {
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('Expected loopback port')
    const root = 'http://127.0.0.1:' + address.port + '/'
    await page.setViewportSize({ width: 360, height: 735 })
    await page.goto(root)
    await expect(page.getByRole('link', { name: 'GitHub', exact: true })).toHaveAttribute(
      'href',
      'https://github.com/arvindgan/aws-wrapped',
    )
    await button(page, 'About').click()
    await expect(page.getByRole('link', { name: 'View source on GitHub' })).toHaveAttribute(
      'href',
      'https://github.com/arvindgan/aws-wrapped',
    )
    await page.keyboard.press('Escape')
    await expect(button(page, 'npm start')).toHaveCount(0)
    await button(page, 'AWS profile guide').click()
    const cmd = 'npx aws-wrapped'
    await expect(page.getByRole('link', { name: 'aws-wrapped', exact: true })).toHaveAttribute(
      'href',
      'https://www.npmjs.com/package/aws-wrapped',
    )
    for (const width of [320, 345, 375, 390, 535, 536, 768, 1440]) {
      await page.setViewportSize({ width, height: 735 })
      const sizes = await page
        .getByRole('dialog')
        .locator('.quick-start code')
        .evaluate((code) => {
          const range = document.createRange()
          range.selectNodeContents(code)
          return {
            lines: range.getClientRects().length,
            overflow: code.scrollWidth - code.clientWidth,
          }
        })
      expect(sizes.lines, 'wrap at ' + width).toBe(1)
      expect(sizes.overflow).toBeLessThanOrEqual(1)
    }
    await page.setViewportSize({ width: 360, height: 735 })
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            document.body.dataset.clip = text
          },
        },
      })
    })
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Copy ' + cmd, exact: true })
      .click()
    await expect(page.locator('body')).toHaveAttribute('data-clip', cmd)
    await page.getByText('Using AWS CloudShell?').click()
    await button(page, 'Copy ' + cmd + ' --cloudshell').click()
    await expect(page.locator('body')).toHaveAttribute('data-clip', cmd + ' --cloudshell')
    await page.getByText('Using AWS CloudShell?').click()
    await page.getByText('Download a ZIP and use npm start').click()
    await expect(button(page, 'Copy npm start')).toBeVisible()
    const dialog = page.getByRole('dialog')
    expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Download ZIP' }).click(),
    ])
    expect(download.suggestedFilename()).toBe('aws-wrapped-local.zip')
    expect(await download.failure()).toBeNull()
    expect((await readFile((await download.path())!)).equals(zipBytes)).toBe(true)
    expect(requested.filter((u) => u !== '/favicon.ico')).toEqual(['/', '/aws-wrapped-local.zip'])
  } finally {
    server.closeAllConnections()
    server.close()
  }
})

test('demo link lets a visitor make their own recap without going back through the homepage', async ({
  page,
}) => {
  const base = 'https://wrapped.test/'
  const requests = monitorNetwork(page)
  await page.route('**/*', (route) =>
    route.request().url() === base
      ? route.fulfill({ path: file, contentType: 'text/html; charset=utf-8' })
      : route.abort(),
  )
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(base + '#demo')
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await page.keyboard.press('End')
  await expect(button(page, 'Try yours')).toBeInViewport()
  await assertNoClipping(page)
  await button(page, 'Try yours').click()
  await expect(page.getByRole('heading', { name: 'Make your Wrapped' })).toBeVisible()
  await page.getByRole('button', { name: /Import a CSV/ }).click()
  const consoleLink = page.getByRole('link', { name: 'Open AWS Cost Explorer' })
  await expect(consoleLink).toHaveAttribute(
    'href',
    'https://console.aws.amazon.com/cost-management/home#/cost-explorer',
  )
  await expect(consoleLink).toHaveAttribute('rel', /noreferrer/)
  await page.locator('input[type=file]').setInputFiles(resolve('examples/example-monthly.csv'))
  await button(page, 'Play my Wrapped').click()
  await page.keyboard.press('End')
  await expect(button(page, 'Done')).toBeVisible()
  await expect(button(page, 'Try yours')).toHaveCount(0)
  expect(requests.filter((u) => !u.endsWith('/favicon.ico'))).toEqual([base])
})

for (const [hash, title] of [
  ['csv', 'Import your costs'],
  ['local', 'Run it locally'],
]) {
  test('public shortcut #' + hash + ' opens its guide without accessing AWS', async ({ page }) => {
    const base = 'https://wrapped.test/'
    const requests = monitorNetwork(page)
    await page.route('**/*', (route) =>
      route.request().url() === base
        ? route.fulfill({ path: file, contentType: 'text/html; charset=utf-8' })
        : route.abort(),
    )
    await page.goto(base + '#' + hash)
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page).toHaveURL(base)
    await page.keyboard.press('Escape')
    await expect(button(page, 'Try demo')).toBeInViewport()
    expect(requests.filter((u) => !u.endsWith('/favicon.ico'))).toEqual([base])
  })
}

test('the small-screen share panel keeps its download button visible and resets the money toggle', async ({
  page,
}) => {
  await page.setViewportSize({ width: 405, height: 720 })
  await demo(page)
  await page.keyboard.press('End')
  await button(page, 'Get my share card').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('img').waitFor()
  await expect(button(page, 'Download PNG')).toBeInViewport({ ratio: 0.99 })
  await dialog.getByRole('checkbox').check()
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/net cost shown/)
  await page.keyboard.press('Escape')
  await button(page, 'Get my share card').click()
  await expect(dialog.getByRole('checkbox')).not.toBeChecked()
  await expect(dialog.getByRole('img')).toHaveAccessibleName(/costs hidden/)
})

test('partial years and long service names fit short screens without overlapping controls', async ({
  page,
}) => {
  await home(page)
  await button(page, 'Import CSV').click()
  const start = '2025-10-01',
    end = '2025-12-28'
  const names = [
    'AWS IAM Access Analyzer',
    'AWS Global Accelerator',
    'AWS Network Firewall',
    'AWS Secrets Manager',
    'AWS Systems Manager',
  ]
  const report = {
    version: 1,
    source: 'aws',
    year: 2025,
    start,
    end,
    currency: 'USD',
    granularity: 'DAILY',
    metric: 'Unblended cost',
    warnings: [],
    costs: names.map((service, i) => ({
      date: i % 2 ? start : end,
      service,
      amount: 12345 / (i + 1),
      region: 'ap-southeast-5',
    })),
  }
  await page.locator('input[type=file]').setInputFiles({
    name: 'example.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(report)),
  })
  await button(page, 'Play my Wrapped').click()
  await button(page, 'Show costs').click()
  const count = await page.locator('.seek button').count()
  for (const [width, height] of [
    [320, 568],
    [375, 667],
    [414, 736],
    [412, 820],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await page.keyboard.press('Home')
    for (let i = 0; i < count; i++) {
      await expect(page.locator('.player span')).toContainText(String(i + 1).padStart(2, '0'))
      const dimensions = await page.evaluate(() => {
        const right = document.querySelector('.story-bottom .last')!.getBoundingClientRect()
        const playback = document.querySelector('.story-bottom .player')!.getBoundingClientRect()
        return {
          height: document.documentElement.scrollHeight - innerHeight,
          width: document.documentElement.scrollWidth - innerWidth,
          gap: right.x - playback.right,
          scene: document.querySelector('[data-scene]')!.getAttribute('data-scene'),
        }
      })
      const details = width + 'x' + height + ' · ' + dimensions.scene
      expect(dimensions.width, details).toBeLessThanOrEqual(1)
      expect(dimensions.height, details).toBeLessThanOrEqual(2)
      expect(dimensions.gap, details).toBeGreaterThanOrEqual(-1)
      if (i < count - 1) await page.keyboard.press('ArrowRight')
    }
  }
})

test('the file-mode header opens local setup and copies only the chosen Terminal command', async ({
  page,
}) => {
  await home(page)
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          document.body.dataset.copied = value
        },
      },
    })
  })
  for (const width of [320, 375, 620, 720, 770, 1280]) {
    await page.setViewportSize({ width, height: 800 })
    const launch = button(page, 'npm start')
    await expect(launch).toBeInViewport()
    const gap = await page.evaluate(
      () =>
        document.querySelector('.mast .start-link')!.getBoundingClientRect().left -
        document.querySelector('.mast .brand')!.getBoundingClientRect().right,
    )
    expect(gap).toBeGreaterThan(6)
  }
  await button(page, 'npm start').click()
  const modal = page.getByRole('dialog')
  await expect(modal.getByRole('heading', { name: 'Run it locally' })).toBeVisible()
  for (const [summary, command] of [
    ['Download a ZIP and use npm start', 'npm start'],
    ['Prefer a single file?', 'node aws-wrapped.mjs'],
  ]) {
    await modal.locator('summary').filter({ hasText: summary }).click()
    await modal.getByRole('button', { name: 'Copy ' + command, exact: true }).click()
    await expect(page.locator('body')).toHaveAttribute('data-copied', command)
  }
})

test('saved HTML imports only its data, with a blank date area on both share sizes', async ({
  page,
}) => {
  const requests = monitorNetwork(page)
  await home(page)
  await button(page, 'Import CSV').click()
  const field = page.locator('input[type="file"]')
  const upload = (contents: string) =>
    field.setInputFiles({
      name: 'saved.wrapped.html',
      mimeType: 'text/html',
      buffer: Buffer.from(contents),
    })
  const start = '2025-01-01',
    end = '2025-12-27'
  const report = {
    year: 2025,
    source: 'aws',
    version: 1,
    start,
    end,
    currency: 'USD',
    granularity: 'DAILY',
    metric: 'Unblended cost',
    warnings: [],
    costs: [
      { date: start, service: 'AWS Lambda', amount: 120 },
      { date: end, service: 'Amazon Simple Storage Service', amount: 72 },
    ],
  }
  const config = (mode: string) =>
    '<script type="application/json" id="aw-config">' +
    JSON.stringify({ mode, report }) +
    '</script>'
  const executable =
    '<script>document.title="Imported script ran"</script><img src="https://example.invalid/tracker">'
  await upload(executable)
  await expect(page.getByRole('alert')).toContainText('private HTML recap')
  await upload(config('local'))
  await expect(page.getByRole('alert')).toContainText('private HTML recap')
  await upload(executable + config('offline'))
  await expect(page.locator('.file-preview')).toContainText('Dec 27')
  await button(page, 'Play my Wrapped').click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  await expect(page.locator('.source-text')).toContainText('Dec 27')
  await page.keyboard.press('End')
  await button(page, 'Get my share card').click()
  for (const format of ['Post 4:5', 'Story 9:16']) {
    await button(page, format).click()
    const image = page.locator('.card-preview img')
    await expect(image).toHaveAccessibleName(/costs hidden/)
    const colors = await image.evaluate(async (im: HTMLImageElement) => {
      await im.decode()
      const canvas = document.createElement('canvas')
      canvas.width = im.naturalWidth
      canvas.height = im.naturalHeight
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(im, 0, 0)
      const pixels = ctx.getImageData(530, 0, 550, canvas.height === 1350 ? 130 : 205).data
      return new Set(new Uint32Array(pixels.buffer)).size
    })
    expect(colors).toEqual(1)
  }
  expect(requests).toEqual([])
  await expect(page).not.toHaveTitle('Imported script ran')
})
