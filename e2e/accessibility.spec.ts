import { AxeBuilder } from '@axe-core/playwright'
import { test, expect, type Page } from '@playwright/test'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const url = pathToFileURL(resolve('dist/web/index.html')).href

async function scan(page: Page) {
  const result = await new AxeBuilder({ page }).analyze()
  expect(result.violations.map(({ id, nodes }) => [id, nodes.map((n) => n.target)])).toEqual([])
}

test('creator credits, landing page, help, import, all slides and preview pass accessibility checks', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await page.goto(url)
  const credit = page.getByRole('link', { name: /@arvtalkscloud/ })
  await expect(credit).toHaveAttribute('href', 'https://x.com/arvtalkscloud')
  await expect(credit).toHaveAttribute('rel', /noreferrer/)
  await expect(page.locator('.credit')).toContainText('Arvind Ganesh')
  await scan(page)
  for (const name of [
    'npm start',
    'How it works',
    'Import CSV',
    'About',
    'Private by design',
    'Run locally with an AWS profile',
  ]) {
    const target = page.getByRole('button', { name, exact: true })
    // WebKit does not give pointer-clicked buttons focus. Check keyboard return focus.
    await target.focus()
    await target.press('Enter')
    await scan(page)
    await page.keyboard.press('Escape')
    await expect(target).toBeFocused()
  }
  await page.getByRole('button', { name: 'Try demo' }).click()
  await expect(page.locator('[data-scene="welcome"]')).toBeVisible()
  const count = await page.locator('.seek button').count()
  expect(count).toBeGreaterThanOrEqual(16)
  for (let i = 0; i < count; i++) {
    await scan(page)
    if (i < count - 1) await page.keyboard.press('ArrowRight')
  }
  await expect(credit).toBeVisible()
  await page.getByRole('button', { name: 'Get my share card' }).click()
  await expect(page.locator('.card-preview img')).toBeVisible()
  await scan(page)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'View details' }).click()
  await scan(page)
})

test('one-command setup and public project links are accessible on mobile', async ({ page }) => {
  const base = 'https://wrapped.test/'
  await page.route('**/*', (r) =>
    r.request().url() === base
      ? r.fulfill({ path: resolve('dist/web/index.html'), contentType: 'text/html; charset=utf-8' })
      : r.abort(),
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(base + '#local')
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Copy npx aws-wrapped', exact: true }),
  ).toBeVisible()
  await scan(page)
  await page.getByText('Using AWS CloudShell?').click()
  await scan(page)
})

test('local profile picker is keyboard accessible and respects a short phone screen', async ({
  page,
}) => {
  const { readFile } = await import('node:fs/promises')
  const { startLocalServer } = await import('../src/server/http.js')
  const app = await startLocalServer({
    html: await readFile(resolve('dist/web/index.html'), 'utf8'),
    profiles: async () => ['demo-for-local-testing-with-a-long-but-valid-profile-name', 'personal'],
    collect: async () => {
      throw Error('Unexpected collection')
    },
  })
  try {
    await page.setViewportSize({ width: 320, height: 568 })
    await page.goto(app.url)
    await page.getByRole('button', { name: 'Use AWS profile' }).click()
    await expect(page.getByRole('combobox').first()).toBeEnabled()
    await page
      .getByRole('combobox')
      .first()
      .selectOption('demo-for-local-testing-with-a-long-but-valid-profile-name')
    await scan(page)
    await page.getByRole('checkbox').check()
    await expect(page.getByRole('button', { name: 'Generate my Wrapped' })).toBeDisabled()
    await page.getByRole('button', { name: 'us-east-1' }).click()
    await expect(page.getByRole('button', { name: 'Generate my Wrapped' })).toBeEnabled()
    const profileHelp = page
      .locator('summary')
      .filter({ hasText: /^First time using an AWS profile\?$/ })
    await profileHelp.click()
    await scan(page)
    await profileHelp.click()
    await page
      .locator('summary')
      .filter({ hasText: /^Permissions and coverage$/ })
      .click()
    await scan(page)
    const widths = await page
      .getByRole('dialog')
      .evaluate((dialog) => [dialog.scrollWidth, dialog.clientWidth])
    expect(widths[0]).toBeLessThanOrEqual(widths[1] + 1)
  } finally {
    await app.close()
  }
})
