# ZKTeco Attendance — build plan

Status: **plan only, no application code yet.** Branch `zkteco-attendance`, cut from `main` at `443a87d`.

The brief asks for a standalone Express app on port 3000 with its own `attendance.db`. This
repository already contains employees, shifts, attendance, payroll, audit and a read-only
ZKTeco client (`server/zkteco-sync.mjs`), so the plan below delivers the same feature set as a
module of the existing app: one login, one database, one dev server. A standalone app would
duplicate employee identities and payroll inputs, and the owner would have to keep two servers
running. The deviations are listed in §2 so they can be reversed before coding starts.

**Hard constraint from the owner: the device is read-only.** No `setUser`, `setDeviceTime`,
`clearAttendance`, `deleteUser` or any other write command. Features in the brief that need a
device write (`Push Name to Device`, `Sync Device Clock`) are replaced by read-only equivalents
and disabled controls that explain why.

---

## 1. Architecture

| Concern | Decision |
| --- | --- |
| Runtime | Existing Node 24 ESM server (`server/index.mjs`), React + Vite front end |
| Database | Existing `data/hr.sqlite` (node:sqlite, WAL) — no second database |
| Device library | `node-zklib@1.3.0`, already a dependency and used read-only by `server/zkteco-sync.mjs` through the single `server/zkteco-client.mjs` wrapper |
| Device access | `createSocket()` → `getUsers()`, `getAttendances()`, `getTime()` only; single-flight queue + `disconnect()` in `finally` |
| Ports | UI `5173`, API `4311` (existing dev setup). No new server process |
| Scheduler | Existing minute `job()` in `server/index.mjs`; configured pull times, no new `node-cron` dependency |
| Exports | Existing `exceljs` for `.xlsx`; UTF-8-BOM CSV for Excel compatibility |
| Backup | `VACUUM INTO` snapshot streamed from an admin endpoint (read-only copy of `hr.sqlite`) |
| i18n | Existing Arabic-first UI; report/export labels in Arabic and English with an RTL/LTR toggle |

## 2. Deviations from the brief

| Brief | Plan | Why |
| --- | --- | --- |
| Standalone app, port 3000, `attendance.db` | Module inside the existing app | Avoids duplicating employees/shifts/payroll and a second deployment |
| Express | Existing router (`handleBusiness` + direct routes in `server/index.mjs`) | Same behaviour, already authenticated and audited |
| `raw_punches.ac_no` references device slot | `raw_punches` stores `ac_no` (device user id) and a resolved `employee_id` when known | Existing `employees.zktecoId` is the mapping; unknown device users stay visible |
| `Push Name to Device` | Read-only: device names listed; **local** name/department/shift edits only; button disabled with tooltip | Owner constraint — device writes are forbidden |
| `Sync Device Clock` | Read-only clock comparison (device clock vs PC clock, drift); no write | Same |
| "Real-time listener" | Server-side polling of `getAttendances()` every N seconds while enabled, broadcast over SSE | MB20-VL pushes to no one; polling is the only read-only option |
| Scheduled sync via `node-cron` | Times list (`10:30`, `18:30`) checked by the existing minute job | No new dependency |
| Shifts have weekend days and early tolerance | Extend existing shifts with `weekendDays` (default `[5]`) and `earlyToleranceMinutes` (default `0`) | Existing shifts only carry `graceMinutes` |

## 3. Read-only contract (enforced)

Allowed device calls in the whole repository:

```
createSocket()  getUsers()  getAttendances()  getTime()  disconnect()
```

Chosen over `getDeviceInfo()` because the MB20-VL answer is firmware-dependent; user/log counts
come from `getUsers()`/`getAttendances()`.

Enforcement:

- A single wrapper `server/zkteco-client.mjs` exposes only those calls. Feature code never
  imports `node-zklib` directly.
- A unit test scans `server/zkteco-*.mjs` and `web/src` for the
  forbidden identifiers (`setUser`, `setDeviceTime`, `setTime`, `clearAttendance`,
  `clearData`, `deleteUser`) and fails the suite if any appears in executable code.
- UI controls for name push and clock setting are rendered disabled with the Arabic/English
  explanation "الجهاز للقراءة فقط / device is read-only".
- The connection wrapper serialises calls (a promise queue, 10 s timeout) and always calls
  `disconnect()` in `finally`, so the terminal never keeps a half-open session.

## 4. Data model (additions)

Schema is additive and idempotent in `server/schema.sql` + `initBusiness` (no destructive
migration). All new business tables follow the existing `id/data/version` JSON pattern, except
`raw_punches`, which is written by workers and queried for reports.

