# Company workbook and form adaptation

Applied locally on **7 November 2026** from the owner-provided employee workbook and four blank Word forms. Source files and the Google Sheet were read only. Employee import remains prepared for the owner's review, as requested; no source employee rows were committed to the company database.

## Company forms

The library contains four additional drafts using stable company keys:

| Source | Draft | Preserved structure |
| --- | --- | --- |
| `اجازة.docx` | Leave request | Employee details, leave type/duration/start, covering employee, reviewed annual balances, supervisor/employee/HR/CEO signature areas. |
| `استئذان.docx` | Permission request | Request and permission dates, morning/evening selection, times, reason, undertaking and recorded administrative decision/signatures. |
| `مخالفة.docx` | Violation notice | Incident dates/details/type, regulation reference, source penalty table, manually recorded proposed/approved wording and original signatory roles. |
| `مهام_وظيفية.docx` | Job duties | Employee details, job objective, responsibilities and acknowledgment/signatures. |

The source-inspired profile uses company letterhead, Arabic/English titles and labels, A4 pages, gray section headings, borders and the source registration/address/email footer. Existing templates keep their normal profile. Repeated startup creates missing company drafts only and preserves edited or archived definitions.

Each template declares the details collected for one document. Dates, times, numbers, exact money amounts, choices and text are validated by the server. Unknown answers cannot override employee/event/salary fields. Department and job title can be filled from permitted employee data or entered for that document only. Salary remains an explicit reviewed reference because the source forms do not define its wage basis. Answer classifications participate in permission checks.

Issuance still requires approved wording and complete required data. It freezes the answers, resolved defaults, layout profile, source letterhead and source snapshot. The forms do not approve leave, change attendance, post wages/deductions or create a disciplinary outcome. Literal pipes, backslashes, markup and line breaks in answers cannot introduce extra layout directives or executable content.

## Employee workbook structure

The employee tab has a title/as-of row followed by headers on row 2. Import controls now expose worksheet, header row and explicit identity matching. Existing employee numbers are retained on an exact identity match; conflicting number/identity combinations are rejected. Names are never used as merge keys. Formula cells remain rejected by the ordinary importer.

The optional company profile adds **19 classified reference fields**. These retain source branch/job text, national address, gross/basic/housing/transport figures, medical insurance, contract expiry/alert, transfer information, GOSI reference, residency/worker status, work permit reference, leave-balance reference, review notes and provenance. The stable keys start with `company_`; the employee form groups them under a separate expandable section. Salary, identity and medical classifications remain enforced. Conflicting or archived definitions are preserved and reported rather than overwritten. Compatibility includes the reference-only flag and profile marker, so a same-name field with different semantics blocks prepared imports. Source-only dates are excluded from reminder generation, even under a legacy saved rule; new rules cannot select them.

The preparation script reads a private bounded source snapshot and produces values-only CSVs plus a private provenance/quality report. It does not execute source formulas. Source row serials are not employee numbers. Proposed new codes derive from valid identity hashes; ambiguous identities and conflicting records are held. Joining dates are never invented. Blank or absence-related worker statuses do not become termination decisions. Source branch/job references do not silently assign system access scopes.

Salary percentages in column headings are not used to invent missing components. Source salary components, GOSI and leave balances remain references, with no automatic payroll calculation, deduction or opening-balance posting. Detailed bank, medical and salary issue evidence stays in the ignored private report.

The user chose **keep the employee import prepared for review**. The private review package is at `test-output/company-source-review/prepared/`; it includes `employee-import-review.md`, normalized/ready/quarantine CSVs and `company-data-quality.json`. Raw source snapshots, personal records and render/test artifacts are Git-ignored and are not part of source delivery.

## Attendance period

Attendance screens and exports support the company's **21st-to-20th** cycle, a full calendar month, or all dates. For example, October 2026 is 21 September through 20 October, inclusive. Branch and field permissions still apply, and exports print the exact selected dates. This is a reporting period; it does not change payroll wage bases or lock rules. Workbook absence/lateness marks and blank day cells were not converted into invented attendance punches.

The workbook's copied work-start sheet actually contains violation text, and the absence sheet has a copied English violation subtitle and fixed example facts. Those sheets were studied as references and were not installed as approved new forms. Source settlement/proration formulas and disciplinary progression are reference content, not permission to activate financial rules.

## Verification

- Full suite: **124/124 passed**, no failures, skips or cancellations; duration **13457.2363 ms**.
- TypeScript, production build and whitespace checks passed. Build: `index-vmE7eP0f.js`, `index-D2i0d4if.css`.
- New checks cover typed/classified answers, defaults and manual blanks, frozen output, injection resistance, source installers, identity matching, import preparation, worksheet/header selection and inclusive permission-filtered attendance exports.
- All four normal fictional PDF examples fit one A4 page. A 5,081-character job-duties example uses two pages. All six final page images were inspected after the bilingual-title correction: no observed clipping, missing glyphs, overlap, orphan headings or duplicate signatures. Evidence is in ignored `test-output/company-form-qa/`.
- Original Word layout was inspected through text/tables/OOXML and embedded logos. A pixel-identical Word comparison was unavailable because the environment lacks a bundled Word renderer/viewer.
- Live browser interaction was stopped by the browser tool's address-verification guard; no claim of a completed interactive browser acceptance check is made. Printed output and automated component/server checks provide the recorded verification.
- The local app was restarted and verified healthy with the current build, four company drafts, 19 company fields and no definition conflicts. Owner enrollment and employee count were preserved. The fictional preview server was stopped. No GitHub push or source-file upload was performed.

The remaining production acceptance work in `PROGRESS.md` still applies. Source wording is stored as a company draft until the owner reviews and approves it.
