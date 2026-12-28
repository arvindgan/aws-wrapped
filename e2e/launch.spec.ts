import { test, expect, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const base = 'https://aws-wrapped.test/'
const publicSite = 'https://awswrapped.com'
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

// Serve only the production build. Real accounts, clipboards and social APIs stay untouched.
async function hosted(page: Page, failMovie = false) {
  const requests: string[] = []
  const types: Record<string, string> = {
    'index.html': 'text/html; charset=utf-8',
    'walkthrough.mp4': 'video/mp4',
    'walkthrough.vtt': 'text/vtt',
    'walkthrough.jpg': 'image/jpeg',
  }
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.protocol === 'blob:' || url.protocol === 'data:') return route.continue()
    const asset = url.pathname.slice(1) || 'index.html'
    requests.push(url.href)
    if (url.origin + '/' !== base || !Object.hasOwn(types, asset)) return route.abort()
    if (failMovie && asset === 'walkthrough.mp4') return route.fulfill({ status: 404 })
    const path = resolve('dist/web', asset)
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '')
    if (range && asset === 'walkthrough.mp4') {
      const file = await readFile(path)
      const start = Number(range[1])
      const end = range[2] ? Math.min(Number(range[2]) + 1, file.length) : file.length
      return route.fulfill({
        status: 206,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Range': `bytes ${start}-${end - 1}/${file.length}`,
        },
        contentType: types[asset],
        body: file.subarray(start, end),
      })
    }
    return route.fulfill({ path, contentType: types[asset] })
  })
  return requests
}

interface Recorded {
  text?: string
  png?: { type: string; size: number }
  native?: { text?: string; type?: string; size?: number; title?: string }
}
async function device(page: Page, mode: 'desktop' | 'blocked' | 'mobile' | 'file') {
  await page.addInitScript((mode) => {
    const data: Recorded = {}
    Object.assign(window, { recorded: data })
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async (text: string) => {
          if (mode === 'blocked') throw new DOMException('Blocked', 'NotAllowedError')
          data.text = text
        },
        write: async ([item]: ClipboardItem[]) => {
          const blob = await item.getType('image/png')
          data.png = { type: blob.type, size: blob.size }
        },
      },
    })
    Object.defineProperty(navigator, 'canShare', {
      value: (d: ShareData) =>
        !!d.files?.length && (mode === 'mobile' || (mode === 'file' && !d.text && !d.title)),
    })
    Object.defineProperty(navigator, 'share', {
      value: async (d: ShareData) => {
        const image = d.files?.[0]
        data.native = { title: d.title, text: d.text, type: image?.type, size: image?.size }
      },
    })
  }, mode)
  return () => page.evaluate(() => (window as Window & { recorded?: Recorded }).recorded!)
}
async function share(page: Page) {
  await page.goto(base + '#demo')
  await expect(page.locator('[data-scene=welcome]')).toBeVisible()
  await page.keyboard.press('End')
  await button(page, 'Get my share card').click()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveAccessibleName(/costs hidden/)
}
test('the home command copies exactly and no walkthrough media loads before opening it', async ({
  page,
}) => {
  const requests = await hosted(page)
  const last = await device(page, 'desktop')
  await page.goto(base)
  await expect(page.locator('.launch-terminal code')).toHaveText('npx aws-wrapped')
  await button(page, 'Copy npx aws-wrapped').click()
  await expect(page.getByText('Paste in Terminal', { exact: true })).toBeVisible()
  expect((await last()).text).toBe('npx aws-wrapped')
  await expect(button(page, 'Try demo')).toBeVisible()
  await expect(button(page, 'Import CSV')).toBeVisible()
  await button(page, 'AWS profile guide').click()
  await expect(page.getByRole('dialog')).toContainText('Generate my Wrapped')
  expect(requests).toEqual([base])
})

test('copy restrictions still leave the selected command, caption and public link usable', async ({
  page,
}) => {
  await hosted(page)
  await device(page, 'blocked')
  await page.goto(base)
  await button(page, 'Copy npx aws-wrapped').click()
  await expect(page.getByText('Copy selected text')).toBeVisible()
  expect(await page.evaluate(() => getSelection()?.toString())).toBe('npx aws-wrapped')
  await button(page, 'Try demo').click()
  await page.keyboard.press('End')
  await button(page, 'Get my share card').click()
  await button(page, 'Copy caption').click()
  const caption = page.getByRole('textbox', { name: 'Caption' })
  await expect(caption).toBeFocused()
  await expect(caption).toHaveValue(/The Log Collector/)
  expect(await caption.inputValue()).not.toContain('$')
  await button(page, 'Copy link').click()
  const link = page.getByRole('textbox', { name: 'Public link' })
  await expect(link).toBeFocused()
  await expect(link).toHaveValue(publicSite)
})

