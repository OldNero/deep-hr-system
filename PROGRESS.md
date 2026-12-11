# Deep HR System — implementation and acceptance register

**Release:** local development/pilot release, 0.1.0  
**Status date:** 9 November 2026, Asia/Riyadh
**Product:** Deep HR System / نظام ديب للموارد البشرية
**Company:** configured per installation during owner enrollment; the repository ships neutral placeholders only

The repository contains a working private browser application with a persistent database and server-side workflows. It is substantially more than a visual prototype. **The complete production acceptance brief is not yet satisfied.** This register separates working and tested capabilities from unfinished automation, unverified interface paths and decisions that require the company or a qualified reviewer.

The real-company workspace starts empty and requires owner enrollment. No permanent administrator password, company registration number, signatory, real employee or external integration credential has been invented. Demonstration records are fictional, added only by an explicit action and marked as demonstration. Use a separate database for actual company records; do not turn a demonstration database into the live personnel register.

## Reading the status

| Label | Meaning |
| --- | --- |
| **Tested core** | Implemented and exercised by an automated calculation, business, HTTP, persistence or restore test. This does not establish that every screen or legal exception has been accepted. |
| **Implemented; UI acceptance pending** | Server and/or interface source exists, but the complete browser workflow has not been independently confirmed in the release evidence. |
| **Partial** | A useful working subset exists; specific requirements remain unfinished. |
| **External review/configuration** | The remaining step needs approved company policy, qualified legal/privacy review, deployment configuration or a real service account. Software does not supply that approval. |
| **Unfinished** | The requested capability is not currently implemented as an operational workflow. |

The final complete test count and observed browser QA results belong in the release-evidence section below and in [docs/test-results.md](docs/test-results.md). A screen containing a button, an API accepting an optional field, or a design described in [docs/policy-schema.md](docs/policy-schema.md) is not by itself evidence that the whole requirement is complete.

## Part 0 — master requirements

| Requirement | Status and practical boundary |
| --- | --- |
| Persistent employee register and administrator-created columns | **Tested core.** Employees, assignments, salary history, custom-field definitions and values persist in SQLite. Stable keys, typed values, duplicate employee/identity protection, archival and optimistic edit conflicts are covered. Advanced named table-view/column configuration and field-type conversion migrations remain partial. |
| Contracts, identification documents and expiry tracking | **Tested core / partial.** Separate contracts and documents, optional expiry, protected attachments, retained record versions, employee identity/passport/permit/health expiry fields and expiry reminders exist. The full range of contract renewal/notice administration and every optional employee-document field still needs company acceptance. |
| Shifts, attendance, absence, lateness and early departure | **Tested core / partial.** Effective date ranges, recurring assignments, 1–8 week rotations, overnight/split segments, schedule snapshots, raw-versus-adjusted lateness, missing-punch exceptions, corrections and repeat-safe recalculation exist. Holiday calendars, statutory working-time exceptions, Ramadan applicability, rounding alternatives and approved overtime are not a complete policy engine. |
| Annual and sick leave | **Tested core / partial.** Requests, approval/rejection/cancellation, overlap prevention, annual usage/reversal/opening ledger, exact projected entitlement accrual, five-year transition and anchored sick pay bands exist. Automatic annual carryover/settlement, a materialized earnings ledger, more favorable benefit policies and the other statutory leave calculations remain unfinished. |
| Salary advances, repayments, deductions and payroll reconciliation | **Tested core / partial.** Separate approval/disbursement, actual direct repayments, partial reversals, installment rescheduling, exact statements, deduction review/posting/reversal controls and a manually reviewed payroll worksheet exist. No guessed daily divisor is used. Full policy-driven automatic proration, sick-pay amounts and other payroll adjustments are unfinished. Posting/finalization is blocked by default. |
| Cash/till shortages — عجز الصندوق | **Tested core.** Expected/count cash, shortage/overage, register/business date, optional employees, investigation transitions and evidence references are separate from deductions. A shortage creates no automatic employee liability. The legal basis and procedure for any recovery require separate review. |
| Form builder and employee autofill | **Tested core / partial.** Draft library, standard/custom variables, safe formatted text, employee/event preview, missing-variable checks, company wording approval, unique issuance references and frozen issued snapshots exist. Twenty-two Arabic/English starters are drafts. A four-page fictional bilingual PDF sample has been rendered and inspected. The editor is a limited safe layout editor, not a complete free-position document designer. |
| Contract, iqama and configurable expiry reminders | **Tested core / partial.** Configurable administrative thresholds, due-today/overdue, selected custom dates, separate contractual action dates, recipients, acknowledgement/snooze/resolution and deduplication exist. In-app only. Real email delivery, retry attempts against a provider and formal escalation remain unfinished. |
| Excel/CSV import with mapping/validation/preview | **Tested core / partial.** CSV/XLSX employee staging, worksheet/header choices, mapping, typed validation, duplicate detection, field changes and transactional commit are implemented. Saved mappings and guarded rollback are implemented; their final UI path requires release QA. Large-import background processing and separate financial/leave opening-balance import wizards are unfinished. |
| Dashboard, reports, administration, backups and audit | **Tested core / partial.** Database-derived dashboard, scoped reports, accounts, company settings, append-only audit, encrypted backup and isolated restore exist. Dashboard/report breadth and all scoped totals have not been exhaustively reconciled for every filter. Production supervision, hosting, off-device backup retention and monitoring remain external deployment work. |
| Arabic first; English; full text direction and language preservation | **Tested core / UI acceptance pending.** Arabic RTL and English LTR shell/forms, bilingual names, local Arabic font and controlled form state are implemented, and every fixed interface string now resolves through the keyed bilingual catalogs in `web/src/i18n`, guarded by `web/test/i18n-catalog.test.mjs`; browser passes covered login, owner enrollment and all navigation entries in both directions. Copy that depends on runtime data (stored names, field labels coming from the API) and some administrative/source metadata still carry server-side English or Arabic, and complete keyboard/mixed-text review needs final acceptance. |
| Riyadh time, explicit calendars, exact money | **Tested core.** Date-only values and timestamp values are separate; displayed operational dates use Riyadh time. Gregorian/Umm al-Qura conversion is explicit and original date metadata is preserved for supported entry/import paths. Money is integer halalas; leave accrual exposes exact rational inputs and integer milli-days. Historical and out-of-range calendar conventions still require policy review. |
| Employees separate from login users; two business roles | **Tested core.** An employee needs no account. Administrator and Viewer are the implemented login roles. There is no employee self-service or manager role. |
| Server-enforced field/module/branch access and separate output grants | **Tested core.** Direct viewer writes fail. Salary, identity, bank, medical, attachments, reports, exports and printing are separately checked, including template events and frozen documents. Viewer dashboard aggregates are conservatively withheld rather than exposing unrestricted company totals. A full authorized viewer analytics experience remains partial. |
| Product branding and restrained red/black/white palette | **Implemented.** `web/public/logo.png` is a typographic mark generated by `scripts/make-logo.mjs` in the existing palette; it replaced the customer artwork at the 10 November rebrand. A general company-logo upload/replacement workflow is not part of the completed setup experience. |
| Private production-ready operation | **External review/configuration / partial.** Local operation binds to loopback. There is no public deployment. Production HTTPS, approved hosting/transfer arrangements, current runtime patching, OS permissions, service supervision, provider configuration and owner/legal acceptance remain required. |

## Architecture, migration and scale decision

The supplied project folder contained only the build brief. The implementation uses **Node 24, React 19, TypeScript and Vite**, Node's SQLite driver, ExcelJS, and installed Edge/Chromium for server-generated PDF. Dependency versions are pinned in `package-lock.json`. The installed Node 24.20.0 was used for local verification; the dated runtime register identifies a newer supported Node 24 security patch. Updating the host is a deployment task. Node's SQLite API is currently release-candidate stability; upgrades need regression testing.

SQLite was selected to deliver persistent local operation without requiring a paid service or a separately installed database server. The database uses WAL, foreign keys, unique indexes, immediate transactions, optimistic versions and immutable ledger/history protections. Domain entities have separate tables; much of their versioned detail is stored in validated JSON payloads. This is a **single application server** architecture, not a multi-replica deployment or a completed PostgreSQL implementation.

