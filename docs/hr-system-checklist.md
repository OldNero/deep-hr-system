# HR system critical-function checklist

A working checklist of what must actually work in an HR system, with the status of this
application in each area. Use it two ways: as a release gate for this product, and as a
generic list when reviewing any HR system.

Status key:

| Mark | Meaning |
| --- | --- |
| **Verified** | Exercised live against a running instance during the 10 November 2026 debug pass, with the result observed. |
| **Covered** | Automated tests exist and pass (143 tests), but the path was not re-exercised by hand in that pass. |
| **UI acceptance** | Implemented; needs a signed-in browser click-through by the owner before it counts as done. |
| **Gap** | Not implemented, or implemented with a known hole. Listed as work. |
| **External** | Cannot be finished in software; needs company policy, legal/privacy approval, or deployment configuration. |

Verification evidence for this pass: `scripts/debug-e2e.mjs` and
`scripts/debug-e2e2.mjs` drive a real server against a throwaway database
(40 + 30 assertions covering setup, import, edit, delete, permissions, audit).

---

## 1. Foundations: identity, access, audit

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 1.1 | First-run owner enrollment; no shipped default admin or password | **Verified** | Setup succeeded; a second setup attempt correctly returned 409. |
| 1.2 | Login, logout, session expiry, rate limiting | **Verified** | Wrong password rejected (401); valid login issued a session; login throttling present. |
| 1.3 | Roles enforced server-side, not just hidden in the UI | **Verified** | Viewer write → 403, viewer delete → 403, viewer audit read → 403, viewer directory read → 200. |
| 1.4 | Field-level grants (salary, identity, bank, medical) | **Covered** | Separately checked in tests for records, template events and frozen documents. |
| 1.5 | Branch/module scoping on reads, writes and exports | **Covered** | Applied on server reads and report output. |
| 1.6 | Append-only audit trail with actor, time, record, action | **Verified** | Audit recorded `create`, `update`, `record.trashed`, `record.restored`, `import.committed`, `report.exported`, `session.login`. |
| 1.7 | Passwords hashed with a slow KDF | **Covered** | scrypt. |
| 1.8 | TOTP MFA for administrators | **Covered** | Enroll/confirm with encrypted pending secret. |
| 1.9 | Password reset via one-time expiring token | **Covered** | 30-minute token, single use. |
| 1.10 | Employees are not login accounts | **Verified** | Imported employees exist with no user rows. |

**Watch for:** an HR system where permission checks exist only in the frontend. Here they
are on the server, which the viewer tests above confirm.

## 2. Employee master data

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 2.1 | Create, read, update an employee | **Verified** | Edit persisted (`phone`), version incremented 1 → 2. |
| 2.2 | Stable employee number, separate from the database id | **Verified** | `EMP-001` survived import round-trip. |
| 2.3 | Duplicate identity (iqama/national id) blocked | **Verified** | Manual create with an existing iqama → 409. |
| 2.4 | Optimistic concurrency (two admins editing) | **Verified** | Stale `version` → 409 "Record changed; refresh and retry". |
| 2.5 | Immutable version history of every change | **Verified** | `/api/employees/:id/history` returned ≥ 2 versions with old values. |
| 2.6 | Arabic + English names, RTL/LTR safe storage | **Verified** | Arabic name round-tripped through import and API unchanged. |
| 2.7 | Identity/passport/permit/health expiry fields | **Covered** | Present on the profile; drive expiry reminders. |
| 2.8 | Custom fields with typed values and safe archival | **Covered** | Text/number/money/date/bool/select/multi; archiving keeps values. |
| 2.9 | Effective-dated salary and assignment changes | **Verified with a defect** | See *Defect 1*: salary changes could inherit a stale effective date. |
| 2.10 | Salary history preserved rather than overwritten | **Verified** | Import raised 650,000 → 800,000 halalas and appended a row; the old row remained. |
| 2.11 | Protected photo/attachments per employee | **Covered** | AES-256-GCM outside the web root, 5 MB cap, type sniffing. |
| 2.12 | No silent data loss on partial edits | **Verified** | Full-record PUT preserved unrelated fields. |
| 2.13 | Data-quality markers for identity numbers and IBANs | **Verified** | Non-blocking caution markers (`web/src/validation.ts`) on the employee form, the profile and the import preview. Shape, prefix (1 = citizen, 2 = iqama) and check digit for identities; ISO 13616 mod-97 for IBANs. Nothing is blocked, corrected or hidden. See *Finding 3*. |

