# ZKTeco attendance — branch `zkteco-attendance`

Read-only ZKTeco attendance for Deep HR: the MB20-VL terminal is only ever *read*, punches are stored locally, daily rows are calculated by a pure engine, and the administrator works from a dedicated UI tab. This file is the branch guide for reviewers and operators; the full design and delivery notes live in [ZKTeco-Attendance-Feature.md](ZKTeco-Attendance-Feature.md).

**Base:** `main` at `443a87d`. **Commits:** `e893f46` plan → `b2c61e1` Z1 → `b48a7e7` Z2 → `a5510c0` Z3 → `28d5f98` Z4–Z6 → `790d8e5` README. No `main` files outside the ones listed below were changed.

## What this branch adds

| Area | File | What it does |
| --- | --- | --- |
| Device client | `server/zkteco-client.mjs` | Single-flight read lock, `timeout`/`inport`, always `disconnect()` in `finally`. Exposes only `getUsers`/`getAttendances` — no enroll, no name push, no clock write. |
| Calculation engine | `server/zkteco-attendance.mjs` | Pure, testable: weekend rows, 2-minute duplicate filter, first-in/last-out (latest session wins per column), 15-min grace, exact early minutes, missing check-in/out, absent, local overrides, per-employee dated shift assignments. |
| API + data | `server/zkteco-routes.mjs`, `server/index.mjs`, `server/schema.sql` | Settings, device probe, sync, punches, report/export, overrides, employee mapping, backup; auto-pull scheduler. |
| UI | `web/src/zkteco-page.tsx`, `web/src/shift-bulk-dialog.tsx` + `web/src/main.tsx` | Administrator-only "ZKTeco attendance" tab: overview/device KPIs + live feed, reports, manual punches, overrides, employees & device mapping, settings. **Bulk assign** on the Shifts page assigns one shift to many employees (start date, weekdays, optional end date) and archives each employee's previous active assignment first. |
| Tests | `test/zkteco-*.test.mjs` | 46 tests: engine rules (19), sync/idempotency (10), API + manual-punch audit (10), read-only guards (7). |

The report spans **every day of the requested range** for every active mapped employee (and for any device badge with punches), not just days with a fingerprint: days without a punch appear as `absent`, and configured weekend days (default Friday) appear as `weekend` — labelled **عطلة أسبوعية / Weekly off** in the UI. Archived employees drop out of the report.


New tables (created by `initZkteco` in `server/db.mjs`, idempotent): `raw_punches` (device + manual punches, `UNIQUE(ac_no, punch_time, source, kind)`), `daily_overrides` (`UNIQUE(employee_id, work_date)`). The badge link is stored on the employee (`zktecoAcNo`, plus a resolvable `zktecoId` in API responses); `employees.ac_no` stays read-only legacy.

## Read-only guarantee

- Every call on the terminal is a read. There is **no** write path: no `setUser`, no `setTime`, no door/lock command anywhere in the branch (`test/zkteco-readonly.test.mjs` guards the settings contract and route registration).
- "Sync logs now", the scheduler, and the live feed all just call `getAttendances` with a cursor and insert into `raw_punches`.
- Manual punches and corrections stay in the local database with `source='manual'` — they never reach the device. Deleting a manual punch deletes only the local row (and audits it); device-synced punches cannot be deleted.
- **Backup database** takes a `VACUUM INTO` snapshot of the local SQLite file and downloads it; nothing is written back to the terminal.

## Run it

```bash
npm install
npm run dev          # API http://127.0.0.1:4311 + Vite UI http://127.0.0.1:5173
```

`scripts/dev.mjs` starts the server with the dev database (`DATABASE_PATH=data/dev-hr.sqlite`) and jobs disabled (`JOBS_DISABLED=true`, `ZKTECO_AUTO_SYNC=false`) so a dev machine never pulls from the terminal in the background. For a production-like run use `npm start` (defaults to port 4310 and `data/hr.sqlite`).

Then open **ZKTeco attendance → Settings** (Administrator account) and set:

- IP: `192.168.2.201`
- Port: `4370`
- Comm key: `0`
- Timeout: `10000` ms
- Shifts (default `10:00–18:00`), grace minutes `15`, duplicate window `2` minutes, weekend day `Friday` (`defaultWeekendDays:[5]`)
- Auto-pull times (Riyadh, `HH:MM` list) — default `10:30`, `18:30`; set `ZKTECO_AUTO_SYNC=false` to disable.

Use **Sync logs now** for the first import, then map each device user to a local employee under **Employees & device** (`badge → employee`). The overview shows device status, today's KPIs, mapped/unlinked counts, and the latest punches (live feed polls every 10 s after a sync).

## Remote access over the internet

The MB20-VL only listens on the office LAN (`192.168.2.201:4370`). When the Deep HR server is hosted outside that network, keep a reverse SSH tunnel open from the office Windows PC:

