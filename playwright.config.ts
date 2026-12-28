import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'e2e',
  outputDir: 'artifacts/test-results',
  reporter: 'list',
  timeout: 30_000,
  expect: { timeout: 5000 },
  workers: 3,
  use: {
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    serviceWorkers: 'block',
  },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
})
