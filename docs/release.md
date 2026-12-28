# Build and release

The build creates local files. Deployment and npm publication require separate commands.

## Build

Use Node.js 22.12 or newer, npm, and a current desktop browser. On macOS or Linux, install the `zip` command for release archives and FFmpeg with libx264 and AAC for the optional video.

```sh
npm ci --ignore-scripts
npm run browsers
npm run check
npm run samples
npm run bundle
```

The browser tests work without AWS credentials. The static build and portable command include pinned libraries and their license notices. The package command uses a list of intended source and demo files. Keep personal exports outside the checkout and inspect the extracted contents before distributing a release.

| Output | Purpose |
| --- | --- |
| `release/AWS-Wrapped.html` | Open directly for the demo, CSV or a saved HTML or JSON recap |
| `release/aws-wrapped.mjs` | Self-contained Node.js launcher for a profile, CSV, demo or CloudShell |
| `release/AWS-Wrapped-portable.zip` | Both files, instructions and a synthetic example |
| `release/AWS-Wrapped-source.zip` | Source, lockfile, examples, documentation and tests |
| `release/AWS-Wrapped-site.zip` | Static site archive, including the self-hosted video, poster and captions |
| `public/walkthrough.mp4` | 40-second setup and sharing demo with a fictional AWS profile. The website loads it on demand. |
| `release/aws-wrapped-0.2.0.tgz` | npm package for the current version |
| `release/SHA256SUMS` | Digests for the distribution files, excluding social assets |
| `release/social/` | Demo PNGs generated through the share UI |
| `release/AWS-Wrapped-preview.mp4` | Optional video made with `npm run video` |

To rebuild the social kit, `npm run samples` captures real screenshots and downloads all 14 shareable demo cards in two sizes. `npm run video` refreshes the samples and renders a 32-second 1080 × 1920 H.264 video. The recording uses a synthetic account with a fixed 2026 date. See [launch drafts](launch.md).

## Vercel production

The production project is `aws-wrapped`. [awswrapped.com](https://awswrapped.com/) serves the site. The www domain redirects to the apex with HTTP 308. The [source is on GitHub](https://github.com/arvindgan/aws-wrapped). Production releases use the Vercel CLI.

`vercel.json` runs a locked install and builds the app, then serves only `dist/web`. The deployment upload uses the limited file list in `.vercelignore`. The site has no runtime AWS access and needs no AWS environment variables. Production HTML blocks fetches through the response policy. Downloads use regular links. The local launcher listens on loopback and has its own policy.

To release from a linked checkout, run `npm run check`, inspect the input list with `vercel deploy --dry --prod`, and run `vercel deploy --prod` when ready. From an unlinked checkout, first use `vercel link` and choose the existing project. Check the live demo and a sample CSV. Extract [the public ZIP](https://awswrapped.com/aws-wrapped-local.zip) into a clean folder and run `npm start -- --version` to check that it works without a dependency install.

## Other static hosting

The static site is the contents of `dist/web/`. Keep `.nojekyll`, `index.html`, `social-preview.png`, `walkthrough.mp4`, `walkthrough.vtt`, `walkthrough.jpg`, `cli.tgz`, `aws-wrapped-local.zip` and `aws-wrapped.mjs` together. The ZIP and single-file downloads are relative. The main command, `npx aws-wrapped`, uses the public npm registry by default. Demo and CSV usage require no server process. The hosted page cannot read local AWS profiles.

Vercel supplies `VERCEL_PROJECT_PRODUCTION_URL` for the absolute social preview and canonical URL. For other hosts, supply your final public HTTPS site directory at build time. The default local build uses a relative preview path.

```sh
AWS_WRAPPED_SITE_URL="https://awswrapped.com/" npm run bundle
```

Never deploy the project root, private saved recaps, `release/`, test results or a running localhost server. Test the public copy using the demo and the example CSV. Check the portable download before linking the site in a post.

## npm and CloudShell

The public launcher at `https://awswrapped.com/cli.tgz` includes just a manifest, license and executable. The build uses npm pack in a fresh temporary directory with lifecycle scripts disabled. It has no runtime dependencies or install scripts. Run `npx https://awswrapped.com/cli.tgz --version` to check the public copy. Compare the executable inside the tarball with `dist/cli.js` after deploying. npm versions can compress the same files differently.

The versioned npm tarball in `release/` also contains the documentation and examples. Before publishing a new version, run `npm whoami`, check the package name and version and inspect the archive with `tar -tzf`. Run `npm publish ./release/aws-wrapped-0.2.0.tgz --dry-run --ignore-scripts --access public` with the current archive filename. After reviewing the file list, remove `--dry-run` to publish the same archive. Verify the publisher, version and integrity with `npm view aws-wrapped@latest maintainers version dist.integrity`. Test `npx aws-wrapped --version` from a clean folder with an empty npm cache.

The CloudShell command is `npx aws-wrapped --cloudshell`. This reads data under the active AWS identity when you confirm. Download the result as a private report. The app never encodes billing data in a shareable link.
