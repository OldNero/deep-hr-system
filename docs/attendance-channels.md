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

### Manual late minutes

WhatsApp shifts also accept the **late minutes reported in the message**. The branch shift (16:00–04:00) and factory shift (02:00–14:00) have **zero grace**, so the reported minutes are counted as recorded; the office WhatsApp shift (10:00–18:00) keeps the 15-minute office allowance. The value is stored on the attendance record and used by the dashboard and payroll; no check-in or check-out time is fabricated. The manual late-minutes field is rejected on fingerprint shifts.

### Sehaty medical evidence

Reported absences remain absent unless HR explicitly accepts a Sehaty report covering the absence date. HR may either upload the private PDF or enter the **Sehaty report number**; the number is validated, stored as medical data and hidden from viewers without medical access. The PDF remains optional when a number is supplied, and a number is required when no PDF is attached. The system checks employee ownership, PDF type, medical classification and review fields; it does not establish PDF authenticity or contact Sehaty. Upload alone never accepts an excuse. Approved leave keeps its existing separate workflow; accepting attendance evidence does not award sick-leave days, calculate sick pay or post a deduction.

Files use the existing encrypted medical attachment store and download permissions. Medical report fields and related attendance notes/corrections are hidden from viewers without medical access. Accepted excuses can be revoked through a reasoned correction, preserving versions. Older generic manual excuses without accepted evidence are flagged for review and count as absent rather than interrupting recalculation. No live medical documents were used in tests. Final verification: **136 tests passed**, TypeScript/build checks passed; evidence output is ignored `test-output/sehaty-tests.txt`.

### Branch WhatsApp sheet — 21 October to 20 November 2026

The branches and office WhatsApp sheet was imported with blank scheduled days recorded as **present**. The import created **754** attendance records: **695 present**, **34 absences**, **20 late days** (1,484 reported minutes) and **5 excused days whose Sehaty reports are pending upload** (عبدالعزيز جبران 2026-10-28، عبدالباري 2026-10-28، محمد أحمد 2026-11-03 and 11-05، مطيع البدوي 2026-11-13). It assigned the branch, factory and office WhatsApp shifts to 25 workers and merged the duplicate عبد العزيز جبران/السحاري row into one employee. وليد احمد was assigned to the أبها branch and shift. احمد علي غالب's join date was corrected to 2025-11-18 and his one-year contract runs 2026-02-07 → 2027-02-06, so his October/November records are now within employment. The office WhatsApp shift (10:00–18:00, 15-minute allowance) is a fourth company preset; the office remains Friday-off while branches and the factory are assigned all seven days.

## ZKTeco daily report import

Expand **Import ZKTeco daily report** on Attendance. Select a fingerprint shift and upload a CSV/XLSX daily report. Select worksheet/header row where needed and map the four columns: employee/device ID, Gregorian work date, check-in and check-out. Standard English/Arabic headers are detected; different export layouts can be mapped before revalidation. Dates must be explicit YYYY-MM-DD or typed Excel calendar dates; times use 24-hour HH:mm (typed Excel time values also work).

Set the optional **ZKTeco device user ID** on each employee when it differs from their employee number. Matching uses exact identifiers only; ambiguous or unknown identifiers produce row errors. Preview does not create attendance. Only valid rows are saved on explicit commit. Existing attendance requires a reviewed correction rather than silent replacement. Empty punch rows are held for absence review; missing one punch remains an exception. XLSX formulas are rejected. Import batches are retry-safe; employee/shift changes or newly locked payroll periods require a fresh preview. This supports exported daily reports, not a live device connection or raw punch-log interpretation.

Verification: full suite **132 tests passed**, TypeScript and production build passed. New cases cover all three schedules, exact allowance boundaries, pending manual days, explicit presence without fabricated punches, evidence requirements, overnight reporting, payroll protection, identifier matching, remapping, formula rejection and commit retry safety. All test data is fictional; no live employee attendance was imported. Changes remain local.

## Live ZKTeco MB20-VL pull — 22 November 2026

The HQ MB20-VL is now read over TCP 4370 instead of relying on exported daily files. The server job runs while the application process is online, at most once every `ZKTECO_SYNC_MINUTES` (default 5), and looks back `ZKTECO_LOOKBACK_DAYS` (default 60) days. Configuration is in `.env` (`ZKTECO_IP`, `ZKTECO_PORT`, `ZKTECO_LOOKBACK_DAYS`, `ZKTECO_SYNC_MINUTES`); leaving `ZKTECO_IP` empty disables the pull. The connection only reads the user-independent attendance log — it never writes users, clears the device log or changes terminal settings.

Employees are matched by their **ZKTeco device user ID** (`zktecoId`), not by name. Eight active HQ users are mapped. Three unnamed device users (IDs 6, 8 and 9) and two deleted IDs (1 and 20) are treated as former staff and ignored; their punches are counted, not imported. The pull is idempotent: device-created records for today and yesterday are refreshed when a later punch arrives, while manual, corrected and older records are skipped rather than overwritten, locked payroll periods are skipped, and a unique `sourceReference` prevents duplicates on repeated runs.

Punches are grouped into one record per employee and assigned work date: first punch is check-in, last is check-out, intermediate punches are retained in `devicePunches`. The active shift assignment decides the work date; the HQ assignment is 10:00–18:00, 15-minute allowance, Sunday–Thursday and Saturday. Punches far outside the shift window (for example an accidental 00:52 verification) are ignored rather than becoming a false arrival. A day with a single punch is stored as check-in-only or check-out-only and appears as a **missing punch** exception, not an automatic absence. No deduction, overtime or wage amount is created.

Backfilled evidence: 300 attendance records for 2026-09-24 → 2026-11-22 (51 distinct work dates), 0 duplicates, 23 missing-punch days, 132 late arrivals and 19 early departures calculated from the configured shift. The audit hash chain remained valid. `test/zkteco-sync.test.mjs` covers grouping, the since-date cut, existing-record and payroll-lock skips, stray-punch rejection, overnight attribution and retry safety; the full suite passed **161/161**.

For a cloud deployment, do not expose the terminal. Leave `ZKTECO_IP` empty on the cloud and run `scripts/zkteco-agent.mjs` on the office PC; it pushes punches to the token-protected `/api/device/punches` endpoint over HTTPS. See [device-agent.md](device-agent.md). The device stays LAN-only and the cloud never connects to it.