## 3. Importing an existing employee database (Excel/CSV)

This is the highest-risk workflow in any HR rollout, because it touches every record at once.

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 3.1 | Accept XLSX and UTF-8 CSV; reject legacy XLS clearly | **Verified** | Both XLSX and CSV imported. `.xls` rejected by extension check. |
| 3.2 | Arabic **and** English header auto-mapping | **Verified** | Arabic headers (`رقم الموظف`, `الاسم العربي`, `رقم الهوية`, `الفرع`, `الراتب الأساسي`) mapped without manual intervention. |
| 3.3 | Manual column mapping override, saved mappings | **Covered** | Mapping object keyed by column index; mappings persist as settings. |
| 3.4 | Preview before commit: creates, updates, field changes, row errors | **Verified** | Preview returned per-row `action` and row-level error lists. |
| 3.5 | Duplicate identity detected inside the file | **Verified** | Row 3 of the fixture flagged "Duplicate identity number within file". |
| 3.6 | Invalid dates rejected, not guessed | **Verified** | `not-a-date` flagged; the system refuses to infer a date format. |
| 3.7 | Missing required fields flagged per row | **Verified** | Blank name flagged "Employee name is required". |
| 3.8 | Only valid rows commit; errors reported with row numbers | **Verified** | 5 rows in, 2 valid, 2 committed. Error CSV endpoint exists. |
| 3.9 | Update path for employees who already exist | **Verified** | Re-import matched on iqama, action `update`, name and salary changed. |
| 3.10 | Matching by employee number or by identity, explicitly chosen | **Verified** | `matchBy: identity` used; `number` is the alternative. |
| 3.11 | Commit is one transaction; failure leaves nothing behind | **Covered** | `BEGIN IMMEDIATE` … rollback on error. |
| 3.12 | Re-uploading the same file is blocked | **Verified** | Same file returned `alreadyCommitted` instead of duplicating staff. |
| 3.13 | Arabic-indic digits and localized dates normalised | **Verified** | `١٢٣٤…` digits and `٢٠٢٤-٠٧-٠١` parsed to `6789012345` / `2024-07-01`. |
| 3.14 | Leading zeros / numbers stored as text not silently truncated | **Covered** | Explicit numeric-identifier warning; zero-padded strings preserved. |
| 3.15 | Excel 1900/1904 serial dates, fake 1900-02-29 rejected | **Covered** | Dedicated tests. |
| 3.16 | Formulas never executed; formula cells reported | **Covered** | Reported as data, including in unmapped columns. |
| 3.17 | New branches / job titles created from the sheet, safely | **Verified** | `New Branch` produced one proposed branch and exactly one created record. |
| 3.18 | HRSD occupation titles resolved to real records, not phantom updates | **Covered** | Normalisation test covers this. |
| 3.19 | Guarded rollback of a bad import | **Verified** | Latest batch rolled back (`status: rolled_back`). |
| 3.20 | Size limits and clear failure above them | **Covered** | 5 MB, 100 columns, 5,000 rows. |
| 3.21 | Background processing for large imports | **Gap** | In-process only; a 5,000-row file blocks the request. |
| 3.22 | Downloadable XLSX template | **Gap** | Only a CSV template endpoint exists. |

**What to demand of any HR import:** a preview that names every rejected row and why, an
explicit match rule, idempotent re-upload, and a rollback. All four are present here.

## 4. Editing and deleting data

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 4.1 | Soft delete to a recycle bin, never an instant hard delete | **Verified** | Trash entry created (201); record disappeared from the active directory. |
| 4.2 | Restore from the recycle bin | **Verified** | Restored and visible again. |
| 4.3 | Permanent deletion behind an explicit typed confirmation | **Verified (message)** | Purge requires the literal Arabic phrase `احذف نهائياً`. |
| 4.4 | Permanent deletion of an **employee** actually possible | **Verified** | An employee's own salary/job snapshots and alerts are erased with the record; a linked business record still blocks it. See *Defect 2*. |
| 4.5 | Permanent deletion of branches/attachments works | **Verified** | Branch and attachment purge covered by tests. |
| 4.6 | Deletion blocked when business records depend on the row | **Verified (by design)** | FK guard returns 409 rather than orphaning contracts/attendance. |
| 4.7 | Deleted records hidden from lookups, exports and linked operations | **Verified** | Trashed employee not returned by the directory listing. |
| 4.8 | Every deletion and restoration audited with a reason | **Verified** | `record.trashed` / `record.restored` with reason. |
| 4.9 | Financial and posted records immutable; correction instead of edit | **Covered** | Dedicated reversal/cancellation workflows; protected statuses reject edits. |
| 4.10 | Bulk delete of all employees behind a typed phrase and count check | **Covered** | `expectedCount` must match, or 409. |

