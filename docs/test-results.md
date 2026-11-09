# Verification results / نتائج التحقق

Date: **9 November 2026**, Asia/Riyadh. Runtime: Node **24.20.0**, npm **11.19.0**, Windows. All test records are fictional; persistence, backup and startup evidence is isolated beneath `test-output/`.

## Latest comprehensive debugging run

**143/143 tests passed**, zero failures/skips/cancellations, duration **20808.1499 ms**. `npm run build`, `npx tsc --noEmit --pretty false`, server syntax checks and whitespace checks passed. Integration tests opened temporary loopback listeners and used fictional/in-memory data. A runtime smoke test used only `test-output/dev-smoke/hr.sqlite`, with jobs disabled: health was true, first-run setup remained required, and the built home page returned HTTP 200. The enrolled company database was not used for those checks.

This run adds regression coverage for bulk employee archival and its expected-count/confirmation safeguards, duplicate import prevention in the UI, reuse of existing HRSD occupation records after spelling normalization, recycle-bin authorization/hiding/restore/purge, and Vite-proxied setup from approved local origins while rejecting unrelated origins. Purging an attachment removes its encrypted file only after the database transaction commits. Identity-matched imports now preserve an existing employee number and warn when the incoming value differs. Import fixtures were updated for the default exact identity-matching requirement; the money parser accepts valid thousands grouping and rejects malformed grouping. Leave accrues monthly from the earliest contract start date, falling back to joining date. Strict TypeScript errors in import-field typing and Vite environment access were corrected.

No signed-in browser click-through was performed in this run. Automated checks do not establish visual, mobile or keyboard acceptance. No real employee workbook was imported.

## Earlier Sehaty attendance-evidence run

**136/136 tests passed**, zero failures/skips/cancellations, duration **17086.9468 ms**. TypeScript, build and whitespace checks passed. New cases cover employee-specific private PDFs, explicit review and date coverage, HQ/manual medical excuses, revocation/history, medical-note privacy and legacy unverified excuses. All medical test records are fictional. See [attendance-channels.md](attendance-channels.md); full output is ignored `test-output/sehaty-tests.txt`.

## Earlier attendance-channel run

The office ZKTeco and manual WhatsApp workflows passed **132/132 tests**, zero failures/skips/cancellations, duration **16425.9224 ms**. TypeScript, production build and whitespace checks passed. New coverage includes shift presets, allowance boundaries, manual evidence, pending-day rates, overnight dates, report mapping, import retries, formula rejection and payroll locks. See [attendance-channels.md](attendance-channels.md). Fictional test output is in ignored `test-output/attendance-channel-tests.txt`.

## Earlier company-source adaptation run

The workbook/form adaptation passed **124/124 tests**, zero failures/skips/cancellations, exit code 0, duration **13457.2363 ms**. TypeScript, production build and whitespace checks passed. The test run includes the prior workflow regressions plus company input validation, frozen output, installers, import preparation/identity matching, semantic field conflicts, source-only reminder exclusions and date-range report permissions. See [company-source-adaptation.md](company-source-adaptation.md) for the bounded PDF/browser evidence. Full output remains in ignored `test-output/company-adaptation-test-results.txt`.

## Earlier debugging run

The main-workflow debugging pass completed with **95/95 tests passing**, zero failures/skips/cancellations, exit code 0, and duration **11136.4353 ms**. `npm test` now includes `web/test/*.test.mjs` alongside the server tests. TypeScript and the production build also passed. See [debug-results.md](debug-results.md) for the corrected workflows, per-file counts and browser observations. The full output remains in ignored `test-output/debug-test-results.txt`.

## Initial release run (68 tests)

Command: `npm test` (runs `node --test --test-concurrency=1 test/*.test.mjs`). The HTTP tests required permission to connect to temporary servers on `127.0.0.1`; an initial restricted execution returned `EACCES` before reaching application code. The subsequent permitted complete execution returned exit code **0**:

```text
ℹ tests 68
ℹ suites 0
ℹ pass 68
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 8744.1892
```