The provisional planning envelope is one company, roughly 2,000 employees, several administrators and up to approximately 100 simultaneous directory reads. **These are design assumptions, not measured capacity or a service guarantee.** No representative company-scale load test has been completed. Large imports, PDF rendering and encrypted archives currently run in-process. Use a local fixed disk for the database; do not open SQLite directly from multiple workstations or use a network share as its database location.

PostgreSQL remains a future scaling choice for sustained concurrent writes/multiple servers. That migration is **not delivered**: it needs explicit schema/data conversion, locking/idempotency tests, migration rehearsals and a deployment plan. Local encrypted files are used instead of a hosted object-storage service.

`server/db.mjs`, `server/schema.sql` and the privacy initialization create the idempotent initial schema; the schema register records version 1. Fresh installation is documented in [README.md](README.md). Before upgrading existing records, take an encrypted backup, restore to an isolated target, run the upgrade/tests there, then follow the rollback procedure in [docs/deployment.md](docs/deployment.md). Future schema changes need explicit versioned migrations. No production upgrade/rollback rehearsal against real company records has occurred.

## Part 1 — Saudi rules and company policy

| Item | Status |
| --- | --- |
| Dated official legal register with sources/articles/review status | **Tested/researched baseline.** [docs/legal-register.md](docs/legal-register.md) records HRSD law/regulations/amendment guidance, PDPL guidance, verification date and unresolved applicability. It does not represent company approval. |
| Annual 21/30 service threshold | **Tested core.** Exact five-year boundary and leap-year accrual examples are covered. Actual Gregorian-year accrual is provisional company accounting; benefits, scheduling, carryover and settlement are not fully implemented. |
| Sick 30 full / 60 at 75% / 30 unpaid | **Tested core.** Day-band allocation uses the first sick-leave year, continues across January and preserves approved breakdowns. Financial wage amounts still require reviewed inputs. Backdated requests that would silently alter later approved bands are blocked for review. |
| Standard/Ramadan hours and exceptions | **Partial / external review.** Baselines are registered. No complete employee applicability, Ramadan, holiday or exception engine is claimed, and religion is not inferred from a name or nationality. |
| Actual deduction categories and independent ceilings | **Tested core / external review.** Loan and ordinary aggregate ceilings and conditional damage ceiling primitives exist. A current reviewed wages-due basis is required for posting; company/source/evidence applicability remains essential. Unverified categories do not gain a generic override. |
| Disciplinary process and shortage recovery | **Partial / external review.** Investigation/notice/basis references and separated case states exist. The complete approved penalties schedule, statutory deadlines and objection workflow are not implemented. Attendance events do not issue sanctions or deductions. |
| Effective-dated policy schema and breakdowns | **Partial.** Policy records, history, source fingerprints and frozen payroll/issued snapshots exist. The broader schema in [docs/policy-schema.md](docs/policy-schema.md) is a production design contract; all branch-specific policy families, approvals, overlapping-version controls and automatic application are not complete. |
| PDPL purposes and rights requests | **Tested core / external review.** Administrator-only processing-purpose and access/correction/deletion/restriction-request registers, version conflicts, approval/closure evidence and audit exist. A closed deletion request does not erase data. Actual lawful deletion, legal holds, retention enforcement and controller approval remain organizational/implementation work. |

## Part 2 — foundation, security and setup

Implemented: owner-first enrollment, closed public registration after setup, company/initial branch and language, login/logout, scrypt password hashing, expiring hashed opaque sessions, origin checks, login/reset rate limiting, expiring one-time reset tokens, account activation/deactivation, last-active-administrator protection and TOTP MFA enrollment/verification. Employees are independent from login users. Company registration/contact/address/signatory values remain owner inputs.

Core authorization is enforced on the server for business reads/writes, direct IDs, related template events, attachments and report outputs. Ordinary application users cannot edit/delete audit events, financial ledger entries, leave ledger entries or historical versions. Audit entries include an actor/time/record/action/reason and a hash chain; sensitive content is reduced before logging. This is application-level protection, not a claim that a privileged operating-system/database administrator cannot alter files.

Protected uploads are encrypted with AES-256-GCM outside the public web directory; requests enforce authentication, permissions, basic type signatures and a 5 MB limit. There is no malware-scanning service, hosted storage account or externally issued short-lived object URL integration. Browser/API permission checks control each download. Production HTTPS/secure-cookie mode and disk/access controls are documented but not deployed.

Still partial: the first-run wizard does not finish every policy/provider decision; administrator-generated reset tokens need secure manual delivery; recovery/incident procedures need owner rehearsal; production secrets, monitoring, service uptime and organizational security review remain outstanding.

## Part 3 — employees, custom fields and documents

The directory/profile includes separate Arabic/English names, stable ID/Iqama number, branch/department/job, employment dates/status, contact/nationality/address, identity/passport/permit/health expiry fields, basic salary/allowances, IBAN, emergency contact, notes and protected photo/file references where granted. Salary/assignment edits require an effective date. Salary/employment history and immutable record versions preserve prior values; separate contract records can retain predecessors. Indefinite contracts do not require a fictional expiry.

Custom-field creation supports text, multiline, number, money, date, yes/no, dropdown, multi-select and attachment references, bilingual labels, basic validation/requiredness and classification. Values are available to forms, directory columns, supported filters, imports, exports and template variables. Archiving retains values and labels. Duplicate keys and unsafe key/type edits are rejected. Tests cover typed values, archived history, field permissions and opening an older record after definition changes.

Remaining: arbitrary saved named table layouts/column permissions are not a complete feature; richer validators/defaults and safe data-type conversion migration tools are incomplete; photo capture/upload selection and every optional contract/employment field need UI acceptance; salary components are not a full configurable component ledger; reporting-contact/prior-employment structures are not fully developed. The profile provides module tabs/history, but the complete requested profile-to-related-record workflow needs browser acceptance.

## Part 4 — employee import

CSV UTF-8 and XLSX are supported, with 5 MB, 100-column and 5,000-row limits. Legacy XLS is not supported. Worksheet/header choice, Arabic/English auto-mapping, explicit mapping, stable-code/validated-identity matching, duplicates within/across records, create/update previews, field changes, custom typed values, retained blank values and row-level errors are implemented. Formula/error cells are reported, never executed; exported CSV text is escaped against formula injection.

Tests cover leading-zero identifiers, Arabic digits, explicit Gregorian/Hijri metadata, ambiguous-date rejection, Excel 1900/1904 serial conventions, invalid fake leap day, formulas even in unmapped columns, required/custom values, merges and commit retries. Commits are transactional; stale employee versions block overwrites. Saved mappings are persisted. Guarded rollback archives newly imported unused employees or restores eligible earlier values, and rejects changed/dependent records rather than deleting their history.

The import UI includes saved-mapping and rollback paths in the current source; complete mouse/keyboard acceptance of those newest paths is pending final QA. A bilingual-header fictional CSV example is supplied at `examples/employee-import.csv`; dedicated XLSX sample/template files and an inline create-custom-field step need completion. There are no large-import worker jobs, attendance-file commit wizard, advance-opening import or historical finance-ledger import. A traceable annual opening balance can be entered separately in the employee workflow/API.

## Part 5 — schedules, attendance and leave

Assignments support weekday sets, start/end dates and anchored week rotations. Split and overnight schedules retain their designated work date and frozen shift version. Overlapping assignment times are rejected. Recalculation creates expected staff summaries even when no punch exists, preserves raw events/corrections, uses reasons for corrections, avoids duplicate summaries and skips locked payroll periods. Before a shift closes, missing punches are scheduled/awaiting/in-progress rather than automatically full-day absence. Approved leave is shown separately; punches during leave raise a conflict. Nothing automatically creates a financial penalty.