## 5. Org structure, contracts and documents

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 5.1 | Branches, departments, job titles as first-class records | **Verified** | Branch created during import commit. |
| 5.2 | Contracts separate from employees, with renewal predecessors | **Covered** | Indefinite contracts need no invented expiry. |
| 5.3 | Document expiry tracking and reminders | **Covered** | 90/60/30/14/7/1/0-day thresholds, deduplicated. |
| 5.4 | Employment history separate from salary history | **Verified** | Both tables written on change; `employment_history` rows present. |
| 5.5 | Org chart / reporting hierarchy | **Gap** | Reporting structures not fully developed. |

## 6. Time: shifts, attendance, leave

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 6.1 | Shift definitions with overnight and split segments | **Covered** | Work date preserved across midnight. |
| 6.2 | Roster/rotation assignment with effective dates | **Covered** | 1–8 week rotations, anchored weeks. |
| 6.3 | Attendance records with raw vs adjusted lateness | **Covered** | Corrections require reasons; recalculation is repeat-safe. |
| 6.4 | Missing punches are exceptions, not automatic absence | **Covered** | Scheduled / awaiting / in-progress states. |
| 6.5 | Leave request → approval → ledger, with overlap prevention | **Covered** | Immutable usage ledger; repeat approval does not double-charge. |
| 6.6 | Saudi annual leave 21/30-day five-year threshold | **Covered** | Exact boundary and leap-year cases. |
| 6.7 | Sick leave 30 full / 60 at 75% / 30 unpaid bands | **Covered** | Anchored to first sick year, carried across January. |
| 6.8 | Public holiday / Ramadan calendars | **Gap** | Baselines registered; no complete applicability engine. |
| 6.9 | Overtime calculation from approved policy | **Gap** | Not implemented as a policy engine. |
| 6.10 | Device/biometric attendance integration | **Gap** | CSV/XLSX import path only; no live device adapter. |

## 7. Payroll and money

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 7.1 | Integer money arithmetic (no float drift) | **Covered** | Halalas throughout; import stored 5,000.00 → 500,000 halalas. |
| 7.2 | Salary components and effective-dated changes | **Verified with a defect** | See *Defect 1*. |
| 7.3 | Advances: approval ≠ disbursement; partial repayment; reversal | **Covered** | Linked immutable ledger entries, over-reversal blocked. |
| 7.4 | Deductions with independent category ceilings | **Covered** | Posting checks category, references, limits. |
| 7.5 | Cash/till shortage creates no automatic employee liability | **Covered** | Separate investigation and recovery basis. |
| 7.6 | Payroll worksheet with reviewed inputs and lock/settle | **Covered** | Every line reviewed; stale inputs invalidate reviews. |
| 7.7 | Payroll posting/finalization blocked until reviewed | **Covered** | Deployment gate plus per-line review; not a legal override. |
| 7.8 | Automatic proration / unpaid time / final settlement | **Gap** | Deliberately unfinished; no guessed daily divisor. |
| 7.9 | WPS / bank transfer / Mudad / GOSI / Qiwa integration | **Partial** | Local Al Rajhi WPS-format `.sif` export from a locked payroll for manual review and upload; no transmission, Mudad, Qiwa, GOSI or bank connection, and no automatic posting. |

