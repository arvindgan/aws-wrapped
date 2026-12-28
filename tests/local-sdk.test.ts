import { afterEach, describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { execFile } from 'node:child_process'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { promisify } from 'node:util'
import type { Report } from '../src/core/types'

const execute = promisify(execFile)
const cli = resolve('dist/cli.js')
const guard = resolve('tests/fixtures/local-only.mjs')
const directories: string[] = []
const servers: Server[] = []
const profileKey = 'WRAPPED_MOCK_PROFILE_KEY'
const ambientKey = 'WRAPPED_MOCK_AMBIENT_KEY'
const privateMarker = 'fixture-private-resource-marker'
const targets = {
  costs: 'AWSInsightsIndexService.GetCostAndUsage',
  metrics: 'GraniteServiceVersion20100801.GetMetricData',
  events: 'CloudTrail_20131101.LookupEvents',
}
interface WireRequest {
  target: string
  body: Record<string, any>
  authorization: string
  method: string | undefined
}

async function fixture(responder: (request: WireRequest) => { status?: number; body: unknown }) {
  const directory = await mkdtemp(join(tmpdir(), 'aws-wrapped-sdk-test-'))
  directories.push(directory)
  const requests: WireRequest[] = []
  const failures: Error[] = []
  const server = createServer(async (req, res) => {
    try {
      const chunks: Buffer[] = []
      for await (const chunk of req) chunks.push(Buffer.from(chunk))
      const request: WireRequest = {
        target: String(req.headers['x-amz-target'] ?? ''),
        body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        authorization: String(req.headers.authorization ?? ''),
        method: req.method,
      }
      requests.push(request)
      const result = responder(request)
      res.writeHead(result.status ?? 200, {
        'Content-Type':
          request.target === targets.metrics
            ? 'application/x-amz-json-1.0'
            : 'application/x-amz-json-1.1',
        'x-amzn-requestid': 'fixture-request-id',
      })
      res.end(JSON.stringify(result.body))
    } catch (error) {
      failures.push(error as Error)
      res.writeHead(500)
      res.end('{}')
    }
  })
  servers.push(server)
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const port = (server.address() as AddressInfo).port
  const config = join(directory, 'config')
  const credentials = join(directory, 'credentials')
  const log = join(directory, 'network-guard.log')
  await writeFile(config, '[profile mock]\nregion = us-east-1\n', { mode: 0o600 })
  await writeFile(
    credentials,
    `[mock]\naws_access_key_id = ${profileKey}\naws_secret_access_key = not-a-real-secret-only-a-fixture\n`,
    { mode: 0o600 },
  )
  // Construct an allowlisted environment. No inherited AWS/profile/token/proxy
  // variables, credential_process helpers or real home directory can be used.
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: directory,
    USERPROFILE: directory,
    AWS_CONFIG_FILE: config,
    AWS_SHARED_CREDENTIALS_FILE: credentials,
    AWS_EC2_METADATA_DISABLED: 'true',
    AWS_ACCESS_KEY_ID: ambientKey,
    AWS_SECRET_ACCESS_KEY: 'also-a-fake-secret',
    // https://docs.aws.amazon.com/sdkref/latest/guide/feature-ss-endpoints.html
    AWS_ENDPOINT_URL: `http://127.0.0.1:${port}`,
    WRAPPED_TEST_PORT: String(port),
    WRAPPED_TEST_GUARD_LOG: log,
  }
  const year = 2026 // Matches the child process clock in local-only.mjs.
  const output = join(directory, 'recap.json')
  const run = (extra: string[] = []) =>
    execute(
      process.execPath,
      [
        '--import',
        guard,
        cli,
        '--profile',
        'mock',
        '--year',
        String(year),
        '--output',
        output,
        '--yes',
        ...extra,
      ],
      { cwd: directory, env, timeout: 10_000, maxBuffer: 1024 * 1024 },
    )
  return { directory, requests, failures, env, port, log, year, output, run }
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(async (server) => {
      server.closeAllConnections()
      await new Promise<void>((resolveClose, reject) =>
        server.close((error) => (error ? reject(error) : resolveClose())),
      )
    }),
  )
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe.skipIf(!existsSync(cli))(
  'built command through the actual AWS SDK using local fixtures',
  () => {
    it('serializes and paginates all three services, then exports only aggregate data', async () => {
      const app = await fixture(({ target, body }) => {
        if (target === targets.costs) {
          const last = body.NextPageToken === 'fixture-cost-page-2'
          return {
            body: {
              ResultsByTime: [
                {
                  TimePeriod: { Start: body.TimePeriod.Start, End: '2026-01-02' },
                  Estimated: false,
                  Groups: last
                    ? [
                        {
                          Keys: ['Amazon Simple Storage Service', 'us-east-1'],
                          Metrics: { UnblendedCost: { Amount: '-1.25', Unit: 'USD' } },
                        },
                      ]
                    : [
                        {
                          Keys: ['AWS Lambda', 'us-east-1'],
                          Metrics: { UnblendedCost: { Amount: '12.34', Unit: 'USD' } },
                        },
                      ],
                },
              ],
              ...(last ? {} : { NextPageToken: 'fixture-cost-page-2' }),
              DimensionValueAttributes: [
                { Value: '000000000000', Attributes: { description: privateMarker } },
              ],
            },
          }
        }
        if (target === targets.metrics) {
          const last = body.NextToken === 'fixture-metric-page-2'
          const timestamp = body.StartTime + (last ? 86400 : 0)
          return {
            body: {
              MetricDataResults: [
                {
                  Id: 'invocations',
                  Label: privateMarker,
                  StatusCode: 'Complete',
                  Timestamps: [timestamp],
                  Values: [last ? 250 : 1000],
                },
                {
                  Id: 'errors',
                  Label: privateMarker,
                  StatusCode: 'Complete',
                  Timestamps: [timestamp],
                  Values: [last ? 0 : 3],
                },
              ],
              ...(last ? {} : { NextToken: 'fixture-metric-page-2' }),
            },
          }
        }
        if (target === targets.events) {
          const last = body.NextToken === 'fixture-event-page-2'
          const event = (id: string) => ({
            EventId: id,
            EventName: 'UpdateFunctionCode',
            EventTime: body.StartTime + 1,
            ReadOnly: 'false',
            Username: privateMarker,
            AccessKeyId: profileKey,
            CloudTrailEvent: JSON.stringify({
              userIdentity: { accountId: '000000000000' },
              resource: privateMarker,
            }),
            Resources: [{ ResourceType: 'AWS::Lambda::Function', ResourceName: privateMarker }],
          })
          return {
            body: {
              Events: last ? [event('one'), event('two')] : [event('one')],
              ...(last ? {} : { NextToken: 'fixture-event-page-2' }),
            },
          }
        }
        throw new Error('Unexpected AWS operation in fixture')
      })
      const result = await app.run(['--regions', 'us-east-1'])
      const text = await readFile(app.output, 'utf8')
      const report = JSON.parse(text) as Report
      expect(app.failures).toEqual([])
      expect(app.requests.map((r) => r.target)).toEqual([
        targets.costs,
        targets.costs,
        targets.metrics,
        targets.metrics,
        targets.events,
        targets.events,
      ])
      for (const request of app.requests) {
        expect(request.method).toBe('POST')
        expect(request.authorization).toContain(`Credential=${profileKey}/`)
        expect(request.authorization).not.toContain(ambientKey)
      }
      expect(app.requests[0].body).toMatchObject({
        Granularity: 'DAILY',
        Metrics: ['UnblendedCost'],
        GroupBy: [
          { Type: 'DIMENSION', Key: 'SERVICE' },
          { Type: 'DIMENSION', Key: 'REGION' },
        ],
      })
      expect(app.requests[2].body.MetricDataQueries).toEqual([
        expect.objectContaining({
          Id: 'invocations',
          MetricStat: {
            Metric: { Namespace: 'AWS/Lambda', MetricName: 'Invocations', Dimensions: [] },
            Period: 86400,
            Stat: 'Sum',
          },
          ReturnData: true,
        }),
        expect.objectContaining({
          Id: 'errors',
          MetricStat: {
            Metric: { Namespace: 'AWS/Lambda', MetricName: 'Errors', Dimensions: [] },
            Period: 86400,
            Stat: 'Sum',
          },
          ReturnData: true,
        }),
      ])
      expect(app.requests[4].body).toMatchObject({
        LookupAttributes: [{ AttributeKey: 'ReadOnly', AttributeValue: 'false' }],
        MaxResults: 50,
      })
      expect(report).toMatchObject({
        source: 'aws',
        year: app.year,
        currency: 'USD',
        metric: 'Unblended cost',
      })
      expect(report.costs.map((row) => row.amount).sort((a, b) => a - b)).toEqual([-1.25, 12.34])
      expect(report.activity).toMatchObject({
        lambdaInvocations: 1250,
        lambdaErrors: 3,
        regions: ['us-east-1'],
        trail: { writes: 2, topAction: 'UpdateFunctionCode', truncated: false },
      })
      for (const secret of [
        privateMarker,
        profileKey,
        ambientKey,
        '000000000000',
        'not-a-real-secret',
        'fixture-cost-page',
        'fixture-request-id',
      ]) {
        expect(text + result.stdout + result.stderr).not.toContain(secret)
      }
      expect(existsSync(app.log)).toBe(false)
    })

    it('uses the ambient session for CloudShell and checks the destination before any repeat call', async () => {
      const app = await fixture(() => ({
        body: {
          ResultsByTime: [
            {
              TimePeriod: { Start: '2026-01-01', End: '2026-01-02' },
              Groups: [
                {
                  Keys: ['AWS Lambda', 'us-east-1'],
                  Metrics: { UnblendedCost: { Amount: '8.12', Unit: 'USD' } },
                },
              ],
            },
          ],
        },
      }))
      const run = () =>
        execute(process.execPath, ['--import', guard, cli, '--cloudshell', '--yes'], {
          cwd: app.directory,
          env: app.env,
          timeout: 10000,
        })
      const result = await run()
      expect(result.stdout).toContain('Download file')
      expect(app.requests).toHaveLength(1)
      expect(app.requests[0].authorization).toContain(ambientKey)
      const html = await readFile(join(app.directory, 'aws-2026.wrapped.html'), 'utf8')
      const config = JSON.parse(html.match(/id="aw-config">(.*?)<\/script>/)![1])
      expect(config).toMatchObject({
        mode: 'offline',
        report: { source: 'aws', costs: [{ amount: 8.12 }] },
      })
      expect(html).not.toContain(ambientKey)
      await expect(run()).rejects.toMatchObject({
        code: 1,
        stderr: expect.stringContaining('already exists'),
      })
      expect(app.requests).toHaveLength(1)
      expect(existsSync(app.log)).toBe(false)
    })

    it('deserializes AWS permission errors without exposing response details', async () => {
      const app = await fixture(() => ({
        status: 400,
        body: {
          __type: 'AccessDeniedException',
          Message: `Denied to ${privateMarker} in account 000000000000`,
        },
      }))
      const result = await app
        .run()
        .catch((error) => error as { code: number; stdout: string; stderr: string })
      expect(result).toMatchObject({ code: 1 })
      expect(result.stderr).toContain('Access to Cost Explorer is unavailable')
      expect(result.stderr).not.toContain(privateMarker)
      expect(result.stderr).not.toContain('000000000000')
      expect(app.requests).toHaveLength(1)
      expect(existsSync(app.output)).toBe(false)
      expect(existsSync(app.log)).toBe(false)
    })

    it('fails closed if the endpoint override is absent', async () => {
      const app = await fixture(() => ({ body: {} }))
      delete app.env.AWS_ENDPOINT_URL
      const result = await app.run().catch((error) => error as { code: number; stderr: string })
      expect(result).toMatchObject({ code: 1 })
      expect(app.requests).toHaveLength(0)
      expect(await readFile(app.log, 'utf8')).toContain('blocked')
      expect(existsSync(app.output)).toBe(false)
    })

    it('blocks direct HTTP, HTTPS, DNS and fetch attempts before the CLI runs', async () => {
      const app = await fixture(() => ({ body: {} }))
      const probe = `
      import http from 'node:http'; import https from 'node:https'; import dns from 'node:dns';
      const tests = [
        () => http.get('http://203.0.113.10/'),
        () => http.get('http://127.0.0.1:1/'),
        () => https.get('https://example.invalid/'),
        () => dns.lookup('example.invalid', () => {}),
        () => fetch('http://example.invalid/'),
      ];
      for (const test of tests) {
        let blocked = false;
        try { test() } catch (error) { blocked = error.message.includes('Offline SDK test blocked') }
        if (!blocked) throw new Error('Network guard did not stop a probe');
      }
      process.stdout.write('All probes blocked');
    `
      const result = await execute(
        process.execPath,
        ['--import', guard, '--input-type=module', '--eval', probe],
        {
          cwd: app.directory,
          env: app.env,
          timeout: 5000,
        },
      )
      expect(result.stdout).toBe('All probes blocked')
      expect((await readFile(app.log, 'utf8')).trim().split('\n')).toHaveLength(5)
      expect(app.requests).toHaveLength(0)
    })
  },
)
