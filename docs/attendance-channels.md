# Attendance channels and company shifts

Configured from the owner's instructions on 8 November 2026:

| Employees | Riyadh schedule | Recording |
| --- | --- | --- |
| HQ office | 10:00–18:00 | ZKTeco fingerprint daily reports; 15-minute allowance |
| المعمل | 02:00–14:00 | Explicit manual WhatsApp reports |
| Other branches | 16:00–04:00 next day | Explicit manual WhatsApp reports |

The owner confirmed that 10:15 is within allowance and 10:16 counts as the full 16 minutes late. Factory/branch presets do not introduce a lateness allowance or calculate lateness from messages. These are recorded company schedules, not automatic wage, overtime or deduction rules.

Three named shift presets are installed without replacing existing shifts. Assign employees and their actual workdays under **Shift schedules**; presets do not invent working days, move employees or rewrite historical assignments. Snapshots retain the attendance method and original schedule. Overnight branch attendance belongs to the date the 16:00 shift starts.

## WhatsApp reporting

On Attendance, choose the factory/branch shift and enter an explicit absent/present/excused outcome, a message reference (for example sender/date) and a reason. No WhatsApp connection, automatic chat reading or message sending is performed. Manual records do not invent check-in/out times or worked minutes. Unreported scheduled days remain `pending_manual`, not absent, and are excluded from attendance-rate eligibility until reported. Approved leave conflicts remain visible. Corrections require reasons and preserve record versions; locked payroll periods remain protected.

### Sehaty medical evidence

Reported absences remain absent unless HR explicitly accepts a private Sehaty PDF covering the absence date. This applies to HQ and WhatsApp attendance. Upload the employee-specific PDF, open it for review, specify the covered absence day and confirm the review. The system checks employee ownership, PDF type, medical classification and review fields; it does not establish PDF authenticity or contact Sehaty. Upload alone never accepts an excuse. Approved leave keeps its existing separate workflow; accepting attendance evidence does not award sick-leave days, calculate sick pay or post a deduction.

Files use the existing encrypted medical attachment store and download permissions. Medical report fields and related attendance notes/corrections are hidden from viewers without medical access. Accepted excuses can be revoked through a reasoned correction, preserving versions. Older generic manual excuses without accepted evidence are flagged for review and count as absent rather than interrupting recalculation. No live medical documents were used in tests. Final verification: **136 tests passed**, TypeScript/build checks passed; evidence output is ignored `test-output/sehaty-tests.txt`.

## ZKTeco daily report import

Expand **Import ZKTeco daily report** on Attendance. Select a fingerprint shift and upload a CSV/XLSX daily report. Select worksheet/header row where needed and map the four columns: employee/device ID, Gregorian work date, check-in and check-out. Standard English/Arabic headers are detected; different export layouts can be mapped before revalidation. Dates must be explicit YYYY-MM-DD or typed Excel calendar dates; times use 24-hour HH:mm (typed Excel time values also work).

Set the optional **ZKTeco device user ID** on each employee when it differs from their employee number. Matching uses exact identifiers only; ambiguous or unknown identifiers produce row errors. Preview does not create attendance. Only valid rows are saved on explicit commit. Existing attendance requires a reviewed correction rather than silent replacement. Empty punch rows are held for absence review; missing one punch remains an exception. XLSX formulas are rejected. Import batches are retry-safe; employee/shift changes or newly locked payroll periods require a fresh preview. This supports exported daily reports, not a live device connection or raw punch-log interpretation.

Verification: full suite **132 tests passed**, TypeScript and production build passed. New cases cover all three schedules, exact allowance boundaries, pending manual days, explicit presence without fabricated punches, evidence requirements, overnight reporting, payroll protection, identifier matching, remapping, formula rejection and commit retry safety. All test data is fictional; no live employee attendance was imported. Changes remain local.
