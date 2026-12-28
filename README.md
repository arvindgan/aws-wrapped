# AWS Wrapped

[Try AWS Wrapped](https://awswrapped.com/) · [Download the local app](https://awswrapped.com/aws-wrapped-local.zip)

An open-source year in review for your AWS account. Guess your most expensive service before the reveal, meet your cloud personality and share a card with costs hidden by default.

**Made by [Arvind Ganesh](https://x.com/arvtalkscloud) · [@arvtalkscloud](https://x.com/arvtalkscloud)**

![AWS Wrapped with the dancing headphone cloud and the demo and CSV options](docs/images/aws-wrapped.png)

## Try it

| What you have | What to do |
| --- | --- |
| Just curious | Visit [awswrapped.com](https://awswrapped.com/) and choose **Try demo** for a fictional account. |
| A Cost Explorer export | Choose **Import CSV** and select a daily or monthly file grouped by **Service**. Your file stays in the browser. You can also use the [sample CSV](examples/example-monthly.csv). |
| A signed-in AWS profile | Choose **npm start** on the website and download the ZIP. Extract it, open Terminal in the folder containing `package.json` and run `npm start`. You need Node.js 22.12 or newer with npm. |
| AWS CloudShell | Upload `aws-wrapped.mjs`, run `node aws-wrapped.mjs --cloudshell`, confirm the queries, and download the private HTML file. |

No dependency installation is needed for the ZIP. If you prefer a [single file](https://awswrapped.com/aws-wrapped.mjs), run `node aws-wrapped.mjs` from its download folder.

The portable app includes its dependencies. It opens a browser on your computer. Choose **Use AWS profile**, pick a profile and year, and review the charges before pressing **Generate my Wrapped**. Use **Ctrl+C** to stop the local server. The demo and CSV options also work offline, without installing Node or signing into AWS.

### Running the source

With Node.js 22.12 or newer and npm, run this in the repository folder.

```sh
npm ci --ignore-scripts && npm run build && npm start
```

Use `npm start` next time. The **npm start** button in the website header shows the Terminal commands and lets you copy them. To open the fictional story immediately, run `npm start -- --demo`. The [CLI guide](docs/cli.md) covers portable downloads, packaged npm installs, export options and troubleshooting.

## How the story works

![Four demo chapters showing the service lineup, top services, monthly chart and Log Collector personality](docs/images/recap.png)

The 10-card demo includes rankings, a quiz, monthly spending, a peak day, a top region, Lambda invocations, sampled CloudTrail activity, a roast and a personality. A real recap adapts to your data. Monthly CSVs skip daily peaks. Spending-only reports skip operational metrics. A partial year stays labeled with its dates.

- Swipe or use the arrows. Space pauses the story, Home and End jump to the first and last cards, and Escape closes a dialog or exits the recap.
- Tap a month to pause and explore it. Open **Details** for exact totals, coverage, assumptions, playback settings and a private offline copy.
- Audio starts muted. The app honors reduced motion and lets you switch it on or off.
- To reuse an existing report after an update, choose **Import CSV** and select your saved AWS Wrapped HTML or JSON file. The app reads only the report data. This requires no new AWS calls.
- Choose **Share** on a card or **Get my share card** at the end. Pick a 1080 × 1350 post or 1080 × 1920 story, check the preview, then download a PNG and copy the caption.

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

Original illustrations and interface for AWS Wrapped. “Airtime” is an original instrumental generated with OpenAI Sound. Typefaces are Archivo, DM Sans and Space Mono. Icons by Lucide. The app includes third-party licenses under **About → Credits and licenses**.

[MIT license](LICENSE). Independent community project. No affiliation with Amazon Web Services or Spotify.