Annual approvals charge a distinct immutable usage ledger; repeated approval/cancellation does not duplicate charges/reversals. Overlapping approved leave and insufficient projected balances are rejected. An as-of opening replaces historical projected accrual rather than adding it twice, with retry/conflicting-reference protection. Sick bands retain a first-episode anchor instead of a 1 January reset. The service can split an episode at its sick-year boundary, but the complete range of anniversary, medical evidence and annual/sick overlap policy cases still needs acceptance.

Remaining: materialized earned-entitlement/carryover/adjustment ledger automation; automatic annual settlement/payment; configured more favorable leave benefits; complete other statutory leave types; actual return-to-work completion flow; approved holiday/rest-day/scheduled-day counting; attendance import/device adapter implementation; break deduction, rounding and approved overtime policy coverage. A shift's single `breakMinutes` preference is not a complete paid/unpaid break calculator; use explicit split segments for tested gap exclusion. No biometric integration is displayed as working.

## Part 6 — advances, deductions, cash shortages and payroll

**Advances:** approval is separate from actual disbursement. Direct repayments require unique references and cannot exceed outstanding principal. Advisory installment rescheduling must sum exactly to the current balance and retains earlier plans. Scheduling posts no recovery. Full/partial direct repayment reversals create linked immutable entries; duplicate reversals do not post twice and over-reversal is blocked. Statements reconcile loan-ledger effects with stored balances. A changed repayment balance flags the old installment schedule for review.

**Deductions:** draft/review/approval/posting/dispute/cancellation/reversal are separate from event recording. Posting checks the actual category, required references, source uniqueness, loan outstanding, reviewed wages due after pay adjustments, independent category limits and aggregate limit. Locked periods require controlled linked corrections. The ordinary loan/damage/authorized-category path is implemented; the full disciplinary fine accounting/process and every lawful exception are unfinished.

**Cash shortages:** the counted-minus-expected variance separately supports shortage and overage. Cases can have several employees or none. Investigation, reconciliation, company loss and proposed recovery do not automatically create debt. Proposed recovery requires separate lawful basis/investigation/notice records; deduction posting is an additional controlled operation. Actual recovery totals must be reconciled to real posted/settled source transactions before any wider production financial dashboard is accepted.

**Payroll:** each line starts from the effective salary (basic + allowances, or the recorded total salary), adds overtime only when enabled in Settings → Payroll plus any per-line bonus, and deducts absence days, unpaid leave, late minutes, sick-pay bands, approved disciplinary violations, other authorized deductions, advance installments and the GOSI employee share. Attendance supplies the absent-day and late-minute tallies; late time is shown in hours and minutes. An administrator can add or change a line bonus with a reason; no policy, rule or evidence reference is required for payroll calculation. Payroll periods follow a cycle configured in Settings → Payroll: with a start day of 21, 21 October through 20 November is the November payroll, and the attendance, leave and salary bases as well as the lock checks follow that cycle instead of the calendar month. The attendance calendar, its monthly summary and the late/absence totals group by that same start and end date. Overtime is not paid by default: extra minutes worked beyond the schedule stay on the attendance record, but they only add to wages due after an administrator switches on "Pay overtime" in Settings → Payroll. Wages due are calculated in integer halalas. Validation/approval/lock/settlement are distinct. Separately approved deductions must be posted before locking, limits must be valid and the net cannot be negative. Lock snapshots and unique per-line preparation/settlement references preserve history and retry safety. Settlement records external evidence; it does not transfer wages.

Payroll finalization no longer depends on `HR_FINANCIAL_RULES_REVIEWED`; that deployment switch still gates deduction posting. **Advanced final-pay (end-of-service), per-employee rule overrides and country-specific contribution variations are unfinished.** A local Al Rajhi WPS-format salary file (`.sif`) can be generated from a **locked** payroll for the company to review and upload; no live bank, Mudad, Qiwa, GOSI, POS or wage-transfer integration exists. Not every reopen/correction combination has been accepted end to end.

## Part 7 — templates, autofill and output

The application seeds eleven Arabic drafts and eleven English counterparts. Wording must be approved before official issuance. The safe editor/rendering vocabulary supports text, headings, emphasis, simple tables, page breaks and manual signature areas, with A4 company-branded headers/footers. Raw HTML/scripts are escaped. Stable standard/custom variables are filled from permitted employee/event data; unsupported/missing variables are reported before issuance. Company forms that ship with an official Word file print that file by default; a per-template **Print this form from** choice lets an administrator switch the same form to the approved template content instead, so edited wording and tables appear in the preview, the printed page and the issued copy (no Word sheet is frozen in that mode).

Viewer preview checks employee/event module and branch scope, financial variables including plural event names, classified identity/bank/medical/document data and combinations of required grants. Issued records retain those permissions, a unique reference, template version and frozen source snapshot. Later salary/template edits do not rewrite the original document. HTML/PDF output requires the appropriate print/download grants.

`examples/rendered/bilingual-sample.pdf`, its HTML and four PNG page renders provide fictional Arabic/English multi-page evidence. The four-page sample was visually inspected; final specific observations are recorded with release QA. The result is evidence for this sample, not every future user template. There is no certified digital signature, DOCX export, full drag-and-drop layout designer, batch official issuance workflow or complete controlled cancellation/reissue interface. The printed fields/signature lines do not certify legal execution.

## Part 8 — reminders and scheduled jobs

Server jobs run while the Node process is running, independently of an open browser. Expiry rules accept configurable administrative thresholds (default 90/60/30/14/7/1/0), supported document types, selected custom date fields and active administrator recipients. Each notification names the employee, the tracked document or deadline and the remaining days; the reminder rules panel edits the first lead day, additional reminder days, monitored types and recipients. The same panel sets the notification order (nearest due date by default, urgency, newest, oldest or employee name) for the notifications list. Contract notice dates are derived only from an explicitly recorded `noticeDays` contract term and remain separate from expiry; the software does not invent a statutory notice period. Indefinite contracts generate no fictional end-date reminder.

Notification keys include source/date, rule version, threshold, recipient and channel. Retry is deduplicated; superseded thresholds/rules and renewed sources close stale alerts while retaining history. Acknowledgement is not renewal; snooze needs a reason and reopens when due. Due-today/overdue and catch-up to the currently relevant threshold are tested. Job health records successful/failed runs. The same job recalculates yesterday/today attendance; larger historical attendance ranges are explicitly recalculated.

There is no real email/SMS/WhatsApp adapter, provider test delivery, provider-attempt retry queue or full escalation workflow. Operating-system scheduler/service downtime, prolonged outages and external delivery failure have not been operationally rehearsed. The application process must be supervised in production.

## Part 9 — dashboard and reports

Dashboard values come from database records: active headcount, branch counts, joiners/departures, assigned/eligible staff, presence/leave/absence/lateness, exceptions, pending approvals, expiry actions, advances, deductions and cash discrepancies. Attendance uses unique scheduled eligible employees, explicitly excludes approved leave from its denominator and does not use total headcount accidentally. Absence waits until all assigned segments close. People, incidents, minutes, approved/posting state and shortage/recovery concepts remain separate.

Directory, attendance, leave, advance, deduction, shortage, payroll, expiry and audit report routes produce permission-filtered CSV and printable HTML/PDF, with company identity, filters, date and language. Server filters cover month, branch, selected IDs, search and supported custom values. Custom headers and archived values are retained. Download/print rights are independent of viewing. The readable UI provides record details and drill-down paths; some reports and newest detail paths require final browser acceptance.

Remaining: arbitrary saved report definitions, a full report designer, all requested department/nationality/job/leave-band visualizations, robust larger-data performance, complete salary/medical-authorized viewer totals, exhaustive reconciliation of every filtered dashboard metric and specialized employee payroll statements. Printable report tables deliberately select a narrow subset of columns; CSV carries the wider permitted fields. No sales/profit/company financial performance is invented.

## Part 10 — verification, deployment and handover