```bash
ssh -N -o BatchMode=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=3 -o ExitOnForwardFailure=yes -R 127.0.0.1:14370:192.168.2.201:4370 ubuntu@84.8.115.58
```

On the server set `ZKTECO_IP=127.0.0.1` and `ZKTECO_PORT=14370`; the server then reads the terminal through the tunnel exactly like a local device. On the office PC, `scripts/zkteco-tunnel.vbs` runs the same command in a retry loop and hides its window (`wscript.exe //B`), which avoids the visible Terminal window caused by `-WindowStyle Hidden` on Windows 11. A log-on scheduled task can run it automatically:

```powershell
Copy-Item "scripts\zkteco-tunnel.vbs" "$env:USERPROFILE\.deep-hr\zkteco-tunnel.vbs" -Force
$action = New-ScheduledTaskAction -Execute 'wscript.exe' -Argument ('//B "' + "$env:USERPROFILE\.deep-hr\zkteco-tunnel.vbs" + '"')
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1)
Register-ScheduledTask -TaskName 'DeepHR-ZKTeco-Tunnel' -Action $action -Trigger $trigger -Settings $settings
```

## API surface

All endpoints are behind the normal session + Administrator guard except the regular login. `GET`/`PUT /api/zkteco/settings`, `GET /api/zkteco/device`, `POST /api/zkteco/sync`, `GET /api/zkteco/report?from&to`, `GET /api/zkteco/report/export?format=csv|xlsx&lang=ar|en` (Excel exports one worksheet per employee plus a summary sheet), `GET|POST /api/zkteco/punches`, `DELETE /api/zkteco/punches/:id` (manual only), `GET|POST /api/zkteco/overrides`, `DELETE /api/zkteco/overrides/:id`, `GET /api/zkteco/employees`, `POST /api/zkteco/employees/map`, `GET /api/zkteco/backup`.

## Calculation rules (summary)

| Rule | Behaviour |
| --- | --- |
| Weekend | Shift-weekend days produce a `weekend` row with no required minutes, even when nobody punches; the UI labels it **عطلة أسبوعية / Weekly off**. |
| Per-employee shift | Each date resolves the effective shift assignment (start date, optional end date, weekdays) from **Shifts → Employee assignments**, falling back to the employee's own shift and then the terminal defaults. The report carries the resulting shift name per row. |
| Duplicates | Punches within 2 minutes of the previous one are ignored. |
| First in / last out | Earliest check-in and latest check-out of the day (if a second session starts later than the last out, the latest session wins). |
| Grace | Up to 15 minutes after shift start is not late; the first minute past grace is minute 16. |
| Early leave | Exact minutes between out and shift end; no rounding beyond one decimal in totals. |
| Missing | One missing direction shows `Missing Check-In/Out` and computes what can be computed — no invented 60-minute minutes. |
| Absent | No punch on a working day → `absent` (overridable locally). |

## Tests and verification

```bash
node --test test/zkteco-attendance.test.mjs test/zkteco-sync.test.mjs test/zkteco-api.test.mjs test/zkteco-readonly.test.mjs
node --test                     # full suite (290 tests at delivery)
npx tsc --noEmit
cd web && npx vite build        # production bundle
```

Verified against the real terminal at delivery: 16 users / ~1,986 logs read, 13 mapped employees, mapping round-trip `5 → 20 → 5`, backup download 57,925,632 bytes, report endpoint 200 (13 rows).

## Known limitations / notes

- Device user names arrive from the MB20-VL in its own legacy encoding; the API/UI decode them to Arabic via the derived `server/zkteco-arabic.mjs` table (mapping still keys on `acNo`).
- Shift assignments with overlapping windows for the same employee are rejected with `409`; the bulk-assign dialog archives each employee's previous active assignment before creating the new one, so it never trips that guard.
- The live feed is polling (`/api/zkteco/punches` every 10 s) after an initial sync — the MB20 has no push/adms contract; nothing is installed on the device.
- Auto-pull runs only when jobs are enabled (production `npm start`); the dev entry point disables it on purpose.
- Login throttle is DB-backed (12 per IP / 8 per email in 15 minutes); rapid repeated logins return `429` until the window resets — not a branch bug.
- No hours→payroll bridge is included; `employee_salary_history`/payroll stays untouched.

## Merge checklist

1. Review `git diff main...zkteco-attendance`; expect the files in the table above plus the `schemas`/bootstrap wiring in `server/index.mjs` and `server/db.mjs`, and the nav/page wiring in `web/src/main.tsx`.
2. On the target host ensure `zkteco-js` deps install (already in `package.json`/lockfile) and the HR host can reach `192.168.2.201:4370` (TCP).
3. Merge with `--no-ff` into `main` (same flow as previous releases), then verify `GET /api/health` and a single manual **Sync logs now** before enabling the scheduler.
