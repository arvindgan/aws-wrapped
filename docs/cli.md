# Run AWS Wrapped

AWS Wrapped opens a local browser app. You can select an existing AWS profile, import a Cost Explorer CSV, or explore a fictional account. Nothing is collected from AWS until you select Generate and acknowledge API charges.

## From one command to your recap

1. Install [Node.js 22.12 or newer](https://nodejs.org/en/download), which includes npm. Open Terminal on macOS or Linux, or PowerShell on Windows, and run `npx aws-wrapped`.
2. If npm asks to install [aws-wrapped](https://www.npmjs.com/package/aws-wrapped), check the package name and press `y`. npm downloads the app to its cache. You do not need to clone a repository or install the app globally.
3. The app opens a browser tab. If it does not open, copy the **full local URL printed in Terminal** into your browser. It starts with `http://127.0.0.1` and includes the port and a local session token. Keep Terminal running while you use the app.
4. Choose **Use AWS profile**, then select your saved profile and reporting year. **Default AWS session** uses credentials already available to the terminal or the configured default profile. Signing into the AWS website alone does not establish a local AWS session.
5. Optionally select **Include Lambda and recent CloudTrail activity** and enter the AWS regions you use. Leave this off for a spending recap.
6. Review the query fees and choose **Generate my Wrapped**. Cost Explorer queries cost $0.01 each on the primary billing view, with at most 25 requests per collection. Optional activity APIs can incur additional charges. The app displays coverage notes for unavailable or incomplete data.
7. Play your recap, preview a share card and download it. Press Ctrl+C in Terminal when you finish.

```sh
npx aws-wrapped
```

Your credentials stay with the local AWS SDK. The app never asks you to paste access keys into a webpage. AWS is contacted only when you request collection. Demo and CSV modes need no AWS profile or AWS CLI.

Want to avoid Terminal entirely? [Try the demo](https://awswrapped.com/#demo) or [import a Cost Explorer export](https://awswrapped.com/#csv).

## Find or configure your AWS profile

A profile is a saved account and sign-in configuration used by AWS tools on your computer. If your team already provides a profile, use that existing setup. You only need the AWS CLI commands below when discovering or configuring a profile or refreshing an SSO session.

With [AWS CLI v2 installed](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), list your configured names.

```sh
aws configure list-profiles
```

Choose the matching name in AWS Wrapped. The [AWS list-profiles reference](https://docs.aws.amazon.com/cli/latest/reference/configure/list-profiles.html) describes this command. If nothing is listed, your terminal may still have a valid environment-based AWS session. Otherwise, configure access using your organization's instructions or import a CSV.

For an organization using IAM Identity Center, create a profile using its SSO start URL and SSO region. Replace `YOUR_PROFILE` with a name you choose, such as `personal`.

```sh
aws configure sso --profile "YOUR_PROFILE"
```

Follow the browser sign-in, then choose the account and role you have access to. Get the SSO details from your AWS administrator if you do not know them. The [AWS SSO configuration guide](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html) explains each prompt. For a different authentication method, follow your team's existing AWS setup instructions.

When an existing SSO session expires, replace `YOUR_PROFILE` with that configured profile's name and sign in again.

```sh
aws sso login --profile "YOUR_PROFILE"
```

Complete the [AWS browser sign-in](https://docs.aws.amazon.com/cli/latest/reference/sso/login.html), then return to AWS Wrapped. Under **First time using an AWS profile?**, choose **Refresh profiles**, or close and reopen **Use AWS profile**. Select the profile and generate your recap again.

A profile does not grant new permissions. Spending needs Cost Explorer enabled and `ce:GetCostAndUsage`. Activity needs `cloudwatch:GetMetricData` and `cloudtrail:LookupEvents`. If access is missing, ask your AWS administrator or use a Cost Explorer CSV exported by someone with permission. See [AWS data and permissions](./aws-data.md) for coverage, request limits and the read policy.

## Other ways to run locally

You can also run `npx https://awswrapped.com/cli.tgz` to download the bundled launcher directly from the project site.

Extract [the local ZIP](https://awswrapped.com/aws-wrapped-local.zip) and run `npm start` in the folder with `package.json`. The ZIP includes all dependencies.

For the [single-file launcher](https://awswrapped.com/aws-wrapped.mjs), use Node.js 22.12 or newer and run the following command from the download folder.

```sh
node aws-wrapped.mjs
```

A local npm tarball is another option. Use the actual file version you downloaded. Run the command from a clean folder outside any other Node project.

```sh
npx --yes --offline ./aws-wrapped-0.2.0.tgz
```

From a source checkout, install the pinned dependencies and build once.

```sh
npm ci --ignore-scripts
npm run build
npm start
```

In the examples below, replace `aws-wrapped` with `npx aws-wrapped`, `node aws-wrapped.mjs` for the portable download, or `npm start --` in a built checkout.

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

For profile discovery, first-time SSO setup and session renewal, follow [Find or configure your AWS profile](#find-or-configure-your-aws-profile) above.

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
npx aws-wrapped --cloudshell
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