| Required acceptance scenario | Evidence/status |
| --- | --- |
| 1. Owner setup, login/reset and viewer creation | **Tested core:** HTTP security suite; TOTP, session revocation and last-active-admin safeguards included. Secure reset-token delivery and owner recovery rehearsal remain operational steps. |
| 2. Employee, effective salary/contracts and custom fields | **Tested core / partial:** business/HTTP field, salary history, conflict and archive tests. Every contract renewal/optional profile path is not fully accepted. |
| 3. Mixed Arabic/English import, duplicates, correction and repeat safety | **Tested core / UI acceptance pending:** parser and HTTP tests; guarded rollback/saved mappings newest UI needs final QA. |
| 4. Overnight/split attendance, missing punches, corrections and recalculation | **Tested core:** pure/business/HTTP tests, frozen assignment snapshots and locked-period skip. No device integration. |
| 5. Annual threshold, overlap, cancellation and opening balances | **Tested core:** threshold and ledger tests. Automatic carryover/settlement remains unfinished. |
| 6. Sick band boundaries and year crossing January | **Tested core:** prior-usage bands, December-to-January integration, no January reset. Full operational anniversary/medical-policy matrix remains review work. |
| 7. Advance disbursement/installments/direct repayment/reversal | **Tested core:** exact balances, advisory schedules, partial reversals, conflicting/idempotent references and statements. No automatic installment wage recovery. |
| 8. Category/aggregate deduction ceilings | **Tested core:** pure ceilings and reduced reviewed-wages integration; actual company applicability requires qualified approval. |
| 9. Cash shortage with no automatic liability | **Tested core:** case and finance tests. Real investigation/legal recovery procedure is not supplied by a software test. |
| 10. Payroll locks, retries and linked corrections | **Tested core / partial:** manually reviewed worksheet, freeze, unique preparation/settlement references and default gate. Full automated payroll and all concurrent/reopen correction combinations remain incomplete. |
| 11. Arabic template/autofill/frozen records and actual PDF | **Tested core / sampled visual evidence:** issuance/permission tests plus four-page fictional PDF renders. Full template designer and all future layout variants are not certified. |
| 12. Reminder thresholds, notice dates, retry/renewal/downtime | **Tested core / partial:** deterministic job invocations cover thresholds, current-threshold catch-up, renewal and no duplicates. Production uptime/provider outage rehearsal is outstanding. |
| 13. Viewer writes and restricted IDs/files/reports/dashboard data | **Tested core:** direct HTTP permission and output regressions. Conservative viewer aggregates are withheld. Independent production security/accessibility review remains outstanding. |
| 14. Riyadh boundaries, calendars, exact money and persistence | **Tested core:** pure calculations, overnight/date cases and close/reopen persistence evidence. Exhaustive historic calendar/year exceptions are not claimed. |
| 15. Encrypted backup and isolated restore with jobs disabled | **Tested core:** snapshot/restore integrity, file/key decryption, tamper/wrong-password rejection, untouched source, revoked restored sessions/reset tokens and disabled restored jobs. Off-device operational recovery rehearsal still required. |

Deployment instructions and an environment template without credentials are supplied. Source, lockfile, initial schema, fictional examples, guides, legal register and backup/restore utilities are included. The private service is not deployed to an approved production host. HTTPS, supervisor, current runtime patch, monitoring/alerts, approved Saudi hosting/transfer arrangements and real provider credentials remain outstanding. No service has been purchased and no real company information has been made public.

Encrypted backups run daily only when `BACKUP_PASSWORD` is configured and the application process is online; failed attempts are retried after an hour. A manual encrypted backup command is also available. Restoration is restricted to a new isolated target and disables jobs/revokes sessions. Off-device replication and automated retention pruning are not implemented. Proposed RPO 24 hours, RTO 4 hours and daily/monthly retention windows require owner approval and real rehearsal; they are not agreed guarantees or statutory retention periods. Annual backup retention is not an implemented scheduler feature.

## Reproducing the completed core workflows

Use fictional records in a separate database. Start with the instructions in [README.md](README.md); do not enable the financial release flag on actual company data merely to exercise a button.

| Phase | Practical verification |
| --- | --- |
| 1 | Read the dated legal/policy registers and run the pure calculation tests; confirm unresolved rows remain marked and no company-specific approval has been invented. |
| 2 | Enroll an owner, log out/in, create a restricted viewer and attempt a direct write/download; use the security suite for the server-denial, reset and MFA cases. |
| 3 | Create an employee, add a bilingual custom date field, fill/filter/export it, change salary with an effective date, then archive the field and inspect retained history. |
| 4 | Map `examples/employee-import.csv`, add an invalid/duplicate row, inspect row errors and field changes, commit valid rows and retry; exercise saved mapping/rollback only after reviewing the dependency guards. |
| 5 | Assign an overnight or split shift, recalculate before/after closure, correct a punch with a reason, approve/cancel annual leave and inspect its ledger. The business tests cover these cases without issuing deductions. |
| 6 | Approve/disburse an advance, repay part, reschedule only the outstanding amount and reverse a portion with a unique reference. Inspect the statement. Add reviewed payroll inputs and verify the default legal release gate still blocks finalization. |
| 7 | Edit and approve draft wording, insert permitted employee/custom/event variables, preview missing values, issue, change the employee/template and compare the frozen issued record; inspect the supplied four-page PDF. |
| 8 | Set an expiry/custom date and threshold rule, run the administrator job twice, inspect deduplication, renew the source and confirm old alerts resolve. Acknowledgement alone must not renew it. |
| 9 | Drill into an admin dashboard value and compare its permitted source records/report. Repeat a branch/selected-row/custom-field report export using a restricted viewer with deliberate output grants. |
| 10 | Run the complete test/build checks; configure an encrypted fictional backup, restore only into a new target and confirm integrity, file/key recovery, revoked restored sessions and disabled jobs. |

These steps describe verification routes; only cases explicitly recorded in automated/visual evidence are marked tested. A suggested manual step is not a claim that it has already been performed.

## Initial release evidence — 7 November 2026

- **Targeted domain verification:** the most recent isolated run of `test/business.test.mjs` passed 20 tests, including the final advisory-installment/reversal, manually reviewed payroll and adjusted-wages ceiling cases. Pure calculation coverage includes nine tests. These are bounded results, not a substitute for the final complete suite.
- **Complete suite:** `npm test` completed after the scoped dependency security patch with **68/68 passing**, zero failures/skips and exit code0 (8744.1892ms). See [docs/test-results.md](docs/test-results.md). The actual ExcelJS conditional-formatting XLSX round trip passed. The npm registry audit reported zero vulnerabilities for the final lockfile; see [docs/dependency-audit.md](docs/dependency-audit.md).
- **Build/type checks:** `npm run build` and `npx tsc --noEmit` completed successfully. Final interface assets are `index-BqKfI8rY.js` and `index-CS3v3gXX.css`.
- **Browser QA:** sampled checks passed for Arabic/English layout, unsaved form language preservation, employee creation/refresh persistence, bilingual custom date creation, explicit Hijri conversion, directory search and all main screen navigation without console errors. The tested390px phone layouts in both directions have no document-level horizontal overflow after correction; tables scroll within their own containers. Owner enrollment was left unsubmitted in the real empty database. Full manual import/finance/viewer flows remain separately covered by HTTP/domain tests rather than claimed as complete GUI acceptance. See [docs/visual-qa.md](docs/visual-qa.md).
- **PDF evidence:** `examples/rendered/bilingual-sample.pdf` and four page PNGs are fictional and visually inspected. All four final PNGs were inspected: Arabic shaping, mixed text, RTL bilingual table, intact paragraphs, page counters and signature space were legible without observed clipping, overlap or missing glyphs.
- **Backup evidence:** automated fictional restore artifacts are isolated beneath `test-output/`; use the test-results register for the successful run and exact assertions. No live mail/jobs are enabled in restored tests.

## Remaining production acceptance work

