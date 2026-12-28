export const creator = {
  name: 'Arvind Ganesh',
  handle: '@arvtalkscloud',
  url: 'https://x.com/arvtalkscloud',
  site: 'https://awswrapped.com',
  repository: 'https://github.com/arvindgan/aws-wrapped',
} as const

// A named registry package could belong to someone else. Always use our full HTTPS URL.
export const quickStart = 'npx ' + creator.site + '/cli.tgz'