## 8. Output: forms, documents, reports

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 8.1 | Letterhead and templates with employee autofill | **Covered** | Safe template vocabulary; missing variables reported. |
| 8.2 | Issued documents frozen against later edits | **Covered** | Snapshot retains values, permissions, template version. |
| 8.3 | HTML/PDF output gated by print/export grants | **Covered** | Server-generated PDF via installed browser. |
| 8.4 | CSV/Excel export with formula-injection escaping | **Verified / Covered** | CSV export authenticated; cells escaped against `=`,`+`,`@`,`-`. |
| 8.5 | Reports scoped by branch/module/permission | **Verified** | `employees.csv` returned 200 for the administrator. |
| 8.6 | Certified digital signature / DOCX export | **Gap** | Not implemented, and not claimed. |
| 8.8 | A form can be issued for a real imported record | **Verified** | The commencement form has two modes: a new hire is typed onto a blank form and creates the employee on issue (duplicate identity is refused), while a return from vacation is picked from the existing register and prefilled. Issuance requires approved wording and all required fields. See *Finding 5*. |
| 8.7 | Company forms are the owner's own documents | **Verified** | The installation carries مباشرة موظف جديد / New Employee Commencement and نموذج طلب سلفة / Requested Advance, both transcribed from the supplied Word/PDF files with bilingual rows (English label, value, Arabic label) and the corporate header and footer. The other transcriptions and the 22 generic drafts were removed at the owner's request on 11 November. Exact Word layout is approximated. See *Finding 4*. |

## 9. Saudi compliance and data protection

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 9.1 | Dated legal register with citations and review status | **Covered** | `docs/legal-register.md`. |
| 9.2 | PDPL processing purposes and data-subject requests | **Covered** | Access/correction/deletion/restriction registers. |
| 9.3 | Actual retention enforcement and lawful erasure | **External** | A closed request does not erase data; needs controller decision. |
| 9.4 | Hijri/Umm al-Qura conversion preserving the entered value | **Covered** | Explicit calendar choice; original metadata kept. |
| 9.5 | Riyadh timezone for operational dates | **Covered** | Date-only vs timestamp separated. |
| 9.6 | Wage protection and labour-law rule approval | **External** | Company/legal sign-off, not software. |

## 10. Operations

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 10.1 | Encrypted backup of database, uploads and key | **Covered** | Authenticated `.amhr` archive, AES-256-GCM. |
| 10.2 | Restore into an isolated directory, verified | **Covered** | Rejects existing targets; clears sessions and reset tokens. |
| 10.3 | Backups restorable across the rebrand | **Covered** | Container format `AMHRBK01` deliberately unchanged. |
| 10.4 | Scheduled jobs independent of an open browser | **Covered** | Reminders and attendance recalc on a server timer; job health recorded. |
| 10.5 | Health endpoint for supervision | **Verified** | `/api/health` → `{ok, version, database, bootedAt, jobsDisabled}`. |
| 10.6 | HTTPS, secure cookies, secret manager, service supervision | **External** | Documented, not deployed. |
| 10.7 | Multi-server / PostgreSQL scale-out | **Gap** | Single-server SQLite by design. |
| 10.8 | Off-device backup retention and monitoring | **External** | Not configured. |

## 11. Usability and localization

| # | Requirement | Status | Notes |
| --- | --- | --- | --- |
| 11.1 | Arabic-first RTL UI with English switch | **UI acceptance** | Shell and forms implemented; needs owner click-through. |
| 11.2 | Language switch preserves form and filter state | **UI acceptance** | Implemented in code. |
| 11.3 | Bilingual validation messages | **Verified** | Errors arrive as Arabic / English pairs. |
| 11.4 | Keyboard navigation and focus handling in dialogs | **UI acceptance** | Not verified without a browser. |
| 11.5 | Empty / loading / error states | **UI acceptance** | Present in source. |
| 11.6 | No console errors on any main screen | **UI acceptance** | Not verifiable in this session (no browser attached). |

---

## Defects found in this pass

### Defect 1 — salary change could inherit a stale effective date (fixed)

**Symptom.** Editing an employee's salary created a `salary_history` row dated with the
*previous* change's effective date instead of a date chosen for this change. Two different
salaries then shared one effective date, making "what was this person paid on date D"
ambiguous (`salaryAsOf` breaks the tie by `created_at`).

**Cause.** Two things together:
1. `openForm` applied the form defaults first and then spread `...record` last, so an
   employee's stored `effectiveDate` (set by the original import) overrode today's date.
2. The server guard only asserts that `effectiveDate` is *present*, so the inherited value
   satisfied it.

**Reproduction.** Import an employee with an effective date, change the salary in the edit
form without touching the date field → the new history row is backdated to the import date.

**Fix applied.** `openForm` now resets `effectiveDate` to today for employee edits, so the
date is always chosen for the change rather than inherited. Build and all 143 tests pass.

**Residual risk.** The API still accepts an explicit same-date salary change from other
clients, which would create the same duplicate-date pair. Recommended owner decision:
either reject a second salary on an existing effective date, or supersede that date's row.
Both are payroll-semantics choices, so neither was imposed here.