test('zoom and clipboard actions preserve a public-only URL even with costs opted in', async ({
  page,
}) => {
  const requests = await hosted(page)
  const last = await device(page, 'desktop')
  await share(page)
  await button(page, 'Enlarge preview').click()
  await expect(page.getByLabel('Include net cost')).toBeHidden()
  await button(page, 'Shrink preview').press('Enter')
  await expect(page.getByLabel('Include net cost')).not.toBeChecked()
  const imageCopy = button(page, 'Copy image')
  if (await page.evaluate(() => typeof ClipboardItem !== 'undefined')) {
    await imageCopy.click()
    await expect(page.locator('.share-status')).toContainText('Image copied')
    expect((await last()).png?.size).toBeGreaterThan(1000)
    expect((await last()).png?.type).toEqual('image/png')
  }
  await button(page, 'Copy caption').click()
  await expect(page.locator('.share-status')).toContainText('Caption copied')
  const text = (await last()).text
  expect(text).toContain('The Log Collector')
  expect(text).toContain(publicSite)
  expect(text).not.toContain('$')
  await page.getByLabel('Include net cost').check()
  await expect(page.getByRole('dialog').getByRole('img')).toHaveAccessibleName(/net cost shown/)
  await button(page, 'Copy caption').click()
  expect((await last()).text).toContain('$')
  await button(page, 'Copy link').click()
  expect((await last()).text).toBe(publicSite)
  await expect(
    page.getByRole('dialog').getByRole('link', { name: /awswrapped\.com/ }),
  ).toHaveAttribute('href', publicSite)
  for (const [index, host] of ['x.com', 'www.linkedin.com'].entries()) {
    const link = page.locator('.share-platforms a').nth(index)
    const url = new URL((await link.getAttribute('href'))!)
    expect(url.hostname).toBe(host)
    expect(url.searchParams.get('url')).toBe(publicSite)
    expect(url.href).not.toMatch(/Collector|CloudWatch|\$|%24|aws-wrapped\.test/)
    await expect(link).toHaveAttribute('rel', /noreferrer/)
  }
  expect(requests).toEqual([base])
})

for (const mode of ['mobile', 'file'] as const) {
  test(`native share (${mode}) opens on request and uses the supported PNG payload`, async ({
    page,
  }) => {
    await hosted(page)
    const last = await device(page, mode)
    await page.setViewportSize({ width: 390, height: 844 })
    await share(page)
    const send = button(page, 'Share image')
    await expect(send).toBeVisible()
    expect((await last()).native).toBeUndefined()
    await send.click()
    await expect(page.locator('.share-status')).toContainText('share sheet', { ignoreCase: true })
    const payload = (await last()).native!
    expect(payload.type).toBe('image/png')
    expect(payload.size).toBeGreaterThan(1000)
    if (mode === 'mobile') {
      expect(payload.text).toContain(publicSite)
      expect(payload.text).toContain('The Log Collector')
      expect(payload.text).not.toContain('$')
    } else {
      expect(payload.text).toBeUndefined()
      expect(payload.title).toBeUndefined()
    }
    await expect(button(page, 'Copy caption')).toBeVisible()
    await expect(button(page, 'Download PNG')).toBeVisible()
  })
}

test('direct links open a captioned, chaptered walkthrough without autoplay', async ({ page }) => {
  const requests = await hosted(page)
  const last = await device(page, 'desktop')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '#walkthrough')
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName('Make your AWS Wrapped')
  await expect(page).toHaveURL(base)
  const download = dialog.getByRole('link', { name: 'Download MP4' })
  await expect(download).toHaveAttribute('href', './walkthrough.mp4')
  await expect(download).toHaveAttribute('download', 'AWS-Wrapped-walkthrough.mp4')
  const video = dialog.locator('video')
  // The open-source Chromium build may lack the H.264 decoder.
  if (
    await page.evaluate(
      () => !!document.createElement('video').canPlayType('video/mp4; codecs="avc1.4d4028"'),
    )
  ) {
    await expect(video).toBeVisible()
    await expect(video).toHaveJSProperty('paused', true)
    await expect(video).toHaveAttribute('poster', './walkthrough.jpg')
    await expect(dialog.locator('track[default][kind=captions][srclang=en]')).toHaveAttribute(
      'src',
      './walkthrough.vtt',
    )
    const chapters = dialog.getByRole('navigation').getByRole('button')
    await expect(chapters).toHaveCount(5)
    await expect(chapters.first()).toHaveAttribute('aria-current', 'step')
    await expect
      .poll(() => video.evaluate((v: HTMLVideoElement) => Math.round(v.duration)))
      .toBe(40)
    await video.evaluate((v: HTMLVideoElement) => {
      v.muted = true
    })
    await chapters.nth(2).click()
    await expect(chapters.nth(2)).toHaveAttribute('aria-current', 'step')
    await video.evaluate((v: HTMLVideoElement) => v.pause())
  } else {
    await expect(dialog.getByRole('alert')).toContainText('Download the MP4')
  }
  await button(page, 'Copy video link').click()
  expect((await last()).text).toBe(publicSite + '/#walkthrough')
  expect(await dialog.evaluate((d) => d.scrollWidth - d.clientWidth)).toBeLessThanOrEqual(1)
  const accessibility = await new AxeBuilder({ page }).analyze()
  expect(accessibility.violations.map((v) => v.id)).toEqual([])
  await dialog.getByRole('button', { name: 'AWS profile guide' }).click()
  await expect(page.getByRole('dialog')).toContainText('Generate my Wrapped')
  expect(requests.every((r) => r.startsWith(base))).toBe(true)
})
test('unplayable walkthrough offers the written guide, manual link and download', async ({
  page,
}) => {
  await hosted(page, true)
  await device(page, 'blocked')
  await page.goto(base)
  await button(page, 'Watch walkthrough').click()
  await expect(page.getByRole('alert')).toContainText('Download the MP4')
  await button(page, 'Copy video link').click()
  await expect(page.getByLabel('Walkthrough link')).toHaveValue(publicSite + '/#walkthrough')
  await expect(page.getByRole('link', { name: 'Download MP4' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'AWS profile guide' }).click()
  await expect(page.getByRole('dialog')).toContainText('Generate my Wrapped')
})
