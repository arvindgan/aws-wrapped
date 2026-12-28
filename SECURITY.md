# Security and privacy

## Data boundaries

- **Installing.** The command `npx aws-wrapped` downloads the [aws-wrapped package](https://www.npmjs.com/package/aws-wrapped) from your configured npm registry. Check the package name before approving npm’s prompt. You can also read and build the source yourself. The demo and CSV options work without running a Terminal command.
- **Demo and CSV.** The static app works in a browser from disk. Imports are parsed in memory. The app has no analytics, uploads, cookies, local storage, account linking or third-party scripts. A hosting provider can still see ordinary requests to load the site or download a file. Links to the creator open only when you choose them.
- **Local launcher.** The server listens on a numeric loopback address with a random port by default. Requests must use its own host, and API requests must include the current page token. The server rejects cross-site requests, sets no-store headers, and serves no arbitrary local files. This is a local app for one trusted user. Other programs running on the machine can access loopback. Avoid forwarding the port or running it on a shared host.
- **AWS.** The launcher uses the AWS SDK and your existing configuration. Only run software and credential helpers you trust. Regional queries are opt-in. The browser sees local profile names and aggregated results. AWS still receives API calls under your identity and may log them. No AWS account IDs, resource labels, CloudTrail payloads or credentials are needed for the story.
- **Files.** A saved private HTML recap contains the underlying report, including currency amounts, even if hidden in its UI. Treat that file like billing data. Open HTML from trusted sources only. CLI exports use exclusive file creation and owner-only permissions where supported. Browser downloads follow your browser and system settings. Keep sensitive files out of synced and public directories.
- **Sharing.** PNGs and captions are constructed from an allowlisted set of public statistics. Currency amounts require a fresh opt-in each time you open Share. Other aggregates can still reveal business or infrastructure information. Review the preview, caption and your organization's rules before sharing.

## Reporting an issue

Send a private report to [Arvind Ganesh on X](https://x.com/arvtalkscloud) with the affected version, runtime, and a minimal reproduction using fictional data. Do not include access keys, MFA codes, local URLs with session information, account IDs, raw exports, production reports or detailed AWS errors. Never put sensitive details in a public issue.
