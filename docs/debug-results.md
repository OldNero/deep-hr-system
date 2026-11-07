# Main workflow debugging — 7 November 2026

The local system was checked with fictional records in memory or beneath `test-output/`. The enrolled company workspace was not used for record changes, account changes, imports, payroll actions or document issuance. No changes were pushed to GitHub during this pass.

## Fixes

| Workflow | Corrected behavior |
| --- | --- |
| Employee imports | The browser sends the supported date format, maps source columns by position even with repeated headers, uses the correct salary targets/units, clears obsolete mappings and requires another preview after mapping/options change. Review rows show localized field changes instead of raw JSON. |
| Import rollback | Employees already referenced by shifts, uploads, privacy requests or reminders cannot be rolled back. A rolled-back batch cannot be recommitted. |
| Session changes | Signing out or changing accounts clears cached profiles, history, imports, documents and administrative data. Delayed page requests cannot restore an old account's cached workspace. |
| Employee forms | Optional money fields can be cleared. Editing an unchanged custom dropdown preserves its stable bilingual option values. Department-only transfers now retain employment history. |
| Attendance | Editing legacy time-only overnight punches preserves the next-day date. Moving a record checks the original and destination payroll locks. Missing or invalid schedules receive a helpful validation message instead of a server error; the form explains the shift/segment requirement. Failed saves and corrections preserve existing data. |
| Leave | Approval/cancellation checks every month spanned by the request. Cancelling earlier sick leave is blocked while later approved sick-pay records depend on it. |
| Payroll | Attendance and approved leave changes invalidate earlier manual earnings reviews. Changing the payroll month also requires a new review; an old month cannot be used to lock the new one. Deduction months 00 and 13 are rejected. Locked snapshots remain frozen. |
| Salary letters | Salary autofill uses the issue date, resolves equal-date history deterministically, and reports missing effective history instead of substituting future salary. |
| Permissions | Restricted custom-date originals are filtered with their values. Branch-scoped viewers retain permitted nested repayment transactions. Invalid account-scope updates fail before changing the account. |
| Authentication | Malformed encoded URLs return 400 without stopping the server. Every password-change route revokes outstanding reset links. Configured owner enrollment tokens are enforced on loopback, with a matching first-run input. |
| Recovery | Backups require a valid encryption key when encrypted MFA exists, even without attachments. The fictional preview launcher isolates uploads, encryption keys and backups alongside its separate database. |

## Final checks

- `npm test`: **95 passed**, zero failures, skips or cancellations; exit code 0, 11136.4353 ms. The regular command now includes the browser workflow helper regressions.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed, including the final attendance validation and import-template language corrections. Assets: `index-DZalDxq9.js`, `index-Dpd8hXg9.css`.
- `git diff --check`: passed.

| Test file | Passing cases |
| --- | ---: |
| `test/backup.test.mjs` | 5 |
| `test/business.test.mjs` | 30 |
| `test/calculations.test.mjs` | 9 |
| `test/imports.test.mjs` | 8 |
| `test/privacy.test.mjs` | 5 |
| `test/security.test.mjs` | 19 |
| `test/workflows.test.mjs` | 13 |
| `web/test/workflow-utils.test.mjs` | 6 |

The full test output is kept locally in ignored `test-output/debug-test-results.txt`. Temporary HTTP servers use loopback only. The tests exercise controlled financial rules with fictional evidence; they do not approve company policies or transfer wages.

## Browser observations

BrowserOS neo was used with a separate fictional demonstration on port 4311. The sample CSV reached a preview of two valid rows with zero errors, saved as a committed batch and appeared in the employee directory. The profile showed the expected Arabic/English names, leading text code, joining date, phone, nationality and custom uniform size. Arabic-to-English navigation retained the imported records.

The final review layout showed a fictional salary change as `SAR 1,234.56`, the custom change `M → XL`, and a separate invalid salary row as an error. Notes wrapped inside the table without the earlier JSON overflow. Changing a column mapping displayed a revalidation notice and disabled commit; revalidating enabled commit again. Signing out returned to the login screen with the employee workspace removed. The demonstration tab and server were closed. Visual evidence remains in ignored `test-output/main-workflow-review.png`.

Before the local restart, existing server logs revealed attendance saves with an invalid scheduled segment returning a server error. Isolated regression checks reproduced it. Server validation now returns 400 for missing/malformed schedules and other invalid attendance inputs, or 404 for an unknown selected shift; the form blocks incomplete schedules with localized guidance. A selected valid shift still saves 480 scheduled minutes. These final attendance changes passed automated checks; they were not submitted against the company workspace.

## Local handover

The existing local application was restarted at `http://127.0.0.1:4310`, preserving its database and owner enrollment. Read-only checks confirmed health 200, the current interface bundle, a controlled 400 for a malformed encoded path, and health 200 afterward. The fictional preview server is stopped. The source changes and test results remain local; the previous source archive and GitHub commit were not replaced.

This pass does not claim exhaustive manual acceptance of every screen, operational recovery, legal policy approval or company-scale performance. Existing acceptance limits remain in `PROGRESS.md`.
