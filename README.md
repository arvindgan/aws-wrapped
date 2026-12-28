# AWS Wrapped

[Play the demo](https://awswrapped.com/#demo) · [Watch the 40-second walkthrough](https://awswrapped.com/#walkthrough) · [Import a CSV](https://awswrapped.com/#csv) · [Use an AWS profile](https://awswrapped.com/#local) · [npm](https://www.npmjs.com/package/aws-wrapped)

An open-source year in review for your AWS account. Guess your most expensive service before the reveal, meet your cloud personality and share a card with costs hidden by default.

**Made by [Arvind Ganesh](https://x.com/arvtalkscloud) · [@arvtalkscloud](https://x.com/arvtalkscloud)**

[![Play AWS Wrapped with a fictional account](https://raw.githubusercontent.com/arvindgan/aws-wrapped/main/docs/images/aws-wrapped.png)](https://awswrapped.com/#demo)

## Try it

**Want a preview?** [Play the demo](https://awswrapped.com/#demo) with fictional data. No AWS sign-in or installation needed.

**Have a bill?** [Open Cost Explorer](https://console.aws.amazon.com/cost-management/home#/cost-explorer), select your dates, choose Daily or Monthly and group only by **Service**. Download the CSV and [import it in your browser](https://awswrapped.com/#csv). The file stays on your device. See [CSV help](docs/csv.md) or try a [sample CSV](examples/example-monthly.csv).

**Already use an AWS profile?** With Node.js 22.12+ and npm, run one command in Terminal.

```sh
npx aws-wrapped
```

If npm asks to install [aws-wrapped](https://www.npmjs.com/package/aws-wrapped), check the package name and press `y`. Leave Terminal running and switch to the browser tab it opens. If you need to open it yourself, copy the full local URL from your terminal, including the port. Choose **Use AWS profile**, check your profile, year and API fees, then select **Generate my Wrapped**. Press Ctrl+C in Terminal to quit. [Find or configure a profile](docs/cli.md#find-or-configure-your-aws-profile). The CLI includes its runtime dependencies.

<details>
<summary>ZIP, single file and AWS CloudShell</summary>

- [Download the ZIP](https://awswrapped.com/aws-wrapped-local.zip), extract it, open Terminal in the folder containing `package.json` and run `npm start`.
- Prefer one file? [Download the launcher](https://awswrapped.com/aws-wrapped.mjs) and run `node aws-wrapped.mjs` from its folder.
- In [AWS CloudShell](https://console.aws.amazon.com/cloudshell/home) with Node.js 22.12+, run `npx aws-wrapped --cloudshell`. Review the query fees and confirm. Choose **Actions → Download file** and paste the path printed in the terminal. Keep that HTML file private.

</details>

### Running the source

With Node.js 22.12 or newer and npm, run this in the repository folder.

```sh
npm ci --ignore-scripts && npm run build && npm start
```

Use `npm start` next time. The website shows the one-command launcher and an **AWS profile guide** with setup help. To open the fictional story immediately, run `npm start -- --demo`. The [CLI guide](docs/cli.md) covers portable downloads, packaged npm installs, export options and troubleshooting.

## How the story works

![Four demo chapters showing the service lineup, top services, monthly chart and Log Collector personality](https://raw.githubusercontent.com/arvindgan/aws-wrapped/main/docs/images/recap.png)

The 16-chapter demo opens with a welcome, then walks through your service lineup, a quiz, rankings, top-three share, monthly spending, biggest jump, peak day, weekend habits, top region, longest streak at number one, Lambda invocations, sampled CloudTrail activity, spending trend, roast and cloud personality.

Your own recap adapts to the available data. Month comparisons use complete months with a meaningful baseline. The weekend comparison needs at least four weeks of continuous daily data. Monthly CSVs skip daily insights, and billing-only recaps skip activity. Partial years retain their date range in the player.

- Swipe or use the arrows. Space pauses the story, Home and End jump to the first and last cards, and Escape closes a dialog or exits the recap.
- Tap a month to pause and explore it. Open **Details** for exact totals, coverage, assumptions, playback settings and a private offline copy.
- Audio starts muted. The app honors reduced motion and lets you switch it on or off.
- To reuse an existing report after an update, choose **Import CSV** and select your saved AWS Wrapped HTML or JSON file. The app reads only the report data. This requires no new AWS calls.
- Choose **Share** on a card or **Get my share card** at the end. Pick a 1080 × 1350 post or 1080 × 1920 story, then tap the preview to inspect it. Use **Share image** on supported devices, or download the PNG and copy your caption. Each image and caption includes `awswrapped.com`. The X and LinkedIn buttons open a post with the public website link. Attach the PNG yourself. **Copy link** never copies your private recap or local URL.

## Your data and costs

**Share the PNG. Keep CSV, HTML and JSON reports private.** Real recaps start with currency amounts hidden. Share previews hide costs independently, even after you show them in the player. The share header and caption omit the reporting dates. Cards can still reveal service names, percentages, approximate counts, your peak day or month, or geography. Review it before posting.

Browser imports stay on your device. The app has no analytics, external fonts, hosted collector or database. The local launcher lists configured profile names when you open the picker. It uses the AWS SDK on the Node side for authorized queries. The browser never needs access keys. Authenticated queries reach AWS, and existing profile helpers can run as part of sign-in.

The app uses `ce:GetCostAndUsage` with unblended costs. A management account may see organization-wide spending. Each collection stops after 25 Cost Explorer requests, up to $0.25 at the [primary-view price](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/). Optional activity queries can incur separate charges. Select up to eight commercial regions to include Lambda metrics and recent CloudTrail writes. A denied or incomplete source is labeled. Missing data never counts as zero.

Read the [CSV instructions](docs/csv.md), [AWS permissions and coverage](docs/aws-data.md), and [privacy notes](SECURITY.md) before using a work account.

## Development and release

```sh
npm run browsers
npm run check
npm run bundle
```

`check` runs TypeScript, a production build, unit tests, AWS SDK tests with isolated local fixtures, and browser tests with Chromium, WebKit and Firefox. The tests use synthetic data. `bundle` creates portable, source, static-site and npm packages locally. See [Contributing](CONTRIBUTING.md) and the [release guide](docs/release.md).

Vercel serves the contents of `dist/web/` at [awswrapped.com](https://awswrapped.com/). The site includes the browser app and the optional local launcher. Review [the AWS queries](src/server/aws.ts), [local server](src/server/http.ts) and [browser imports](src/ui/Panels.tsx). Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and checks.

## Credits

Original illustrations and interface for AWS Wrapped. “Airtime” is an original instrumental generated with OpenAI Sound. The narrated [walkthrough](https://awswrapped.com/#walkthrough) features fictional data, an AI-generated narrator and [English captions](https://awswrapped.com/walkthrough.vtt). Typefaces are Archivo, DM Sans and Space Mono. Icons by Lucide. The app includes third-party licenses under **About → Credits and licenses**.

[MIT license](LICENSE). Independent community project. No affiliation with Amazon Web Services or Spotify.