1. Obtain and record the company's approved work regulations, purpose-specific wage bases, benefits, leave counting/carryover, disciplinary process, template wording and qualified Saudi legal applicability review. Reverify official rules at deployment; no environment flag replaces this evidence.
2. Complete missing policy-driven automation: full payroll proration/sick-pay/overtime/final-pay calculations, other applicable leave entitlements, annual earned/carryover/settlement ledger jobs and the full disciplinary fine/objection workflow.
3. Finish and accept the remaining interface/workflow depth: complete optional employee/contract fields, safe custom-field conversion, batch document issuance/reissue/cancellation, attendance import and dedicated opening-balance imports. Richer saved table views are delivered: each user can name up to 20 filter/search/sort/column snapshots per table and re-apply or delete them from the toolbar on the employees section and every `ResourceTable` page (Arabic/English, stored per account).
4. Add robust queued large-file/import/PDF work and load test representative company data. Validate performance/concurrency before increasing the single-server planning envelope or designing PostgreSQL migration.
5. Approve PDPL purposes, lawful bases, notices, controller/processor responsibilities, legal holds, retention and deletion execution, incident procedures, hosting region and cross-border/back-up arrangements. The registers track decisions; they do not automatically enforce the full retention lifecycle.
6. Remote deployment is deferred by the owner's decision to keep the system local for now. For any future production host, configure HTTPS, secrets, disk/OS controls, service supervision and monitoring. Select and implement a real mail provider only if authorized; verify actual test delivery/retry before claiming email reminders or reset delivery.
7. Agree recovery objectives and retention, copy encrypted archives to an approved independent location, rehearse owner access/recovery and restoration, then complete keyboard/mobile/accessibility/translation and report-total acceptance with the owner.

The application may be reviewed locally with fictional records now. Production completion is reached only after the remaining acceptance work and required external approvals are actually finished.

## Local handover

The private application is available at `http://127.0.0.1:4310`. The company database was left unenrolled at the initial handover and has since been enrolled by the owner. Use `Start-HR.cmd` to restart the application later. The original archive `Deep-HR-System-Source-0.1.0.zip` excludes live databases, private storage, keys, test output and installed dependencies; it predates the debugging changes below. On 7 November 2026 the owner selected **keep it local for now**; remote hosting is deferred. Approved company policies and retention decisions remain outstanding. No remote deployment or service purchase was performed.

## Main-workflow debugging pass — 7 November 2026

The user requested checks of the main workflows first. The expanded suite passed **95/95** tests with zero failures, skips or cancellations; TypeScript and the production build passed. The regular test command includes frontend workflow helpers. Corrections cover import mappings/review/rollback, attendance validation and overnight editing, payroll locks and review invalidation, salary history, session caches, permissions, reset-link revocation, setup tokens and recovery keys. The local app was restarted and its health/current build verified. See [docs/debug-results.md](docs/debug-results.md) for exact evidence and bounded browser observations.

Debugging used fictional in-memory databases or isolated `test-output/` workspaces. The enrolled company workspace was not used for business or account changes. The preview launcher now separates its uploads, key and backups from the company workspace. These fixes remain local and were not pushed to GitHub during this pass. Existing production acceptance requirements above remain outstanding.

## Company workbook and forms — 7 November 2026

The owner supplied the employee workbook and four blank Word forms. Four source-based drafts and 19 optional classified source-reference fields are installed locally, with one-off form answers, frozen letterhead/layout/input snapshots, identity-safe import preparation and company attendance reporting from the 21st through the 20th. Existing edited/archived definitions are preserved. Source financial formulas do not activate wage rules, deductions or leave openings.

The owner chose to keep employee import prepared for review. Private source snapshots, CSVs, quality/provenance reports and rendered examples stay under ignored `test-output/`; no real employee rows were imported and source documents/sheet were unchanged. At that point, the complete suite passed **124/124** and all six derived PDF pages were visually inspected. Reference-only dates cannot trigger reminders, and incompatible source-field semantics block import previews. The later 9 November debugging pass is recorded below. The restarted local app is healthy and its employee count is preserved. See [docs/company-source-adaptation.md](docs/company-source-adaptation.md). No upload or push was performed.

## Attendance channels — 8 November 2026

Company shift presets now cover HQ 10:00–18:00 (ZKTeco, 15-minute allowance; full lateness after threshold), المعمل 02:00–14:00 and branches 16:00–04:00 next day (manual WhatsApp reports). Explicit employee/workday assignment remains required. Unreported manual days stay pending and do not count as absent or reduce attendance rates. Daily CSV/XLSX reports support preview, column mapping, exact device/employee matching, locked-period protection and retry-safe commit. No live device/chat connection or automatic wage deduction is claimed. At that point the suite passed **132/132**. See [docs/attendance-channels.md](docs/attendance-channels.md). No live attendance files were imported, and changes remain local.

## Comprehensive debugging pass — 9 November 2026

The full suite passed **143/143** with no failures, skips or cancellations. The production build, strict TypeScript check, server syntax checks and whitespace checks passed. The app also started against a separate ignored test database: `/api/health` reported healthy, `/api/status` correctly required owner setup, and the built home page returned HTTP 200. The Vite development proxy now passes the local-origin CSRF check for setup, while unrelated origins remain blocked. Scheduled jobs were disabled in automated checks. The enrolled company database and employee data were not used for those checks.

This pass fixed an identity-match import edge case that could replace an employee's existing number; the preview now retains the stored number and warns when the source differs. HRSD-normalized titles now resolve to existing occupation records instead of producing phantom update proposals. The import screen explains and disables submission of a workbook already committed. The bulk-archive endpoint now locks before checking the confirmed employee count, and a regression case verifies the phrase, stale-count rejection, audit event and retained contract. Import test fixtures now include the identity numbers required by the default exact identity-matching requirement; a money test was corrected to recognize valid grouped amounts. Annual leave now accrues monthly from contract start, falling back to joining date. The recycle bin now hides trashed records from direct lookup and new linked operations; tests cover restore, permanent-delete confirmation, bulk employee moves and delayed removal of encrypted attachments. The reported setup 403 was traced to the Vite proxy Origin check; the development launcher now explicitly allows only its loopback Vite origins and a regression test verifies unrelated origins still fail. Strict type checking also found and resolved two frontend/config typing issues.

No signed-in browser click-through was available in this session, so visual acceptance of the dialogs and forms was not repeated. Automated checks used fictional isolated data; the real employee workbook was not imported.

## Rebrand to Deep HR System — 10 November 2026

The product was renamed from "Abu Mahal HR" to **Deep HR System / نظام ديب للموارد البشرية**, and the repository from `abu-mahal-hr` to `deep-hr-system`. Customer identity was removed from the build so it can be delivered to another company: owner enrollment captures the company name, and the committed letterhead, template, seed and PDF-verification defaults are neutral placeholders (**Sample Company / شركة تجريبية**, `info@example.com`). The sidebar company label now reads the configured company from settings instead of a hardcoded name. `web/public/logo.png` was replaced with a typographic mark generated by `scripts/make-logo.mjs`, so the customer artwork is no longer shipped.

Persisted identifiers were deliberately retained so existing installations keep working: the backup container magic `AMHRBK01` and its `.amhr` extension, the `amhr_session` cookie, the `abu_mahal.*` builtin template keys, the `abu-mahal-employee-source` profile marker, and the `abu-mahal:employee-source:v1` import digest salt. New backups are named `deep-hr-*.amhr`. Browser preferences moved from `abu-mahal-*` to `deep-hr-*` localStorage keys, so a returning user's saved language, directory column and view choice reset once. Stored settings, employee rows, issued documents and existing backups are untouched.

After the change the production build and the full suite passed **143/143**, with no failures, skips or cancellations.

## Critical-function debug pass — 10 November 2026

Two end-to-end harnesses drove a real server against throwaway databases (40 + 30 assertions) covering owner enrollment, login and session handling, XLSX and CSV import with Arabic and English headers, the create **and update** import paths, branch auto-creation from a sheet, Arabic-indic digit normalisation, duplicate-file replay, optimistic edit conflicts, recycle-bin restore and purge, viewer permission enforcement, export and the audit trail. Results are recorded per item in [docs/hr-system-checklist.md](docs/hr-system-checklist.md).

Two defects were found.

**Fixed — salary change inherited a stale effective date.** `openForm` spread the stored employee record after the form defaults, so an employee's `effectiveDate` from its original import overrode today's date, and the server guard was satisfied by that inherited value. A salary edit therefore wrote a `salary_history` row backdated to the previous change's date, leaving two different salaries sharing one effective date and making "salary as of date D" ambiguous. Employee edit forms now reset the change effective date to today. The API still accepts an explicit same-date salary change from another client; choosing between rejecting that and superseding the date is a payroll-semantics decision left to the owner.