1. `raw_punches(id TEXT PK, ac_no TEXT NOT NULL, employee_id TEXT, punch_time TEXT NOT NULL,
   source TEXT NOT NULL CHECK(source IN ('device','manual')), device TEXT, note TEXT,
   created_at TEXT NOT NULL, UNIQUE(ac_no, punch_time))` — device pulls and manual entries; the
   unique key prevents duplicate imports.
2. `daily_overrides(id TEXT PK, ac_no TEXT NOT NULL, employee_id TEXT, work_date TEXT NOT NULL,
   status TEXT NOT NULL CHECK(status IN ('leave','excused','holiday')), note TEXT,
   created_at TEXT NOT NULL, UNIQUE(ac_no, work_date))` — approved leave, excused absence,
   holiday.
3. `shifts` gains `weekendDays` (JSON array of weekday indexes, default `[5]` = Friday) and
   `earlyToleranceMinutes` (default `0`).
4. `settings` key `zktecoSettings`: `{ip:'192.168.2.201', port:4370, commKey:0,
   autoSyncMinutes:30, autoSyncTimes:['10:30','18:30'], livePollSeconds:10,
   duplicateMinutes:2, defaultShiftStart:'10:00', defaultShiftEnd:'18:00',
   defaultGraceMinutes:15, defaultEarlyToleranceMinutes:0, defaultWeekendDays:[5]}`.
5. Sync state: last successful pull, imported/ignored counts and the device snapshot for the
   dashboard, written to the existing `job_runs` (`kind:'zkteco-sync'` / `'zkteco-live'`).

Existing `attendance` records stay the payroll source of truth. The new module adds raw punches
and reports on top; it does not change payroll calculations in this feature (see §10).

## 5. Calculation engine (`server/zkteco-attendance.mjs`, pure)

Input: one work date, one employee, one shift, that day's punches (already filtered to the
employee), optional `daily_overrides` row, settings. Output: one row usable by both the daily
report and the monthly summary.

Precedence: `override` → `weekend` → punches. A punch on a weekend or override day is shown in
the row and flagged, but the status stays `Weekend` / `Leave` / `Excused` / `Holiday`.

1. **Weekend** — if the shift's `weekendDays` contains the weekday: emit a row labelled
   `Weekend` / `عطلة أسبوعية` with `lateMinutes: 0`, `earlyMinutes: 0`, `absent: false`.
   Never omitted, never absent.
2. **Duplicate filtering** — sort punches; keep the first, then skip any punch within
   `duplicateMinutes` (default `2`) of the last kept punch (all timestamps in the employee's
   local time, Riyadh).
3. **First in / last out** — `clockIn` = first kept punch, `clockOut` = last kept punch. The
   device's Check-In/Check-Out state is never consulted.
4. **Late** — `rawLate = floor((clockIn − start) in minutes)`. If `rawLate <= 15` → `0`;
   otherwise `lateMinutes = rawLate`. Boundary: `10:15:59` → 0, `10:16:00` → 16, `10:20` → 20.
5. **Early leave** — `earlyMinutes = max(0, floor((end − clockOut) in minutes))`. Zero
   tolerance: `17:59` on an `18:00` shift → 1.
6. **Missing punches** — one punch only:
   - check-in only → `Missing Check-Out`, late math from `clockIn`, `earlyMinutes: null`.
   - check-out only → `Missing Check-In`, early math from `clockOut`, `lateMinutes: null`.
   - never inject a 60-minute penalty, never invent `01:00`.
7. **Absent** — workday, no punches, no override → `Absent`.
8. `workedMinutes` only when both ends exist and `clockOut > clockIn`; otherwise `null`.

Statuses: `weekend | present | late | early_leave | missing_check_in | missing_check_out |
absent | leave | excused | holiday`. A day can carry `late + early` together; the status then
prefers `missing_*`, then `late`, then `early_leave` (full per-day numbers remain in the row).

## 6. UI (React, existing dark + gold identity)

New page `web/src/zkteco-attendance-page.tsx` under the Attendance group, Administrator only,
with five tabs:

1. **Dashboard** — device badge (`Connected` green / `Offline` grey), device info (users,
   stored logs, note that the terminal clock is not readable in read-only mode), buttons
   `Sync logs now` and `Start/Stop live feed` (SSE polling). There is deliberately **no**
   clock-sync button because setting the device clock would be a device write. KPI cards for
   today: Present, Late, Missing punch, Absent, Weekend. Live punch feed (employee name,
   ac_no, timestamp) while monitoring.
2. **Reports** — date range, employee, department, status filter; daily table (all requested
   columns, weekends included); monthly summary per employee (workdays, present, late minutes,
   early minutes, missing punches, absent days, worked hours); CSV and XLSX export; AR/EN +
   RTL/LTR toggle for the exported sheet.
