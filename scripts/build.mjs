import { build } from 'esbuild'
import { zipSync } from 'fflate'
import { chmod, copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const dir = 'dist/web'
await mkdir(dir, { recursive: true })
await mkdir('dist/licenses', { recursive: true })

const web = await build({
  bundle: true,
  entryPoints: ['src/ui/index.tsx'],
  outdir: dir,
  charset: 'utf8',
  write: false,
  platform: 'browser',
  target: ['safari16.4', 'chrome110', 'firefox115'],
  format: 'iife',
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl', '.svg': 'text', '.mp3': 'dataurl', '.csv': 'text' },
  minify: true,
  legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"' },
})
const script = web.outputFiles.find((f) => f.path.endsWith('.js')).text
const style = web.outputFiles.find((f) => f.path.endsWith('.css')).text
if (/<\/script/i.test(script) || /<\/style/i.test(style))
  throw new Error('Unsafe closing tag in browser bundle')
const hash = createHash('sha256').update(script).digest('base64')
const libraries = [
  'react',
  'react-dom',
  'scheduler',
  'papaparse',
  'lucide-react',
  '@fontsource-variable/archivo',
  '@fontsource-variable/dm-sans',
  '@fontsource/space-mono',
]
const licenses = await Promise.all(
  libraries.map(async (name) => {
    const license = await readFile('node_modules/' + name + '/LICENSE', 'utf8')
    await writeFile('dist/licenses/' + name.replace('/', '_') + '.txt', license)
    return name + '\n\n' + license
  }),
)
licenses.unshift('AWS Wrapped\n\n' + (await readFile('LICENSE', 'utf8')))
const policy =
  "default-src 'none'; script-src 'sha256-" +
  hash +
  "'; connect-src 'self'; img-src data: blob:; media-src data: blob:; style-src 'unsafe-inline'; font-src data:; base-uri 'none'; object-src 'none'; form-action 'none'"
const icon = await readFile('src/assets/mark.svg', 'utf8')
const title = 'AWS Wrapped · Your year in the cloud'
const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<meta name="theme-color" content="#100f16">
<meta name="referrer" content="no-referrer">
<title>${title}</title>
<meta name="description" content="Unwrap your AWS year. Get your top services, surprising bills and cloud personality in a private, shareable story.">
<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(icon)}">
<style id="aw-style">${style}</style>
</head>
<body>
<div id="root"></div>
<noscript>To play AWS Wrapped and read your file on this device, enable JavaScript in your browser.</noscript>
<script type="application/json" id="aw-config">{}</script>
<script type="text/plain" id="aw-licenses">${licenses.join('\n\n').replace(/<\/script/gi, '&lt;/script')}</script>
<script>${script}</script>
</body>
</html>`
// Link previews are separate from the embedded browser and private recap.
let site = ''
const production = process.env.VERCEL_PROJECT_PRODUCTION_URL
const publicUrl = process.env.AWS_WRAPPED_SITE_URL || (production && 'https://' + production)
if (publicUrl) {
  const base = new URL(publicUrl)
  if (
    base.protocol !== 'https:' ||
    base.username ||
    base.password ||
    base.search ||
    base.hash ||
    !/^\/[A-Za-z0-9_./-]*$/.test(base.pathname)
  )
    throw new Error(
      'Set AWS_WRAPPED_SITE_URL to a public HTTPS directory without credentials or query parameters.',
    )
  site = base.href.replace(/\/?$/, '/')
}
const preview = site + 'social-preview.png'
const metadata = `
<meta property="og:type" content="website">
<meta property="og:title" content="AWS Wrapped · What’s your cloud personality?">
<meta property="og:description" content="Guess your top AWS service, see where your bill spiked and get a card to share. Try the demo or use your own data locally.">
<meta property="og:image" content="${preview}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="AWS Wrapped asks what your cloud personality is. A smiling cloud wears orange headphones.">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:creator" content="@arvtalkscloud">
<meta name="twitter:image" content="${preview}">
${site ? '<meta property="og:url" content="' + site + '">\n<link rel="canonical" href="' + site + '">' : ''}
`
await writeFile(
  dir + '/index.html',
  html
    .replace('</title>', () => '</title>' + metadata)
    .replace('media-src data: blob:', "media-src 'self' data: blob:")
    .replace('img-src data: blob:', "img-src 'self' data: blob:"),
)
for (const asset of ['walkthrough.mp4', 'walkthrough.jpg', 'walkthrough.vtt']) {
  await copyFile('public/' + asset, dir + '/' + asset)
}
await copyFile('docs/images/social-preview.png', dir + '/social-preview.png')
await writeFile(dir + '/.nojekyll', '')
console.log('Standalone app · ' + (Buffer.byteLength(html) / 1024).toFixed(0) + ' KiB')
// Bundle the SDK as well as the UI. This keeps the same CLI usable via an npm
// tarball, a single downloaded module, or CloudShell with no installation step.
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const cli = await build({
  entryPoints: ['src/server/cli.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  write: false,
  metafile: true,
  outfile: 'dist/cli.js',
  banner: {
    js: '#!/usr/bin/env node\nimport { createRequire as wrappedCreateRequire } from "node:module";const require=wrappedCreateRequire(import.meta.url);',
  },
  define: {
    __WRAPPED_HTML__: JSON.stringify(html),
    __WRAPPED_VERSION__: JSON.stringify(pkg.version),
  },
  charset: 'utf8',
  minifyWhitespace: true,
  legalComments: 'inline',
})
const directories = [
  ...new Set(
    Object.keys(cli.metafile.inputs)
      .filter((key) => key.startsWith('node_modules/'))
      .map((key) => key.match(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/)[1]),
  ),
].sort()
const licenseGroups = new Map()
for (const directory of directories) {
  const files = await readdir(directory)
  const metadata = JSON.parse(await readFile(directory + '/package.json', 'utf8'))
  const licenseFile = files.find((name) => /^licen[cs]e(?:\.(?:md|txt))?$/i.test(name))
  // Some AWS SDK subpackages declare the SDK license and omit the text file.
  const sdkLicense = metadata.name.startsWith('@aws-sdk/') && metadata.license === 'Apache-2.0'
  if (!licenseFile && !sdkLicense) throw new Error('Missing license for ' + directory)
  let license = await readFile(
    licenseFile
      ? directory + '/' + licenseFile
      : 'node_modules/@aws-sdk/client-cost-explorer/LICENSE',
    'utf8',
  )
  const notice = files.find((name) => /^notice(?:\.(?:md|txt))?$/i.test(name))
  if (notice) license += '\n' + (await readFile(directory + '/' + notice, 'utf8'))
  const names = licenseGroups.get(license) ?? []
  names.push(metadata.name + '@' + metadata.version)
  licenseGroups.set(license, names)
}
const notices = [
  await readFile('LICENSE', 'utf8'),
  ...[...licenseGroups].map(([license, names]) => names.join(', ') + '\n' + license),
].join('\n\n')
const standalone = cli.outputFiles[0].text + '\n/*\n' + notices.replaceAll('*/', '* /') + '\n*/\n'
for (const path of ['dist/cli.js', dir + '/aws-wrapped.mjs']) {
  await writeFile(path, standalone)
  await chmod(path, 0o755)
}
// npx can run a tarball URL directly. Package only the audited launcher, a
// minimal manifest and the license, without install hooks or dependencies.
const workspace = await mkdtemp(join(tmpdir(), 'aws-wrapped-npx-'))
try {
  const { name, version, description, engines, license, repository, homepage } = pkg
  const launcher = {
    name,
    version,
    description,
    engines,
    license,
    repository,
    homepage,
    private: true,
    bin: { 'aws-wrapped': 'aws-wrapped.mjs' },
    files: ['aws-wrapped.mjs', 'LICENSE'],
  }
  await writeFile(join(workspace, 'package.json'), JSON.stringify(launcher, null, 2) + '\n')
  await copyFile('LICENSE', join(workspace, 'LICENSE'))
  await copyFile('dist/cli.js', join(workspace, 'aws-wrapped.mjs'))
  const args = ['pack', '--offline', '--ignore-scripts', '--json']
  const [packed] = JSON.parse(
    execFileSync(
      process.env.npm_execpath ? process.execPath : 'npm',
      process.env.npm_execpath ? [process.env.npm_execpath, ...args] : args,
      { cwd: workspace, encoding: 'utf8' },
    ),
  )
  if (
    packed.filename !== name + '-' + version + '.tgz' ||
    packed.files
      .map((f) => f.path)
      .sort()
      .join(',') !== 'LICENSE,aws-wrapped.mjs,package.json'
  )
    throw new Error('Unexpected contents in the web launcher.')
  await copyFile(join(workspace, packed.filename), dir + '/cli.tgz')
} finally {
  await rm(workspace, { recursive: true, force: true })
}
// The public download runs from a fresh folder. No repository or dependency install required.
const manifest = {
  name: 'aws-wrapped-local',
  private: true,
  version: pkg.version,
  engines: pkg.engines,
  scripts: { start: 'node aws-wrapped.mjs' },
}
const quickStart = `AWS Wrapped · Made by Arvind Ganesh · https://x.com/arvtalkscloud

Extract the entire ZIP. Use Node.js 22.12 or newer with npm.
Open a terminal in the folder containing package.json and run

    npm start

The app opens in your browser. Choose Use AWS profile to review the optional
read-only queries and possible AWS fees before running them. Use Ctrl+C to quit.
You can also run node aws-wrapped.mjs directly. No npm install is needed.

Keep your billing files and saved recaps private. Review the share PNG before posting.
`
await writeFile(
  dir + '/aws-wrapped-local.zip',
  zipSync(
    {
      'aws-wrapped/package.json': Buffer.from(JSON.stringify(manifest, null, 2) + '\n'),
      'aws-wrapped/aws-wrapped.mjs': Buffer.from(standalone),
      'aws-wrapped/START HERE.txt': Buffer.from(quickStart),
      'aws-wrapped/LICENSE': await readFile('LICENSE'),
    },
    { level: 6, mtime: new Date(2026, 0, 1) },
  ),
)
console.log(
  'Portable command · ' +
    (Buffer.byteLength(standalone) / 1024).toFixed(0) +
    ' KiB · ' +
    directories.length +
    ' libraries bundled',
)
