// Keep the optional Playwright downloads inside this checkout.
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const cli = fileURLToPath(new URL('../node_modules/@playwright/test/cli.js', import.meta.url))
const cache = fileURLToPath(new URL('../artifacts/browsers', import.meta.url))
const child = spawnSync(process.execPath, [cli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || cache },
})
if (child.error) throw child.error
process.exitCode = child.status ?? 1
