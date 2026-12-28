# Run AWS Wrapped

AWS Wrapped opens a local browser app. You can select an existing AWS profile, import a Cost Explorer CSV, or explore a fictional account. Nothing is collected from AWS until you select Generate and acknowledge API charges.

With Node.js 22.12 or newer and npm, run this command in Terminal.

```sh
npx https://awswrapped.com/cli.tgz
```

If npm asks to install the package, check the full URL before confirming. The app downloads to npm’s cache and opens a browser tab. No clone or global install is needed. Choose **Use AWS profile**, check the year, profile and fees, then select **Generate my Wrapped**. Press Ctrl+C in Terminal to quit.

Want to avoid Terminal entirely? [Try the demo](https://awswrapped.com/#demo) or [import a Cost Explorer export](https://awswrapped.com/#csv).

## Other ways to run locally

Extract [the local ZIP](https://awswrapped.com/aws-wrapped-local.zip) and run `npm start` in the folder with `package.json`. The ZIP includes all dependencies.

For the [single-file launcher](https://awswrapped.com/aws-wrapped.mjs), use Node.js 22.12 or newer and run the following command from the download folder.

```sh
node aws-wrapped.mjs
```

A local npm tarball is another option. Use the actual file version you downloaded. Run the command from a clean folder outside any other Node project.

```sh
npx --yes --offline ./aws-wrapped-0.1.0.tgz
```

From a source checkout, install the pinned dependencies and build once.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

In the examples below, replace `aws-wrapped` with `npx https://awswrapped.com/cli.tgz`, `node aws-wrapped.mjs` for the portable download, or `npm start --` in a built checkout. Use the complete URL for npx. A package with the same name on a registry could have a different publisher.

The CLI binds to `127.0.0.1` on an available port, opens your browser, and prints its local address. Keep the terminal open while using the app. Press Ctrl+C when you finish.

## Common options

```sh
aws-wrapped --demo
aws-wrapped --csv ./costs.csv
aws-wrapped --profile personal --year 2026
aws-wrapped --profile personal --regions us-east-1,eu-west-1
aws-wrapped --no-open
aws-wrapped --help
```

`--profile` and `--regions` preselect the browser controls. They do not start collection. AWS credentials are resolved on the Node.js side and are never sent to the browser. Selecting a profile does not grant billing permissions that the AWS identity does not already have.

Use `--regions` to opt into activity metrics in up to eight specific regions. Billing coverage and regional activity coverage are described separately in the recap. An unavailable metric stays unavailable. See [AWS data](./aws-data.md) for the collection windows and limits.

If an existing AWS SSO session has expired, sign in using the configured profile and retry.

```sh
aws sso login --profile personal
```

The profile must already be configured. AWS documents the [SSO login flow](https://docs.aws.amazon.com/cli/latest/reference/sso/login.html) and [JavaScript credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html).

## Export a report

Export a standalone HTML file that opens without a server or an internet connection. The output file is created with owner-only permissions on systems that support them. Existing files are preserved, so choose a new filename for each export.

```sh
aws-wrapped --demo --output ./demo.wrapped.html
aws-wrapped --csv ./costs.csv --output ./recap.wrapped.html
aws-wrapped --profile personal --output ./recap.wrapped.html
```

An AWS export asks you to confirm read access and possible AWS API charges. In a non-interactive terminal, add `--yes` to accept those charges explicitly.

```sh
aws-wrapped --profile personal --output ./recap.wrapped.html --yes
```

Use a `.json` filename to save the aggregate report as JSON instead. JSON reports can be imported into the app.

```sh
aws-wrapped --demo --output ./demo.wrapped.json
```

To reuse an older recap with the latest card design, start the updated app and choose **Import CSV**. Select a previously saved AWS Wrapped HTML or JSON report. Only the embedded report data is read, and there is no new AWS query.

HTML and JSON reports contain the collected aggregate statistics, including dollar amounts. They exclude the selected profile and local session token. Treat these exports as private files. Use the app's share-card preview to decide which information appears in a public image.

## AWS CloudShell

CloudShell comes with an authenticated AWS session and development tools. It runs under your current AWS identity and its existing permissions. See the [CloudShell overview](https://docs.aws.amazon.com/cloudshell/latest/userguide/welcome.html).

Open [CloudShell](https://console.aws.amazon.com/cloudshell/home) and check `node --version` for Node.js 22.12 or newer. Run this command to collect a recap and save a standalone HTML file.

```sh
npx https://awswrapped.com/cli.tgz --cloudshell
```

The CLI asks for confirmation before reading AWS data. If you prefer to inspect the single-file launcher first, upload it with **Actions → Upload file**. You can specify the year, optional activity regions and output path.

```sh
node aws-wrapped.mjs --cloudshell --year 2026 --regions us-east-1 --output ./my-recap.wrapped.html
```

After export, choose **Actions → Download file** in CloudShell and enter the path printed by the CLI. Open the downloaded HTML file in your browser. Your account statistics are contained in the downloaded file. They are not placed in a URL or uploaded to an AWS Wrapped server.

## Troubleshooting

- If the browser does not open, copy the local URL printed in the terminal.
- If a local port is unavailable, omit `--port` to choose an available one.
- The launcher never asks for MFA codes. A role that requires an interactive MFA prompt needs a pre-authenticated session, a supported IAM Identity Center profile, CloudShell, or CSV import.
- The CLI checks whether an output file exists before collecting data. Choose a new name if you want another copy.
- If AWS access fails, check your existing AWS session and billing read permissions, or import a CSV.
- If Cost Explorer was recently enabled, AWS may still be preparing historical data.
- If you get a missing build message in a source checkout, run `npm run build`.
- If a CSV exceeds 5 MB, export a shorter period or fewer groups. See [CSV import](./csv.md) for the supported export settings.

Cost Explorer API requests can incur charges. AWS lists [current Cost Explorer pricing](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/). The app uses bounded collection and shows coverage warnings where data is incomplete.
