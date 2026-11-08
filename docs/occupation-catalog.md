# Official HRSD occupation catalog

Settings → المسميات includes a searchable official catalog from https://www.hrsd.gov.sa/skills-occupations/occupations. The snapshot contains 2,046 unique codes across all ten published groups, including the ministry's original five-digit military codes and six-digit codes. Names and codes are preserved as published; English translations are not invented.

Users can search Arabic names or codes, filter by group, and add an occupation to the company's job titles. Existing company titles and employee assignments are preserved. An existing same-name custom title can be linked without replacing its ID. Selected codes and Arabic names are validated against the local snapshot on the server; source URL, group and retrieval date are recorded. The catalog is an occupation directory, not an assertion about work-permit eligibility or a wage rule.

To refresh the public snapshot, run `node scripts/sync-hrsd-occupations.mjs`. The script follows the ministry's published group links and public pagination API, checks records and duplicate codes, and replaces the catalog only after the complete download succeeds. Normal app use reads the local snapshot without contacting HRSD.

Verification: 126 tests passed, including catalog completeness and server code/name validation; TypeScript, production build and whitespace checks passed. No employee data is sent to the ministry. Changes remain local.