**Fixed — permanent deletion of an employee was unreachable.** Every employee creation writes one `salary_history` and one `employment_history` row, and both reference `employees(id)` without `ON DELETE`, so the implicit RESTRICT blocked the delete; the recycle bin still offered "Delete permanently" and the dialog only warned that linked records *may* block it. Purging an employee now removes that employee's own `salary_history`, `employment_history` and related `notifications` in the same transaction, while contracts, attendance, leave, advances, deductions, issued documents and the finance ledger continue to block the delete. A new test in `test/trash.test.mjs` proves both halves: a plain employee purges and leaves no history rows, and an employee with a retained document still returns 409.

The pass also confirmed that the audit trail, duplicate-identity protection and viewer write/delete/audit restrictions all behave as the register claims.

## Identity and IBAN data-quality markers — 11 November 2026

Identity numbers and IBANs now carry an advisory caution marker when they look wrong. `web/src/validation.ts` checks Saudi identity numbers (10 digits, first digit 1 for a citizen or 2 for a resident iqama, plus the tenth check digit) and Saudi IBANs (SA, 24 characters, ISO 13616 mod-97). Arabic-indic digits, spaces and dashes are normalised for the check only.

The markers are shown under the field in the employee form, beside the value in the employee profile, and in the identity column of the import preview. **They are advisory by design:** no value is blocked, rewritten, hidden or deleted, and nothing is rejected because of a marker. A wrong shape is shown in red as an error and a failed check digit as an amber warning.

Covered by `web/test/data-validation.test.mjs` (6 tests) with identities and IBANs constructed from their own check-digit rules rather than hard-coded samples. The suite stands at **150/150** and the strict type check is clean.

The write path still uses its own rules, which are narrower and weaker than the checks above: `^\d{10}$` for identity numbers and `^SA\d{22}$` for IBANs, with no check digit and no mod-97 test. As a result a legal IBAN containing a letter in the account part cannot be saved, a mistyped but well-shaped IBAN saves without complaint (the marker is the only signal), and an identity number typed in Arabic-indic digits is refused on manual entry even though the import path accepts the same digits. Changing those write rules alters what the server accepts, so it was left as an owner decision and is recorded in [docs/hr-system-checklist.md](docs/hr-system-checklist.md) under Finding 3.

## Company forms replaced with the owner's documents — 11 November 2026

The four transcribed company forms were replaced by seven forms built from the files the owner supplied: leave, permission request, violations, job tasks, advance request, absence notice and work commencement. The Arabic and English wording of each document is copied into the template, and the values that had been filled in the samples became variables, so issuing a form fills them from the employee record. A test asserts that none of the sample employees' names, identity numbers or phone numbers appears anywhere in the definitions.

Two forms gained fields the document implies but does not contain, because issuing them requires the value: the covering employee's signature, the recorded administrative decision, the approved penalty, and the national address and bank account on the commencement form. Anything else is as supplied, including wording quirks in the source documents such as the job-tasks form labelling "تاريخ المباشرة" as "Date of violation".

Originals are archived under `forms/archive/` on this machine and deliberately excluded from git, because the commencement PDF carries a real employee's identity number, phone and email. Redacted `.docx` copies (the sample employee's cells cleared, layout untouched) are served from `/forms/` and linked from each template card as "Original form". The PDF is not offered: its text cannot be removed without rewriting the file. The job-tasks sample also kept a named role's objective and duties as fields, so they are entered when the form is issued rather than shipped as content.

Existing installations are migrated: installation adds the three new keys, and `syncCompanyTemplates` refreshes only drafts that were never approved, archived or issued, leaving every owner-managed template untouched. The local database now holds all seven, and 153 tests pass.

**Fidelity boundary.** The application renders A4 HTML/PDF from its own safe table vocabulary, so these forms match the supplied documents' wording and field structure but not their exact Word layout — merged cells, column widths, spacing and fonts are approximations. A byte-identical `.docx` cannot be produced by the template engine.

### Letterhead and naming — 11 November 2026

The company forms print the company's **own** header and footer, reproduced from the supplied documents rather than invented. The header is the English name at the start edge, the round company mark centred and the Arabic name at the end edge (Arial 12 pt and 20 pt bold, with the mark at 2.25 cm). The footer is a page footer pinned to the bottom of the sheet with the address block at the left margin, `C.R5855348496` centred and `E-mail : info@abumahal.com` at the right. The mark is the exact image the documents embed (`web/public/forms/letterhead-logo.jpg`); the letterhead is frozen into each template.

Nothing of the application's own is printed inside those two blocks: the document reference, issue date and page number that earlier builds added were removed, so a test can assert that all seven forms render one byte-identical header and one byte-identical footer. The app shell keeps its Deep HR mark, so form branding and app branding stay separate. The company forms are grouped in the library under the label **Abu Mahal Forms / نماذج أبو مهل**.

Because the reference is no longer printed, a paper copy cannot be tied to its system record by eye; the reference, the frozen snapshot and the audit entry still identify it on screen. Printing the reference again would mean adding a line to the corporate footer, which is why it was left out.

### Reduced to a single form: مباشرة موظف جديد — 11 November 2026

At the owner's instruction the forms library was replaced by one form. The Templates page became **مباشرة موظف جديد / New Employee Commencement**, holding that single form with its issued copies on a second tab; the "create template" action, the library wording and the starter-draft notice were removed with it.

Deleted permanently, as requested: the six other company transcriptions (`leave_request`, `permission_request`, `violation_notice`, `job_tasks`, `advance_request`, `absence_notice`), the eleven Arabic starter drafts and the eleven English starter drafts — 28 template records. Both seeding paths were removed from the code (`seedTemplates` in `business.mjs` and `seedEnglishTemplates` in the now-deleted `starter-templates.mjs`), so a fresh installation also starts with exactly one form. No issued documents existed, so nothing lost a frozen copy; a template that is deleted now cannot be recreated by restarting the server.

The form is bilingual row by row — English label, the entered value, then the Arabic label — carrying the corporate header and footer. Two autofill variables were added to support the document's own fields: `employee.phone` and `employee.email`.

The installation holds **1** template, and 154 tests pass.

### Debug pass: applying the form — 11 November 2026

A harness (`scripts/debug-form.mjs`, 40 assertions) drove the whole path against a throwaway database: employee, preview, the approval gate, issuance, frozen snapshot, the rendered HTML and the generated PDF, plus negative and permission cases. The path itself was sound — a draft is refused with a clear message and the UI disables the button; issuing after approval produces `AM-YYYYMMDD-XXXXXXXX`, freezes the content and the letterhead, and the PDF renders with the corporate header and footer.

The real defect was in the data, not the flow. **Every one of the 80 employees in the register was blocked from this form**, so it could not be issued for anyone. The preview treated any unresolved `employee.*` variable as a blocker, and the import had no joining date for 66 and no phone or e-mail for many more. The Issue button stayed disabled with "missing required data" and no route forward.

Two corrections:

- **Optional employee fields no longer block issuance.** A missing phone, e-mail, department or job title now prints as a blank cell. The employee's name and identity number remain mandatory, so a document that cannot identify the person is still refused — a test covers both halves.
- **The commencement date is entered on the form** rather than read from the employee record, because 66 of the 80 employees have no joining date recorded and the date is the subject of this document.

After the change the form previews cleanly for **80 of 80** employees through the running server. The installed form was refreshed with the corrected definition while keeping its approved status: its printed wording is unchanged, only the value sources moved. Suite: 155/155.

### New-hire and return-from-vacation modes — 11 November 2026

The commencement form no longer requires an existing employee before it can be used. Its first question is the commencement type:

- **تعيين جديد / New hire** — a blank form. The issuer types the name, identity number, job title, the commencement date, phone, e-mail, national address and bank account. On issue, the typed identity becomes a new employee record and the document links to it. If the identity number already belongs to someone, issuance is refused and the issuer is pointed at the return flow, so a person cannot be created twice.
- **العودة من الإجازة / Returning from vacation** — the existing-employee picker appears, and choosing someone prefills the form from their record.

