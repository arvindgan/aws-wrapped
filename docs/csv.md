# Import a Cost Explorer CSV

CSV import runs in your browser or the local CLI. The parser makes no network requests and never includes raw file names or unfamiliar labels in the resulting report. The example files in `examples/` contain fictional numbers.

## Export your costs

1. Open [Cost Explorer](https://console.aws.amazon.com/cost-management/home#/cost-explorer) in the AWS console.
2. Set the date range to the year you want to recap, starting on January 1. For the current year, stop at the latest available day and turn off forecasts.
3. Choose **Daily** granularity for a most-expensive-day story, or **Monthly** for a smaller export.
4. Set **Group by** to **Service** only. Clear other groupings.
5. Choose **Unblended cost** for a straightforward spending recap. Keep that choice consistent if you compare reports.
6. Review account, region, service, charge-type and other filters. Your recap reflects those filters. Remove them if you intend to include every cost visible to your identity.
7. Choose **Download CSV** and [import that file into AWS Wrapped](https://awswrapped.com/#csv).
8. If the file contains several years, select the year you want in the app.

AWS documents the download steps and explains that exported dates use `YYYY-MM-DD` and that the native CSV has time periods in rows. [AWS CSV documentation](https://docs.aws.amazon.com/cost-management/latest/userguide/ce-download-csv.html)

The account or billing view accessible to your identity determines which spending you can export. An organization member's report may cover only that member. The importer cannot infer account coverage, filters, or your selected cost metric from a plain CSV, so it labels the metric **Imported cost** and displays a coverage warning. The imported total may differ from an invoice because of the chosen metric, filters, timing, credits or refunds.

## Supported layouts

The native export places dates down the first column and service costs across the remaining columns.

```csv
Service,Amazon Simple Storage Service($),AWS Lambda($),Total costs($)
Service total,30,70,100
2025-01-01,10,20,30
2025-02-01,20,50,70
```

A transposed service table is also supported.

```csv
Service,Service total,January 2025,February 2025
Total costs,100,30,70
S3,30,10,20
Lambda,70,20,50
```

The parser checks totals and then excludes the total rows and columns from the calculations. It preserves negative costs, including credits and refunds, and accepts the precision in the export. Empty cells and dashes are treated as zero costs. Quoted values, a UTF-8 byte-order mark and Windows line endings are supported.

Total-only exports can be imported. Their report has no service ranking or service-based personality. Raw Cost and Usage Reports, FOCUS exports, usage-quantity exports, multiple groupings and spreadsheets saved in a locale-specific format are outside this importer's scope. Download the comma-separated Cost Explorer export described above.

## Dates and currencies

- ISO dates, ISO months such as `2025-01`, and English month labels such as `January 2025` are accepted. Ambiguous numeric dates such as `01/02/2025` are rejected.
- Plain Cost Explorer CSVs may lack an explicit granularity field. When every date is the first of a month, the parser treats the file as monthly and explains this in the report. A one-day export for the first of a month is therefore ambiguous. Export a wider daily range to obtain daily stories.
- Missing dates remain missing. They are never filled with invented zero usage. Gaps are disclosed in the report.
- Monthly dates describe their calendar month. The current month's end is capped at the import date and marked incomplete. Future periods are rejected.
- Currency codes in labels or a Currency column are preserved. Dollar signs without a code are treated as USD. A file with no currency information is also treated as USD, with an explicit warning. Re-export with an explicit currency code if that assumption is wrong.
- Multiple currencies and conflicting currency markers are rejected. Yen symbols require `JPY` or `CNY` to remove ambiguity.

## Service names and privacy

Recognized AWS service labels are converted to a fixed vocabulary. For example, `S3` becomes `Amazon Simple Storage Service`, and `EC2-Instances` becomes `Amazon Elastic Compute Cloud - Compute`. Unfamiliar labels are combined into **Other AWS services** and the recap displays a warning. This keeps customer-defined names out of exported cards.

Files grouped by account, resource, region, tag or usage type should be re-exported grouped only by Service. Labels containing account identifiers, ARNs, email addresses, URLs, scripts or formula prefixes are rejected. Errors never repeat those labels.

## Import limits

A file may contain up to 5 MB, 15,000 rows, 500 columns and 250,000 cells. These limits keep parsing responsive in a browser. Export a shorter period or use monthly granularity if the file is larger. Import one report at a time. Duplicate time periods, duplicate rows or columns, malformed numbers and inconsistent totals cause an error with instructions to download a fresh export.

The monthly example covers January through November 2026. The daily example covers January 1–14, 2026. Both are intentionally labelled as partial-year recaps after import.