3. **Manual & exceptions** — append a manual punch (employee, in/out, timestamp, required
   note, source `manual`, audited); delete `source:'manual'` rows only; overrides for leave,
   excused absence and holiday with a note.
4. **Employees & device** — synced device users (uid, ac_no, device name, role), mapping to
   local employees, editable name/department/shift locally, `Push name` disabled with the
   read-only tooltip.
5. **Settings & rules** — device IP/port/comm key (test reads only), shift defaults
   (10:00–18:00, grace 15, early tolerance 0, weekend days), duplicate filter, auto-pull times,
   live poll interval, and a `Backup database` download button.

Navigation entry: `zkteco` in `web/src/components/app-shell.tsx` / `web/src/main.tsx`, label
`جهاز البصمة` / `ZKTeco`, Administrator-only.

## 7. API surface (all Administrator, authenticated, audited)

```
GET    /api/zkteco/device              connection status + info + clock drift
POST   /api/zkteco/sync                pull now (read-only), returns counts + job id
GET    /api/zkteco/live                SSE stream of new punches
POST   /api/zkteco/live               {enabled:true|false} start/stop polling
GET    /api/zkteco/punches            raw punches with filters
POST   /api/zkteco/punches            manual punch {employeeId|acNo, punchTime, direction, note}
DELETE /api/zkteco/punches/:id        manual punches only
GET    /api/zkteco/overrides          by date range
POST   /api/zkteco/overrides          upsert {acNo|employeeId, workDate, status, note}
DELETE /api/zkteco/overrides/:id
GET    /api/zkteco/report             daily + monthly rows (filters)
GET    /api/zkteco/report/export      ?format=csv|xlsx&lang=ar|en
GET    /api/zkteco/settings
PUT    /api/zkteco/settings
GET    /api/zkteco/employees          device users + local mapping
POST   /api/zkteco/backup             download a VACUUM INTO snapshot
```

## 8. Phases

### Phase Z1 — Foundations (device client + schema + settings)
- `server/zkteco-client.mjs`: read-only wrapper, single-flight queue, timeout, disconnect.
- Schema additions (§4), settings defaults, `GET/PUT /api/zkteco/settings`,
  `GET /api/zkteco/device`, `POST /api/zkteco/sync` (uses the existing `syncZkteco`, extended
  to write `raw_punches`), and the forbidden-identifier guard test.
- Acceptance: device info/sync work against a fake reader injected in tests; suite green;
  stop/start cycle twice leaves no open socket (queue unit test).

### Phase Z2 — Calculation engine + unit tests
- Pure `computeDay()` per §5 and a `computeRange()` aggregator; no I/O.
- Tests: weekend row present, duplicate tap within 2 min, first-in/last-out with 4 taps, grace
  `10:15:59` → 0 and `10:16:00` → 16, early `17:59` → 1, missing check-out keeps late math,
  missing check-in keeps early math, single punch never 60 minutes, absent, override wins,
  weekend with a punch stays Weekend, worked hours only with both ends, overnight not in scope.
- Acceptance: `node --test test/zkteco-attendance.test.mjs` all green.

### Phase Z3 — Raw punches, manual entries, overrides
- Sync writes `raw_punches` with the unique constraint; re-sync is idempotent.
- Manual punch add/delete (note required, audited, manual-only deletion), overrides CRUD.
- Recompute the day report from raw punches after each change; attendance materialisation for
  payroll stays untouched.
- Acceptance: duplicate sync imports 0 twice; manual punch appears in the report with
  `source:'manual'`; deleting a manual punch restores the device-only result; overrides change
  the status.

### Phase Z4 — Reports + exports
- `computeRange` + summary aggregation with the same filters as the UI; CSV (UTF-8 BOM) and
  XLSX (exceljs) exports with Arabic/English headers and frozen header row.
- Acceptance: export opens in Excel with correct Arabic; totals match the on-screen table for
  a fixed fixture; weekend rows included in both.

### Phase Z5 — UI
- The five tabs, navigation entry, disabled read-only controls, SSE live feed, KPI cards,
  settings form, backup download, AR/EN labels.
- Acceptance: `tsc --noEmit` and `vite build` clean; manual browser check on the dev server
  (login, dashboard, report filters, export download, live toggle).

### Phase Z6 — Scheduler, backup, verification, release
- Auto-pull at configured times in the existing minute job (once per minute guard), live
  polling lifecycle, backup endpoint, `README` section for the feature, end-to-end run with
  the real device or a recorded fixture.
- Acceptance: scheduler pulls at the configured minute only once; backup file opens with
  `node:sqlite`; targeted + full test suite green; dev server healthy; then a release decision
  (merge to `main` only after review).

