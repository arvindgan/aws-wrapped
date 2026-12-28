import { describe, expect, it } from 'vitest'
import { mkdtemp, readFile, stat, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parseCliArgs, saveReport } from '../src/server/cli.js'
import type { Report } from '../src/core/types.js'

const HTML =
  '<!doctype html><html><head></head><body><script type="application/json" id="aw-config">{}</script></body></html>'
const REPORT: Report = {
  version: 1,
  source: 'demo',
  year: 2026,
  start: '2026-01-01',
  end: '2026-12-20',
  currency: 'USD',
  metric: 'Unblended cost',
  granularity: 'MONTHLY',
  costs: [{ date: '2026-01-01', service: 'AWS Lambda', amount: 12 }],
  warnings: [],
}

describe('CLI options', () => {
  it('starts with a local interactive experience and no automatic AWS collection', () => {
    expect(parseCliArgs([], 2026)).toMatchObject({
      year: 2026,
      yearSpecified: false,
      demo: false,
      noOpen: false,
      output: undefined,
      yes: false,
    })
  })
  it('accepts local profile selection and deduplicates explicit regions', () => {
    expect(
      parseCliArgs(
        [
          '--profile',
          'work',
          '--year',
          '2025',
          '--region',
          'us-east-1',
          '--regions',
          'us-east-1,eu-west-1',
          '--no-open',
        ],
        2026,
      ),
    ).toMatchObject({
      year: 2025,
      profile: 'work',
      regions: ['us-east-1', 'eu-west-1'],
      noOpen: true,
    })
  })
  it('gives CloudShell an offline filename and requires no browser', () => {
    expect(parseCliArgs(['--cloudshell', '--yes'], 2026)).toMatchObject({
      output: 'aws-2026.wrapped.html',
      cloudshell: true,
      yes: true,
    })
  })
  it('supports demo and CSV export options', () => {
    expect(parseCliArgs(['--demo', '-o', 'demo.html'], 2026)).toMatchObject({
      demo: true,
      output: 'demo.html',
    })
    expect(parseCliArgs(['--csv', 'report.csv'], 2026)).toMatchObject({
      csv: 'report.csv',
      yearSpecified: false,
    })
  })
  it.each([
    ['--demo', '--csv', 'a.csv'],
    ['--csv', 'a.csv', '--profile', 'work'],
    ['--demo', '--regions', 'us-east-1'],
    ['--year', '9999'],
    ['--year', '2005'],
    ['--year', '20e3'],
    ['--regions', 'fake'],
    ['--profile', ''],
    ['--profile', '   '],
    ['--profile', 'x'.repeat(129)],
    ['--output', 'report.csv'],
    ['--profile', 'hello\nthere'],
    ['--port', '-1'],
    ['--port', '65536'],
    ['--yes'],
    ['--output', ''],
    ['--wat'],
    ['unrecognized'],
  ])('rejects invalid or ambiguous flags %j', (...args) => {
    expect(() => parseCliArgs(args, 2026)).toThrow()
  })
})

describe('private exports', () => {
  it('writes owner-only offline HTML and prevents overwriting existing reports', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'aws-wrapped-cli-test-'))
    try {
      const path = join(directory, 'test.html')
      await saveReport(path, REPORT, HTML)
      expect(await readFile(path, 'utf8')).toContain('"mode":"offline"')
      expect((await stat(path)).mode & 0o777).toBe(0o600)
      await expect(saveReport(path, REPORT, HTML)).rejects.toThrow('already exists')
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
  it('writes JSON that contains only the report schema', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'aws-wrapped-cli-test-'))
    try {
      const path = join(directory, 'test.json')
      await saveReport(path, { ...REPORT, token: 'secret' } as Report, HTML)
      expect(JSON.parse(await readFile(path, 'utf8'))).toEqual(REPORT)
    } finally {
      await rm(directory, { recursive: true, force: true })
    }
  })
})