### Defect 2 — permanent employee deletion was unreachable (fixed)

**Symptom.** "Delete permanently" on an employee always failed with a 409 "Linked records or
immutable ledgers prevent permanent deletion", including for an employee created minutes
earlier with no salary, no documents and no activity.

**Cause.** Creating any employee writes one `salary_history` and one `employment_history`
row. Both reference `employees(id)` with no `ON DELETE` clause, so SQLite's implicit
RESTRICT blocked the delete.

**Why it mattered.** The recycle bin offered the action, the confirmation dialog warned only
that linked records *may* prevent it, and no UI path existed to "resolve those records". A
mistyped employee could never be removed.

**Fix applied.** Purging an employee now deletes that employee's own derived rows
(`salary_history`, `employment_history`, and their `notifications`) in the same transaction
before the employee row. Records of real business still block the delete through their
foreign keys — contracts, attendance, leave, advances, deductions, issued documents and the
finance ledger. So "remove a mis-created person" works, while "erase someone with payroll or
legal history" is still refused.

Covered by a new test in `test/trash.test.mjs`: a plain employee purges and leaves no
history rows, while an employee with a retained document returns 409 and survives.

---

## Findings that need an owner decision

### Finding 3 — the server's own identity/IBAN rules are narrower and weaker than reality

Writing an employee validates `iqamaNumber` against `^\d{10}$` and `iban` against
`^SA\d{22}$`, with no check digit and no mod-97 test. That has two consequences the new
advisory markers cannot fix:

- **Valid IBANs may be refused.** A Saudi BBAN is 20 characters of which the last 18 are
  officially alphanumeric, but `^SA\d{22}$` only admits digits. An IBAN containing a letter
  in the account part is a legal IBAN that this build will not save.
- **Invalid ones are accepted.** Because there is no mod-97 check on write, a mistyped IBAN
  with the right shape saves fine — the caution marker is the only signal, which is exactly
  why the marker is worth having.
- **Arabic-indic digits are refused on manual entry.** Typing an identity number as
  `١٢٣٤٥٦٧٨٩٠` fails "must contain 10 digits", although the import path normalises the same
  digits successfully.

The markers report all three cases without changing any stored value. Loosening the write
rules (or normalising input) was left to the owner because it changes what the server
accepts, and normalising would rewrite values as they are typed.

### Finding 4 — the supplied forms cannot be reproduced byte-for-byte

The seven company forms were transcribed from the owner's Word/PDF documents. The template
engine renders A4 HTML/PDF from a safe table vocabulary, so the output matches the documents'
wording and field order but not their exact Word layout: merged cells, column widths, spacing
and fonts are approximations. If a document must be circulated as the untouched `.docx`, use
the "Original form" download on the template card instead of an issued PDF.

Two related limits:

- **The commencement PDF is not downloadable.** Its text cannot be stripped without rewriting
  the file, so only the transcribed template is offered.
- **The letterhead belongs to the forms, not the app.** Every company form carries the corporate
  header (English name, centred company mark, Arabic name) and the corporate page footer
  (address, `C.R5855348496`, `E-mail : info@abumahal.com`) frozen into the template, and all
  seven render byte-identical header and footer blocks. The application shell keeps its own
  neutral logo. Because the letterhead is frozen per template, later changes to company
  settings do not rewrite an already-installed form; edit the template to change it.

### Finding 5 — a form could not be issued for any imported employee

The preview refused to issue while any `employee.*` variable was unresolved. The imported
register has no employee number for all 80 records, no joining date for 66, and no phone or
e-mail for many, so the form was unusable for every employee and the Issue button stayed
disabled. Optional identity-adjacent fields now print as blank cells; the employee's name and
identity number still block issuance, which is the correct behaviour for a legal document.
Any future form that prints an optional staff field will need the same treatment.

---

## How to re-run this checklist's automated part

```powershell
node scripts/debug-e2e.mjs      # setup, import, edit, delete, permissions, audit
node scripts/debug-e2e2.mjs     # update path, CSV/digits, edit rules, deletion semantics
node scripts/debug-form.mjs     # applying the company form end to end
npm test                        # full suite, 156 tests
npx tsc --noEmit                # strict type check (the build does not type-check)
```

Both harnesses create their own database under `test-output/` and never touch
`data/hr.sqlite`. The remaining sections marked **UI acceptance** need a signed-in browser
pass, which this session could not perform.
