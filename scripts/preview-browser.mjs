// Preview the actual static build with a temporary browser profile. Never open
// the local profile picker or load personal data while creating public assets.
import { fileURLToPath, pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { mkdir } from 'node:fs/promises'
process.chdir(fileURLToPath(new URL('../', import.meta.url)))
process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('artifacts/browsers')
const { chromium } = await import('@playwright/test')
export const app = pathToFileURL(resolve('dist/web/index.html')).href

export async function makePreview(settings, render) {
  await Promise.all(
    ['artifacts', 'release/social', 'docs/images'].map((folder) =>
      mkdir(folder, { recursive: true }),
    ),
  )
  const browser = await chromium.launch()
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      offline: true,
      reducedMotion: 'reduce',
      ...settings,
    })
    const errors = []
    page.on('pageerror', (err) => errors.push(err.message))
    page.on('request', (req) => {
      if (/^https?:/i.test(req.url())) errors.push('External request during offline render')
    })
    await page.goto(app)
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all([...document.images].map((img) => img.decode()))
    })
    await render(page)
    if (errors.length) throw new Error(errors.join('\n'))
  } finally {
    await browser.close()
  }
}
