# Contributing to AWS Wrapped

Start with Node.js 22.12 or newer and npm. The app is TypeScript and React, bundled by esbuild. The local server uses Node and the AWS SDK for JavaScript.

```sh
npm ci --ignore-scripts
npm run browsers
npm run check
npm start -- --demo
```

After changing code, use `npm run dev` to rebuild and start the launcher. No AWS profile is required to develop the app. Use the demo or CSVs under `examples/`. Run `npm run format` for formatting.

## Where to make a change

| Area | Files |
| --- | --- |
| Report schema and validation | `src/core/types.ts`, `src/core/validate-report.ts` |
| Cost Explorer CSV support and service vocabulary | `src/core/csv.ts`, `src/core/csv-services.ts` |
| Rankings, personality, story copy and sharing | `src/core/insights.ts`, `src/core/stories.ts`, `src/core/share.ts` |
| Playback, illustrations and PNGs | `src/ui/`, `src/assets/` |
| Local CLI and loopback server | `src/server/cli.ts`, `src/server/http.ts` |
| AWS calls, paged results and coverage | `src/server/aws.ts` |
| Offline build, samples and release archives | `scripts/` |

## Checks for a change

Use synthetic fixtures only. Include cases for missing permissions, partial dates, refunds, ties and zero activity when applicable. Keep private report fields out of the public renderer. Only aggregate statistics should enter the report. Avoid logging arbitrary SDK messages, profile names or raw import values.

For a new chapter, add the rule in `buildScenes`, show it only when the required data exists, and test the public card with and without money. Check a 320 px phone, keyboard navigation, reduced motion, accessible names and both PNG formats. Run `npm run samples` when updating the screenshots. The preview scripts use the offline fictional account.

The Playwright browser downloads live in `artifacts/browsers` by default. On a Linux machine install the browser system libraries required by Playwright. Existing installations can use `PLAYWRIGHT_BROWSERS_PATH`. Never include browser profiles, private files, reports or test recordings in a source archive.