| Test file | Passing cases | Evidence covered |
| --- | ---: | --- |
| `test/calculations.test.mjs` | 9 | Exact integer-halalah money, Arabic digits, annual service threshold and leap year, sick bands and January crossing, overnight/split attendance including a post-midnight second segment, missing punches/invalid sequences, independent deduction ceilings and unreviewed-basis blocking, explicit Umm al-Qura round trips. |
| `test/business.test.mjs` | 20 | Transactional duplicate protection, effective-dated salaries, stale edits, stable custom fields/archive history, annual charge/reversal, anchored sick usage, as-of openings, attendance correction history, advance reconciliation, blocked unreviewed posting, no automatic shortage debt, frozen issuance and variable restrictions, reminder retry/renewal and thresholds, recurring/split schedules, shift snapshot history, closure-aware attendance recalculation, approved-leave conflicts, assigned-staff dashboard denominator, incomplete-payroll finalization blocking, advisory repayment rescheduling/partial reversals, reviewed payroll snapshots/manual settlement retries, and deduction ceilings against reviewed wages due after unpaid-time adjustments. |
| `test/imports.test.mjs` | 8 | Typed custom number/money/date/boolean/options, required-field errors before commit, update merges and optional unchanged names, Gregorian/Hijri metadata, explicit numeric serial choice, Excel 1900/1904 systems and fake leap-day rejection, zero-formatted identifiers/warnings, unmapped formula rejection and mapping collisions; extended conditional-formatting XLSX read/write/import round trips using the patched UUID dependency. |
| `test/privacy.test.mjs` | 5 | Administrator-only processing/rights registers and CSV/HTML/PDF reports; responsible-party/decision approval requirements; documented closure requirements; immutable request subjects, stale-version protection and audit history; employee preservation after closing a deletion request; invalid dates/unknown subjects; refusal to open a database with an unsupported future migration. |
| `test/security.test.mjs` | 12 | First owner enrollment/no default account, protected cookies, closed setup, login/logout, direct viewer write denial, branch/module/field scopes, medical confidentiality, exports, encrypted private attachments, frozen document protection, last administrator, origin checks, append-only audit, reset-token single use/session revocation, TOTP MFA, SQLite persistence after reopening; report branch/ID/month filters, localized permitted custom headers and archived values; classified defaults/reminders; global template preview scope; related-event medical/identity/bank/financial permissions. |
| `test/workflows.test.mjs` | 11 | HTTP employee/custom-field flows, concurrent update rejection, overnight correction and duplicate punches, annual overlap and cancellation, sick bands across January, partial/final advance repayment retries and conflicting references, shortage investigation without liability, financial release gate, CSV mapping/errors/commit retry, duplicate identities and XLSX formula rejection, reminders/renewal, as-of balance and frozen salary documents. |
| `test/backup.test.mjs` | 3 | Password-encrypted snapshot/restore, restored integrity and fictional records, attachment/key recovery and hash verification, source preservation, wrong-password/tamper rejection, existing-target protection, session/reset revocation, restored jobs disabled and loopback binding, inadequate-password rejection. |

## Dependency and XLSX compatibility

The scoped ExcelJS UUID override was verified with a non-gradient data bar that uses ExcelJS's `x14` extension and actual CommonJS `uuid.v4()` path. The XLSX file was written, loaded, written again and imported with exact salary amounts retained. Evidence: `test-output/conditional-formatting-roundtrip.xlsx`. The final npm registry audit returned exit code 0 and zero reported vulnerabilities at all severities; see `docs/dependency-audit.md` and `test-output/dependency-audit.json`.

## Backup/restore evidence

The tests create individual `test-output/backup-evidence-*/` folders containing a fictional source SQLite database, protected attachment, key, encrypted `.amhr` snapshot and isolated restore. Restored records match the original employee ID, code and integer salary. The attachment decrypts with the restored key and matches its stored SHA-256. Restored active sessions and password-reset tokens are removed. The generated restore `.env` contains `JOBS_DISABLED=true`, `HOST=127.0.0.1` and a separate port. Source sessions and files remain intact.

The persistence test separately writes a fictional account and employee to `test-output/persistence-*/fictional-test.sqlite`, closes the application/database, opens both again and reads the same employee using the persisted authorized session. SQLite integrity reports `ok`.

## Practical limits of this evidence

These tests exercise calculation primitives, business operations, HTTP authorization/workflows, persistence and backup restoration. They do **not** establish legal compliance, production security certification, performance at company scale, high availability, a complete holiday/exception legal calendar, real external email delivery, WPS/bank/POS/Qiwa/Mudad/GOSI integration, or company approval of payroll wage bases and work regulations.

The HTTP workflows leave unreviewed payroll finalization blocked. Controlled business tests temporarily enable the deployment review flag with fictional policies and evidence references to exercise the reviewed branch, then restore the environment. This proves code behavior under test fixtures, not qualified approval of company wage bases. The tests also show that the flag alone cannot finalize an incomplete worksheet. Reviewed inputs preserve exact earnings, unpaid-time/sick-pay adjustments, additions, separate employer costs and the locked snapshot; repeated manual settlement records only one posting. Recording settlement does not transfer wages.

The privacy tests record and close a fictional rights request with a resolution/reference; they confirm that closure does not silently erase or alter the employee. The processing register records administrative decisions and does not itself establish a lawful basis or approve a statutory retention period.

Automated reminder tests invoke the server job explicitly with background timers disabled; they verify deduplication, threshold and renewal behavior, not operating-system service uptime or unattended production scheduling.

UI interaction, keyboard/accessibility, mobile layouts and actual Arabic/English rendered PDF inspection are separate checks. This report makes no claim that those checks passed; consult the progress/handover document for their observed status. Legal source verification and unresolved policy decisions are recorded in `docs/legal-register.md` and `docs/policy-schema.md`.