The form is now fully input-driven: it no longer reads any `employee.*` autofill variable, so `previewTemplate` and `variables()` learned to work with no employee at all. A test covers the blank preview, the refusal of a missing identity number, and the two modes end to end. Suite: 156/156.

Two dialog defects were fixed after the owner reported that the form could not be applied. The **Issue button still required a selected employee** — left over from when every form was tied to a person — so a blank new-hire form could never be issued; it now enables as soon as the preview has no missing values. The **"related event type" selector** was also rendered on every form although this form references no event data, which made it look like a required step; it now appears only for a template whose content actually uses an event variable.

### Advance request form, fill-and-print, and editor support — 13 November 2026

The owner supplied `نموذج سلفة شركة ابو مهل.docx` and asked for it verbatim, fillable and printable like a Word document.

`abu_mahal.advance_request` was added as a second company form, transcribed exactly: the eight employee and advance rows (employee, ID/Iqama number, job title, department, receipt date, amount in figures and words, reason, repayment schedule), then the Arabic and English undertaking paragraphs word for word, then the three signature blocks. It carries the same corporate header and footer, is bilingual row by row, is input-driven, and is approved for use.

Filling and printing: the A4 preview in the fill dialog now has a **Print** button that sends the rendered form to the browser's print dialog, so a form can be typed, checked and printed without issuing anything. Choosing an employee prefills the advance form too — the picker now appears for any form that has no new-hire/return choice, and it fills the department name and receipt date as well.

Template builder: a **Row** button inserts an empty table row at the cursor, and the A4 preview area has its own **Print** button, so these table-based forms can be adjusted and proof-printed without leaving the editor.

The installation now holds two forms. Suite: 156/156.

### Print output shows the form only — 13 November 2026

Printing from the fill dialog sent the whole dialog to the printer: the header, the amber notices, the input fields and the footer buttons surrounded the form. The print stylesheet hid a few of those elements by name but left the rest of the dialog in flow.

Printing now hides everything except the document paper and lifts that paper to the top of the sheet, so the printed page is the form alone. Verified against the running application by emulating print media on the real dialog: the only visible element is `document-paper company-form-paper`.

A missing value also used to print as a bracketed token such as `⟦input.employee_name⟧`. It now prints as an empty cell, so a partly filled form prints like a blank paper form; the missing list still appears on screen and still blocks issuance.

### Word file as the source, PDF and print from it — 13 November 2026

The owner asked for the app to stay the register while the Word file becomes the output, and supplied `سلفة.docx` with eight typed placeholders (sixteen positions, none split across runs). It is stored at `forms/word/advance-request.docx` and filled by `server/docx-fill.mjs`: placeholders are replaced inside the document XML, so the letterhead, tables, watermark, undertaking wording and signature blocks are the owner's own. A placeholder that cannot be matched fails the request by name instead of producing a half-filled document.

Saving a form now also downloads the filled Word file, named after its reference. PDF and print no longer use the built-in layout: `server/word-pdf.mjs` converts the filled Word file to PDF with the installed copy of Microsoft Word (SaveAs2, not the hanging ExportAsFixedFormat call), and both the issued-document PDF and the fill dialog's PDF/Print buttons go through it. Print opens that PDF rather than the HTML preview. The built-in HTML-to-PDF path remains only as a fallback for a form that has no Word file, and for any legacy document whose template cannot be found.

Measured: the Word route returns a 400 KB A4 PDF in about seven seconds, with values filled and no placeholder left.

### ZKTeco MB20-VL live attendance — 22 November 2026

The HQ fingerprint terminal is now read directly over TCP 4370 instead of importing exported daily reports. `server/zkteco-sync.mjs` pulls the log, groups punches into one record per employee and assigned work date (first punch in, last punch out, intermediate punches retained in `devicePunches`), and creates ordinary attendance records with `source: zkteco_device`. The server job calls it while the process is online, at most every `ZKTECO_SYNC_MINUTES` (5) minutes and with a `ZKTECO_LOOKBACK_DAYS` (60) day window; leaving `ZKTECO_IP` empty disables it. The device connection only reads the log — no user writes, no log clearing, no terminal setting changes.

Employees are matched by their `zktecoId`. Nine were initially mapped by decoded device names (the terminal stores Arabic in Windows-1256) and by the identities the owner supplied for unnamed users; one employee was then unmapped because he uses a different attendance method. Device IDs 6, 8, 9, 1 and 20 are former staff and are counted but not imported. Eight active HQ users received a Sunday–Thursday and Saturday 10:00–18:00 assignment (the log shows Saturday work and zero Fridays). Punches far outside the shift window, single-punch days and existing or locked records are handled explicitly: stray verifications are ignored, a single punch becomes a missing-punch exception, device-created records for today/yesterday are refreshed when a later punch arrives, manual or corrected records are skipped, and locked payroll periods are skipped. No deduction or wage amount is created.

The owner asked for the last 60 days only. The backfill created **300** attendance records for 2026-09-24 → 2026-11-22 over 51 distinct work dates, with 0 duplicates, 23 missing-punch days, 132 late arrivals and 19 early departures against the configured shift. Older punches (522) were not used. `test/zkteco-sync.test.mjs` covers grouping, the since-date cut, existing/locked skips, stray-punch rejection, overnight attribution and retry safety. Suite: **161/161**; audit hash chain valid.

### WPS salary file, bank chips and printing — 23 November 2026

The payroll screen can build an Al Rajhi WPS-format `.sif` file (`server/bank-file.mjs`): one SCR control line, one EDR line per employee, CRLF, CSV UTF-8 without a header row. It is a local export, not a bank connection; the company reviews the file and uploads it itself. The text is released only for a **locked** payroll. Earlier statuses can preview the rows and blocking issues, but the download stays disabled with a "lock the payroll first" notice, so an unreviewed calculation cannot become a payment file. The action is administrator-only and audited.

Every row satisfies `Net = Basic + Housing + Other − Deductions`: unpaid time, absence, sick adjustment, GOSI and advances are included in the deductions column, and overtime is paid through `other`. The earlier version reported only authorized deductions, so any month with absence or overtime produced a file whose components did not reconcile with the net amount. Identity numbers and employee IBANs are now checked against their real check digits (not just length), the payment reference is stripped of commas, the creation date/time are validated, and working days use the employed days when an employee joined mid-month. SAMA code 90 is Gulf International Bank (`GULB`) and 95 is Emirates NBD (`ENBD`, previously mislabelled `GULB`); the exact 95 code should still be confirmed against the bank's own SIF sheet before the first live upload.

