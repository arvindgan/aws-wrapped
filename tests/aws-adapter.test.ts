import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  costConfig: vi.fn(),
  cloudWatchConfig: vi.fn(),
  cloudTrailConfig: vi.fn(),
  fromIni: vi.fn(() => 'named-profile-provider'),
  fromNodeProviderChain: vi.fn(() => 'default-provider'),
  loadSharedConfigFiles: vi.fn(),
  send: vi.fn(),
  destroy: vi.fn(),
}))
vi.mock('@aws-sdk/client-cost-explorer', () => ({
  CostExplorerClient: class {
    constructor(config: unknown) {
      mocks.costConfig(config)
    }
    send(...args: unknown[]) {
      return mocks.send(...args)
    }
    destroy() {
      mocks.destroy()
    }
  },
  GetCostAndUsageCommand: class {
    constructor(public input: unknown) {}
  },
}))
vi.mock('@aws-sdk/client-cloudwatch', () => ({
  CloudWatchClient: class {
    constructor(config: unknown) {
      mocks.cloudWatchConfig(config)
    }
  },
  GetMetricDataCommand: class {
    constructor(public input: unknown) {}
  },
}))
vi.mock('@aws-sdk/client-cloudtrail', () => ({
  CloudTrailClient: class {
    constructor(config: unknown) {
      mocks.cloudTrailConfig(config)
    }
  },
  LookupEventsCommand: class {
    constructor(public input: unknown) {}
  },
}))
vi.mock('@aws-sdk/credential-providers', () => ({
  fromIni: mocks.fromIni,
  fromNodeProviderChain: mocks.fromNodeProviderChain,
}))
vi.mock('@smithy/shared-ini-file-loader', () => ({
  loadSharedConfigFiles: mocks.loadSharedConfigFiles,
}))

import { createAwsCollector } from '../src/server/aws.js'
const create = () => createAwsCollector({ now: () => new Date('2026-12-27T19:00:00Z') })

beforeEach(() => {
  vi.clearAllMocks()
  mocks.send.mockResolvedValue({ $metadata: {}, ResultsByTime: [] })
})

describe('AWS SDK adapter', () => {
  it('does not create clients or resolve providers when constructed', () => {
    create()
    expect(mocks.costConfig).not.toHaveBeenCalled()
    expect(mocks.fromIni).not.toHaveBeenCalled()
    expect(mocks.fromNodeProviderChain).not.toHaveBeenCalled()
    expect(mocks.loadSharedConfigFiles).not.toHaveBeenCalled()
  })
  it('uses the explicitly selected profile and disables data-request retries', async () => {
    await create().collectReport({ year: 2026, profile: 'personal' })
    expect(mocks.fromIni).toHaveBeenCalledWith({ profile: 'personal' })
    expect(mocks.fromNodeProviderChain).not.toHaveBeenCalled()
    expect(mocks.costConfig).toHaveBeenCalledWith({
      region: 'us-east-1',
      credentials: 'named-profile-provider',
      maxAttempts: 1,
    })
    expect(mocks.cloudWatchConfig).not.toHaveBeenCalled()
    expect(mocks.cloudTrailConfig).not.toHaveBeenCalled()
    expect(mocks.destroy).toHaveBeenCalledOnce()
    expect(mocks.send.mock.calls[0][1].abortSignal).toBeInstanceOf(AbortSignal)
  })
  it('uses default environment or CloudShell credentials only when no profile is selected', async () => {
    await create().collectReport({ year: 2026 })
    expect(mocks.fromIni).not.toHaveBeenCalled()
    expect(mocks.fromNodeProviderChain).toHaveBeenCalledOnce()
    expect(mocks.costConfig.mock.calls[0][0].credentials).toBe('default-provider')
  })
  it('returns only names from mocked local config without resolving credentials', async () => {
    mocks.loadSharedConfigFiles.mockResolvedValue({
      configFile: {
        personal: { sso_session: 'private-session' },
        'sso-session private-session': { sso_start_url: 'https://secret.example' },
        'services custom': {},
        broken: {},
      },
      credentialsFile: {
        personal: { aws_access_key_id: 'secret-key' },
        work: { aws_secret_access_key: 'secret-value' },
        'bad\nname': {},
      },
    })
    expect(await create().listProfiles()).toEqual(['broken', 'personal', 'work'])
    expect(mocks.fromIni).not.toHaveBeenCalled()
    expect(mocks.fromNodeProviderChain).not.toHaveBeenCalled()
    expect(mocks.costConfig).not.toHaveBeenCalled()
    expect(mocks.loadSharedConfigFiles).toHaveBeenCalledWith({ ignoreCache: true })
  })
  it('cancels a stalled credential lookup before it reaches the SDK HTTP handler', async () => {
    const controller = new AbortController()
    mocks.send.mockImplementationOnce(() => new Promise(() => {}))
    const collection = create().collectReport({
      year: 2026,
      profile: 'test',
      signal: controller.signal,
    })
    expect(mocks.send).toHaveBeenCalledOnce()
    controller.abort()
    await expect(collection).rejects.toMatchObject({ code: 'ABORTED' })
    expect(mocks.destroy).toHaveBeenCalledOnce()
  }, 1000)
  it('bounds a stalled provider without retrying each selected region', async () => {
    const timeout = new AbortController()
    const timer = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeout.signal)
    try {
      mocks.send.mockImplementationOnce(() => new Promise(() => {}))
      const result = create().collectReport({ year: 2026, regions: ['us-east-2'] })
      timeout.abort()
      await expect(result).rejects.toMatchObject({ code: 'TIMEOUT' })
      expect(mocks.send).toHaveBeenCalledOnce()
    } finally {
      timer.mockRestore()
    }
  }, 1000)
  it('offers a way forward for profiles that require interactive MFA without echoing the profile', async () => {
    mocks.send.mockRejectedValueOnce(
      Object.assign(
        new Error(
          'Profile hidden-profile requires multi-factor authentication, but no MFA code callback was provided.',
        ),
        { name: 'CredentialsProviderError' },
      ),
    )
    const result = create().collectReport({ year: 2026, regions: ['us-east-2'] })
    await expect(result).rejects.toMatchObject({
      code: 'MFA_REQUIRED',
      message: expect.stringContaining('CloudShell'),
    })
    await expect(result).rejects.not.toThrow('hidden-profile')
    expect(mocks.send).toHaveBeenCalledOnce()
  })
  it('sanitizes errors opening local profile files', async () => {
    mocks.loadSharedConfigFiles.mockRejectedValue(
      new Error('/Users/private/.aws/credentials contains private-name'),
    )
    await expect(create().listProfiles()).rejects.toMatchObject({ code: 'AWS_UNAVAILABLE' })
    await expect(create().listProfiles()).rejects.not.toThrow('private-name')
  })
})