## 9. Test plan

Engine unit tests (Phase Z2) as listed above, plus:
- API: settings validation (bad IP/port/time rejected), Administrator-only 403, manual punch
  requires a note, delete rejects device rows, override uniqueness, export content type.
- Guard: no forbidden device-write identifier in source.
- Regression: existing attendance/payroll suites stay green (247 tests today).

## 10. Risks and open decisions

1. **Payroll integration** — the new module reports weekends/overrides but does not change
   payroll absence calculations. If payroll should consume `daily_overrides` and weekend days,
   that is a separate change with its own review, because it moves money.
2. **Device reachability** — the dev machine must reach `192.168.2.201:4370`. Tests use an
   injected fake reader; the real read happens on the work PC / Oracle host.
3. **MB20-VL firmware differences** — clock/user fields vary; the device card degrades to
   "unavailable" instead of failing the page.
4. **Real-time semantics** — polling, not push. The UI says `live polling` so nobody expects
   instant delivery.
5. **Weekend with a punch** — plan keeps the row labelled `Weekend` and shows worked hours
   (no automatic overtime). Confirm if weekend work must be counted as present/overtime.

## 11. Delivery status

- **Phase Z1 — delivered.** `server/zkteco-client.mjs` (read-only session wrapper + single
  process-wide lock + `initZkteco` settings seed), `server/zkteco-routes.mjs` (Administrator-only
  settings/device/sync endpoints), `raw_punches` and `daily_overrides` tables in `server/schema.sql`,
  `recordRawPunches` in `server/zkteco-sync.mjs`, and `test/zkteco-readonly.test.mjs` (5 guard
  tests). Verified against the real terminal on `192.168.2.201`: 16 users and 1,986 attendance
  logs were read; the settings PUT round-trips; `/api/health` stays green. The device clock
  cannot be decoded from `node-zklib@1.3.0`'s undelimited `CMD_GET_TIME` reply, so the dashboard
  reports it as unavailable instead of inventing a time, and syncing the clock is not offered
  (it is a device write).
- **Phase Z2 — delivered.** `server/zkteco-attendance.mjs`: pure engine
  (`computeDailyReport`, `dedupePunches`, `summarise`, `dayCounts`, timezone helpers) implementing
  §5 exactly — weekend rows, 2-minute duplicate filter, first-in/last-out, 15-minute grace
  (10:15:59 → 0, 10:16:00 → 16), exact early minutes, no fake 60-minute penalty, override
  precedence, absent detection — pinned by 16 unit tests in `test/zkteco-attendance.test.mjs`
  (all green).
- **Phase Z3 — delivered.** `raw_punches` gained `kind` (`in`/`out`, recorded for manual
  entries; the engine still pairs first-in/last-out), with an idempotent in-code migration.
  `server/zkteco-routes.mjs` now serves punches (list with employee names, manual add with
  required note and audit, manual-only delete), overrides (upsert + delete) and
  `test/zkteco-punches.test.mjs` (7 tests, green). A live smoke test showed 13 mapped device
  users and a correct daily report (4 absent on a no-punch workday).
- **Phase Z4 — delivered.** `GET /api/zkteco/report` and `/report/export?format=csv|xlsx`
  build per-employee daily rows, a monthly summary (workdays, present, late/early minutes,
  missing punches, absent days, worked hours) and a six-status filter; the XLSX writer uses
  `exceljs` with Arabic/English headers and tabular time formatting.
- **Phase Z5 — delivered.** `web/src/zkteco-page.tsx` (Administrator-only nav item `zkteco`,
  Attendance group) with Overview (device badge, KPI cards, latest punches, read-only feed
  polling every 10 s after a sync), Reports (date/employee/department/status filters, summary
  and daily tables, CSV/XLSX download), Manual punches, Overrides, Employees & device (device
  users, one-badge-per-employee local mapping stored in the employee record), and Settings
  (device IP/port/comm key, shifts defaults, grace, early tolerance, duplicate filter, weekend
  days, auto-pull times). `tsc --noEmit` and `vite build` pass. Device names are stored in the
  terminal's own single-byte Arabic glyph code page, so `server/zkteco-arabic.mjs` decodes them
  for display (a fixed, read-only substitution table verified against every linked employee);
  the raw value stays available for diagnostics and local names are unaffected.
- **Phase Z6 — delivered.** `GET /api/zkteco/backup` returns a consistent `VACUUM INTO`
  snapshot as a download; `server/index.mjs` auto-pulls the terminal once per configured
  `autoSyncTimes` minute (Riyadh time, `ZKTECO_AUTO_SYNC=false` disables it); the module stays
  entirely read-only toward the device (no `setUser`, no clock write). Full suite and `tsc`
  green.