The same update adds bank logos/chips from the IBAN prefix, Arabic/English nationality labels, Latin digits in the Arabic interface, global employee search over the permission-projected data, Word-to-PDF printing through pdf.js, and derived annual-leave balances on the leave form. `test/bank-file.test.mjs` covers 11 cases: reconciliation with absence and overtime, bank codes, sponsorship filtering, invalid identity/IBAN, header totals, date/time validation, `excludeInvalid`, working days and the locked-payroll gate. The bank tests and payroll-proration tests (16 total) passed, and TypeScript/build checks are clean. The company should still confirm the sponsorship exclusion (35 active employees are marked outside the company's kafala) and the bank's SIF code sheet before using the file for a real transfer.

### Branch WhatsApp attendance, manual late minutes and Sehaty references — 23 November 2026

The 21 October–20 November branch/office WhatsApp sheet was matched to 25 employees and imported as **754** attendance records: **695 present**, 34 absences, 20 late days (1,484 reported minutes) and 5 excused days with Sehaty reports pending upload, plus 25 shift assignments. Blank scheduled days were recorded as present; the five health-report days are recorded as excused until the owner uploads their reports. The duplicate عبد العزيز جبران/السحاري row was merged into one employee. The file has no identity numbers, so the mapping was confirmed by the owner before any attendance was written.

Two recording capabilities were added. WhatsApp shifts now accept **reported late minutes** directly (`manualLateMinutes`), with no grace on the branch (16:00–04:00) and factory (02:00–14:00) shifts and the existing 15-minute allowance on the new office WhatsApp shift (10:00–18:00, Friday off). A manual late value is rejected on a fingerprint shift. HR may now record a **Sehaty report number** instead of uploading the PDF (`medicalReportNumber`); the number is validated, stored as medical data and hidden from viewers without medical access, while the PDF path remains available. The five health-report days recorded as excused with a pending report are عبدالعزيز جبران 2026-10-28، عبدالباري 2026-10-28، محمد أحمد 2026-11-03 and 11-05، مطيع البدوي 2026-11-13.

وليد احمد was moved to the أبها branch (employee record and shift assignment). احمد علي غالب's join date was corrected to 2025-11-18; his one-year contract start remains 2026-02-07 and its end was corrected to 2027-02-06. `test/whatsapp-manual-attendance.test.mjs` covers manual late minutes, the fingerprint rejection, a Sehaty number without a PDF and the refusal of an excuse with neither. The attendance-channel and new tests (10 total) passed; TypeScript, build and the audit hash chain are clean.

### Employee badges and removal of the in-training sub-menu — 23 November 2026

The employee form now has an **Employee badge** dropdown: no badge, new employee, branch supervisor, or new + branch supervisor. The selected badges appear next to the employee name in the directory and on the profile, and the dashboard/statistics use the new-employee badge instead of the old training status. The "In training" page, its Employees sub-menu toggle and the "In training" worker-status option were removed; there is no longer a sub-menu under Employees. `test/employee-badges.test.mjs` covers the combined badge, changing it, and rejecting an unknown value. TypeScript and the production build pass.

### Work-PC push agent and cloud ingest — 23 November 2026

The work PC now runs `scripts/zkteco-agent.mjs`, a read-only agent that pulls the MB20-VL over the LAN and posts punches to `POST /api/device/punches` on the Oracle server. The endpoint is disabled unless `DEVICE_INGEST_TOKEN` (24+ characters) is set, compares the token in constant time, rate-limits by source, accepts 1–5,000 validated punches, and applies the same attribution logic as the local pull (employee `zktecoId`, shift assignment, open-record refresh, manual/corrected/locked protection). The cloud never contacts `192.168.2.201`; no device port is exposed and no device write command exists.

The agent sends the last 60 days of punches on every run (and `--all` sends the full terminal log), so an open day is rebuilt from its complete set of check-ins and check-outs; the state file records the latest punch for diagnostics. It retries each batch and keeps its state in `data/zkteco-agent-state.json`. Configure it with `.env.agent` (see `device-agent.env.example`) and run `npm run agent:zkteco`, manually or from Task Scheduler at 11:00, 13:00, 15:00, 17:00 and 19:00; the last run catches late check-outs. Deployment and security notes are in [docs/device-agent.md](docs/device-agent.md). Tests: 11 device endpoint/ingest/sync cases pass; the device still only receives read requests.

### Removal of the work-PC agent and local launcher — 10 December 2026

The ZKTeco page now records office attendance directly from the MB20-VL over the office LAN, so the older push path was removed: `scripts/zkteco-agent.mjs`, `device-agent.env.example`, `docs/device-agent.md`, the token-protected `POST /api/device/punches` endpoint, `ingestDevicePunches()` and its two test files, the `agent:zkteco` npm script, and the unused `DEVICE_INGEST_TOKEN`/`DEVICE_ID` settings. `Start-HR.cmd` was removed too; start the application with `npm start` (or `npm run dev` while developing) — the browser interface is the only client now. README, the user guide, the attendance-channel doc and the ZKTeco design doc were updated, and the remaining suite was re-run.

### Decoding device-stored Arabic names — 10 December 2026

The terminal stores Arabic names in its own single-byte glyph code page (for example `cMcO SZO` for محمد سعد), which made the device-users table look like mojibake. `server/zkteco-arabic.mjs` now decodes that page with a fixed table verified byte for byte against all 14 linked device users (`test/zkteco-arabic.test.mjs`, 4 tests); the ZKTeco employees API returns the decoded `nameAr` next to the untouched raw `name`, and the UI shows the Arabic name with the raw value as a tooltip, falling back to the raw text when a name is Latin or numeric (for example badge `20`). `tsc`, the build, the ZKTeco suites (21 tests) and the live endpoint check (17 device users, decoded names matching their linked employees) all pass. No device write was added; decoding is display-only.

### Saved table views — 11 December 2026

Operators can now name a table configuration and return to it later. Each account keeps up to 20 views per table (`saved_views`, unique case-insensitively per user/table/name); a view stores the search text, status/sponsorship/branch/sort filters, the missing-data gap and any hidden or custom columns, and still applies to whichever records currently exist. The toolbar control on the employees section and every shared `ResourceTable` page (leave, attendance, payroll, documents and the rest) saves the current configuration, applies a named view, or deletes it, so the search and filters never have to be rebuilt. API: `GET/POST /api/views`, `PUT|DELETE /api/views/:id`, owned by the signed-in user and available to non-admin viewer accounts. Verified with `test/saved-views.test.mjs` (3 tests), the full 317-test suite, `tsc`, the catalog tests and a browser pass that saved, reloaded, re-applied and deleted views on employees, then saved and applied one on leave.

### Arabic error messages — 11 December 2026

The interface was bilingual but the messages behind it were not: about 460 distinct server messages were written in English only, so an Arabic user who hit a validation rule, a trash guard or a failed import was answered in English (for example "This advance still has an outstanding balance. Settle or reverse it before moving it to trash"). The messages are spread over 331 `fail()` calls and are not part of the client catalogs, so a component-level translation could never reach them.

The response layer now translates them instead of rewriting every call site. `server/error-messages.mjs` keeps a 287-entry English-to-Arabic catalog (`server/error-messages.ar.json`) for the fixed texts, 13 interpolation rules for messages that carry runtime values (the trash guard, deduction limits, Word/PDF failures, device timeouts, upload size, missing variables), and a zod issue-code map so schema failures read as Arabic sentences. `localizeError` leaves an already bilingual `Arabic / English` message on its Arabic side, uses the catalog or rules for English text, falls back to the original text when nothing matches, and returns English unchanged for `lang === 'en'`. `isLocalized` is the guard the test suite uses. Every API response passes through it, and the client names its language on every request through an `x-lang` header from the persisted interface language, so the error text follows the same choice as the rest of the screen. English clients keep exactly the text they had.

`test/error-messages.test.mjs` (7 tests) pins the bilingual split, the catalog and rule paths, the zod translation, the unknown-message fallback, and it re-reads every `fail(`/`new Error(` literal in `server/*.mjs` so a new English-only message fails the suite instead of reaching an Arabic user. The HTTP test enrols a company and checks a 401, a 404 and a duplicate saved-view 409 in both languages. Full suite 324 tests, `tsc` and the build pass; a browser pass confirmed an Arabic client now receives Arabic validation errors.

### Bilingual interface catalogs — 11 December 2026

Every fixed interface string now resolves through `web/src/i18n`: two flat catalogs (`en.json` and `ar.json`, 1,653 keys, key = slug of the English text with numeric suffixes where one English string had different Arabic) replace the inline `t('عربي', 'English')` pairs, and the runtime forms are `t('key')` and `t('key', [v0, …])` with `{0}` placeholders for interpolated copy. The two-argument form remains supported for copy that depends on runtime data (stored names, field-definition labels, concatenations), so behaviour did not change. 2,094 call sites in 48 files were migrated mechanically; `Translator` replaced the duplicated per-file prop types in 38 components and six local factories became `createT(lang)`. `web/test/i18n-catalog.test.mjs` guards the result: identical key sets, matching placeholders, every literal key present, and no inline literal pair left in a `t()` call — dropping a key fails the suite instead of showing a raw key at runtime. Verified with `tsc`, 314 tests, the production build, and browser passes over login, owner enrollment and all 32 navigation entries in Arabic and English (no raw keys, Arabic copy intact, RTL/LTR switched correctly). `web/src/select-control.tsx` keeps its control-local `ui()` helper because it translates a `<select>` outside the application shell.
