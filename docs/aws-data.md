# AWS data and permissions

AWS Wrapped reads billing and optional operational metrics after you select an AWS profile and start collection. Demo and CSV modes do not call AWS. The collector does not provision infrastructure, change account settings, enable Cost Explorer, enable logging, or scan resource contents.

## Start with your existing AWS access

Run `npx aws-wrapped` on a computer with Node.js 22.12 or newer. Open the browser tab it launches, or copy the full local URL printed in Terminal. Choose **Use AWS profile**, select a profile and year, optionally choose activity regions, review the query fees and select **Generate my Wrapped**. Keep Terminal running until you finish.

To see your configured profile names, run `aws configure list-profiles` with [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html). Your console sign-in and local AWS session are separate. If you have no profile and your organization uses IAM Identity Center, run `aws configure sso --profile "YOUR_PROFILE"` using the organization's SSO start URL and SSO region. Replace `YOUR_PROFILE` with your chosen local profile name. Follow the [official SSO setup guide](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sso.html), then choose **Refresh profiles** inside the local app's setup guide.

For an expired existing SSO session, use `aws sso login --profile "YOUR_PROFILE"` with that profile's name. For other sign-in methods, follow your team's AWS access instructions. AWS Wrapped never asks you to paste access keys into a webpage. If you do not have local access or billing permissions, import a Cost Explorer CSV exported by someone with permission. The [step-by-step local guide](./cli.md#find-or-configure-your-aws-profile) covers setup and missing profiles.

## Credentials

Selecting a named profile uses the AWS SDK's `fromIni` provider. This supports shared configuration, existing IAM Identity Center sessions, assumed roles and configured credential helpers. The selected profile takes precedence over ambient environment credentials. Without a named profile, the normal Node.js credential chain supports environment credentials and pre-authenticated environments such as AWS CloudShell. Credential helpers configured in your own profile may execute as part of that normal chain.

The SDK parses the local configuration and shared credentials files to list profiles. Only profile names reach the picker. Listing names does not resolve credentials or call AWS. Profile names stay out of exported reports. Tokens, account IDs, resource names, ARNs and raw AWS responses are never included in the report. AWS requests still leave your machine to reach AWS. The hosted demo cannot access your local profile files.

The launcher does not request one-time codes. Profiles that require a new interactive MFA challenge during role assumption need a pre-authenticated session, IAM Identity Center profile, CloudShell or CSV instead. An external credential helper can continue independently if it ignores cancellation. The app releases the collection when canceled.

Expired sessions require signing in again through the normal AWS tooling. For an existing SSO profile, use `aws sso login --profile YOUR_PROFILE`. The app does not ask for access keys. See the [AWS SDK credential providers](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/migrate-credential-providers.html) and [AWS SSO login documentation](https://docs.aws.amazon.com/cli/latest/reference/sso/login.html).

## Spending

The collector calls `ce:GetCostAndUsage` with `UnblendedCost`, daily granularity, and service and region grouping. It does not sum heterogeneous usage quantities. Day, month and service stories are calculated from these cost rows. Negative adjustments are retained. The result describes unblended costs in the primary billing view, including the charge types returned by AWS. It may differ from invoice totals, amortized costs and views with other filters.

Reporting dates use UTC. January 1 is inclusive and January 1 of the next year is exclusive. For a current year, the collector stops at the start of today, so the story ends on yesterday's completed UTC date. Current-year reports and any AWS-estimated periods are labeled accordingly.

Cost Explorer supplies the current month and previous 13 months of daily history. The collector trims older requests to that window and discloses the shorter coverage. It never substitutes forecasts or reconstructs missing history. Saved CSVs can provide older reports. A newly enabled account may need several days before its historical data is ready. Moving accounts between organizations can also change visible history. See [Cost Explorer availability](https://docs.aws.amazon.com/cost-management/latest/userguide/ce-enable.html).

The collector follows at most 25 Cost Explorer response pages with SDK retries disabled. If the full query exceeds the limit or fails midway, all partial spending rows are discarded and the app recommends importing a CSV. This prevents incomplete totals being presented as a full spending recap. Using the primary billing view, AWS currently charges $0.01 per API request, so this limit bounds Cost Explorer collection requests to $0.25 per collection at that price. Repeated collections incur additional requests. Other optional APIs have their own pricing. See [Cost Explorer pricing](https://aws.amazon.com/aws-cost-management/aws-cost-explorer/pricing/) and [GetCostAndUsage](https://docs.aws.amazon.com/aws-cost-management/latest/APIReference/API_GetCostAndUsage.html).

An organization management account's billing view can include member accounts. The optional operational metrics are for the signed-in account only. The report includes this scope warning. The collector does not assume member-account roles. Commercial AWS billing endpoints are supported in this release.

## Optional activity

Choose up to eight commercial AWS regions to include operational cards. No region enumeration or operational requests occur without that selection. The collector only queries the chosen regions. Successful responses with no datapoints remain blank, while a reported zero remains zero.

### Lambda

`cloudwatch:GetMetricData` retrieves `AWS/Lambda` `Invocations` and `Errors` with no dimensions, which is Lambda's documented region aggregate across all functions. Each metric uses daily `Sum` values. This avoids discovering individual functions and avoids double-counting alias and version series. See [Lambda metric dimensions](https://docs.aws.amazon.com/lambda/latest/dg/monitoring-metrics-view.html).

Hourly aggregates are retained for 455 days. The collector conservatively uses complete UTC days within the most recent 454 days, trims older requested periods and reports that shortened coverage. Metric responses are paginated up to four requests per region. Incomplete or failed regional responses are omitted and labeled. Total invocation counts may consequently be partial. No datapoints means unavailable, and is not interpreted as proof of no activity. See [CloudWatch GetMetricData](https://docs.aws.amazon.com/AmazonCloudWatch/latest/APIReference/API_GetMetricData.html).

DynamoDB read/write totals are intentionally absent from this release. Correct aggregation requires table and index dimensions and historical coverage. Billing usage quantities are not converted into operational counts.

### CloudTrail

`cloudtrail:LookupEvents` queries non-read management events, with at most four pages of 50 events per region. Requests are spaced to remain below the documented two-requests-per-second regional limit. The window is the intersection of the requested year and the last 89 completed UTC days, conservatively inside the 90-day retention boundary. A past year outside this window has no CloudTrail card.

The report includes the count of observed write events and the most frequent action in the collected sample. Event IDs are used only transiently for deduplication across pages and regions. The collector does not parse `CloudTrailEvent` or expose raw events, users, access keys or resources. When a region has more pages or fails, the report labels the count as a lower bound and the result as a partial sample. This is not a count of annual deployments, failures or all AWS API requests. See [CloudTrail LookupEvents](https://docs.aws.amazon.com/awscloudtrail/latest/APIReference/API_LookupEvents.html).

## Read permissions

These are the application's data-reading actions. Use an existing role permitted by your organization. The app does not install policies or change role permissions. AWS organization policies, billing visibility and IAM Identity Center permissions can still constrain the result.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "WrappedBilling",
      "Effect": "Allow",
      "Action": ["ce:GetCostAndUsage"],
      "Resource": "*"
    },
    {
      "Sid": "WrappedOptionalActivity",
      "Effect": "Allow",
      "Action": ["cloudwatch:GetMetricData", "cloudtrail:LookupEvents"],
      "Resource": "*"
    }
  ]
}
```

Omit the second statement if you only want spending. Credentials may also require the normal authentication permissions for an existing SSO session or assumed role. If billing access is missing but operational data is available, the report can still show activity. If all selected sources fail, collection returns an actionable error. Error messages are mapped to fixed, safe text rather than exposing SDK details.

## Verification

Tests use injected fake AWS clients, fixed dates and an isolated HTTP fixture. The portable build also runs the real SDK against synthetic loopback endpoints with external networking blocked by the test guard. They exercise pagination, retention, invalid amounts, credits, incomplete billing, missing permissions, cancellation, profile isolation, zero versus missing datapoints, aggregate Lambda dimensions and bounded CloudTrail sampling. Test runs do not inspect local credentials or contact an AWS account. Live integration still requires an authorized account and can incur AWS API charges.
