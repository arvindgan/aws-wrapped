// All staging stays inside this checkout. Only explicit public inputs are copied.
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { chmod, copyFile, lstat, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
process.chdir(root)
await mkdir('artifacts', { recursive: true })
await mkdir('release', { recursive: true })
const temp = await mkdtemp(resolve('artifacts/package-'))
const sourceFiles = [
  '.editorconfig',
  '.gitignore',
  '.vercelignore',
  'vercel.json',
  '.prettierrc',
  'README.md',
  'CONTRIBUTING.md',
  'SECURITY.md',
  'LICENSE',
  'tsconfig.json',
  'vitest.config.ts',
  'playwright.config.ts',
  'package.json',
  'package-lock.json',
  'src/assets/airtime.mp3',
  'src/assets/mark.svg',
  'src/assets/headliner.svg',
  'public/walkthrough.mp4',
  'public/walkthrough.jpg',
  'public/walkthrough.vtt',
  'docs/images/aws-wrapped.png',
  'docs/images/recap.png',
  'docs/images/social-preview.png',
  ...['aws-data', 'cli', 'csv', 'release', 'launch'].map((n) => 'docs/' + n + '.md'),
  ...['example-daily', 'example-monthly'].map((n) => 'examples/' + n + '.csv'),
  ...['build', 'launch-video', 'package', 'playwright', 'preview-browser', 'samples'].map(
    (n) => 'scripts/' + n + '.mjs',
  ),
  ...[
    'author',
    'csv-services',
    'csv',
    'demo',
    'insights',
    'share',
    'stories',
    'types',
    'validate-report',
  ].map((n) => 'src/core/' + n + '.ts'),
  ...['aws', 'cli', 'http'].map((n) => 'src/server/' + n + '.ts'),
  ...[
    'App',
    'Home',
    'Panels',
    'SharePanel',
    'Story',
    'Walkthrough',
    'Welcome',
    'index',
    'shared',
  ].map((n) => 'src/ui/' + n + '.tsx'),
  ...['base', 'panels', 'share', 'story', 'walkthrough', 'welcome'].map(
    (n) => 'src/ui/' + n + '.css',
  ),
  ...['assets.d', 'card', 'config', 'graphics'].map((n) => 'src/ui/' + n + '.ts'),
  ...['accessibility', 'player', 'launch'].map((n) => 'e2e/' + n + '.spec.ts'),
  'tests/fixtures/local-only.mjs',
  ...[
    'aws-adapter',
    'aws',
    'cli-build',
    'cli',
    'csv',
    'http',
    'insights',
    'local-sdk',
    'share',
    'stories',
  ].map((n) => 'tests/' + n + '.test.ts'),
]
const portable = 'AWS-Wrapped-portable.zip',
  source = 'AWS-Wrapped-source.zip',
  site = 'AWS-Wrapped-site.zip'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const npmTarball = pkg.name + '-' + pkg.version + '.tgz'
const html = 'AWS-Wrapped.html',
  cli = 'aws-wrapped.mjs'
const mac = 'Start AWS Wrapped.command'
const run = (program, args, cwd) => {
  const result = spawnSync(program, args, { cwd, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(result.stderr || program + ' failed')
  return result.stdout.trim()
}

const instructions = `AWS Wrapped · Made by Arvind Ganesh · https://x.com/arvtalkscloud

Try the demo or import a CSV
Open AWS-Wrapped.html in your browser. No AWS login or installation required.
The example CSV contains fictional data. To refresh a previous recap without new AWS
queries, choose Import CSV and select the saved AWS Wrapped HTML or JSON file.

Use an AWS profile
Install Node.js 22.12 or newer. From this folder, run

    node aws-wrapped.mjs

On a Mac, you can also open Start AWS Wrapped.command if permitted by your system.
Choose Use AWS profile in your browser. No AWS queries run until you choose Generate.
Cost Explorer and optional activity queries may incur AWS charges.
Press Ctrl+C in the terminal to stop the local server.

CloudShell
Upload only aws-wrapped.mjs. Run node aws-wrapped.mjs --cloudshell and review the prompt.
Use Actions → Download file to download the private HTML recap.

Keep billing files and saved HTML or JSON recaps private. To post a result, use Share in the
app and review the image. Amounts are hidden by default. No affiliation with AWS or Spotify.
`
const launcher = `#!/bin/sh
set -eu
cd "$(dirname "$0")"
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH
if ! command -v node >/dev/null 2>&1 || ! node -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 12) ? 0 : 1)'
then
  echo 'Use Node.js 22.12 or newer, or open AWS-Wrapped.html for the demo or CSV import.'
  exit 1
fi
exec node ./aws-wrapped.mjs "$@"
`
async function copy(from, to) {
  if (!(await lstat(from)).isFile()) throw Error('Expected regular file ' + from)
  await mkdir(dirname(to), { recursive: true })
  await copyFile(from, to)
}
try {
  // Use distinct parents so the archives stay separate on case-insensitive disks.
  const folder = resolve(temp, 'portable', 'AWS-Wrapped')
  for (const path of sourceFiles) await copy(path, resolve(temp, 'aws-wrapped', path))
  run('zip', ['-X', '-qr', source, 'aws-wrapped'], temp)
  const webFiles = [
    '.nojekyll',
    'index.html',
    'social-preview.png',
    'walkthrough.mp4',
    'walkthrough.jpg',
    'walkthrough.vtt',
    'aws-wrapped-local.zip',
    'cli.tgz',
    cli,
  ]
  for (const name of webFiles) await copy('dist/web/' + name, resolve(temp, 'site', name))
  run('zip', ['-X', '-q', resolve(temp, site), ...webFiles], resolve(temp, 'site'))
  await copy('dist/web/index.html', resolve(folder, html))
  await copy('dist/web/' + cli, resolve(folder, cli))
  await copy('examples/example-monthly.csv', resolve(folder, 'example-monthly.csv'))
  await copy('LICENSE', resolve(folder, 'LICENSE'))
  await writeFile(resolve(folder, 'START HERE.txt'), instructions)
  await writeFile(resolve(folder, mac), launcher, { mode: 0o755 })
  run('zip', ['-X', '-qr', resolve(temp, portable), 'AWS-Wrapped'], resolve(temp, 'portable'))
  const packArgs = ['pack', '--ignore-scripts', '--pack-destination', temp, '--json']
  const packed = JSON.parse(
    process.env.npm_execpath
      ? run(process.execPath, [process.env.npm_execpath, ...packArgs], root)
      : run('npm', packArgs, root),
  )[0]
  if (
    packed.filename !== npmTarball ||
    packed.files.some((f) => f.path !== 'dist/cli.js' && !sourceFiles.includes(f.path))
  )
    throw new Error('Unexpected file in npm bundle')
  const sums = []
  for (const filename of [html, cli, mac, portable, source, site, npmTarball]) {
    const src = resolve([html, cli, mac].includes(filename) ? folder : temp, filename)
    const dest = resolve('release', filename)
    await copy(src, dest)
    if (filename === mac || filename === cli) await chmod(dest, 0o755)
    sums.push(
      createHash('sha256')
        .update(await readFile(dest))
        .digest('hex') +
        '  ' +
        filename,
    )
    console.log('Created release/' + filename)
  }
  await writeFile('release/SHA256SUMS', sums.join('\n') + '\n')
} finally {
  await rm(temp, { recursive: true, force: true })
}
