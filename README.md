# Deep HR System / نظام ديب للموارد البشرية

Arabic-first HR workspace for a single company. This repository includes the working local application, server-side authorization, SQLite migrations, encrypted file storage, fictional demonstration data, imports and HR workflows. **This is a development release. The complete production acceptance brief is not yet satisfied.** See [PROGRESS.md](PROGRESS.md) for precise status and known limits.

Company identity is not baked into the build. Owner enrollment asks for the company name, and Settings stores it; the committed defaults are neutral placeholders.

## Start on this Windows computer

1. Use Node.js 24 LTS (24.22.2 or newer supported 24.x patch recommended). Dependency manifests and the lockfile are included; run `npm ci` if `node_modules` is absent.
2. Run `npm run build` after changing the interface.
3. Run `npm start`, then open <http://127.0.0.1:4310>.
4. Complete owner enrollment. There is no default administrator or permanent password. Use an individual business email and a password of at least 12 characters. Setup is available only until the first account exists.
5. The workspace starts empty. The explicit demonstration action adds fictional records only to an empty employee database and marks the database as demonstration. Use a new database for actual company records.

`npm start` serves the built interface (build it first with `npm run build`). It does not reinstall or publish the application. `npm run dev` runs the API at 4311 and Vite at 5173 while developing. The default listener is loopback only; it is not accessible from the internet or other computers.

For a local production-style run that keeps its settings separate from development, copy `.env.local.example` to `.env.local`, set `BACKUP_PASSWORD`, then run `npm run start:local` (or `Start-DeepHR.cmd`). See [docs/local-setup.md](docs/local-setup.md) for local configuration, backups, LAN access, auto-start and optional OCR/LibreOffice tools.

Owner decision, 7 November 2026: keep the system local for now. Remote deployment is deferred.

## Data and configuration

- `data/hr.sqlite`: persistent company database, WAL and relational constraints. Keep it on a **local fixed disk**; SQLite must not run on a network share. The application is designed for one server and modest company workloads, not multiple application replicas.
- Encrypted snapshots (`*.amhr`) are the only database artefacts that may ever be committed, and only deliberately with `git add -f`: they are AES-256-GCM encrypted and useless without the backup password. Never commit `data/hr.sqlite`, its WAL files or `data/storage.key`.
- `data/hr-archive.sqlite`: separate register of former employees (retired, resigned, dismissed). `npm run archive -- add <identity>` snapshots the employee, records the departure and archives the working record; `list` and `remove` review or reverse it. Encrypted backups include this database.
- `data/storage.key`: AES-256-GCM attachment and MFA-secret encryption key. Protect it and back it up; losing it makes encrypted content unreadable.
- `storage/*.enc`: encrypted private uploads. No public upload directory is served.
- `.env.example`: configuration template without credentials. Copy to `.env` only when needed. Never commit real secrets or personnel records.
- `server/schema.sql` and `server/db.mjs`: idempotent first schema migration. Future changes require explicit versioned migrations and restore rehearsal before upgrade.

## ZKTeco attendance (read-only)

The ZKTeco MB20-VL module runs inside the same server and UI — no second application or cloud service. Install `zkteco-js` (already in `package.json`) and point it at the terminal under **ZKTeco attendance → Settings**: IP `192.168.2.201`, port `4370`, comm key `0`, timeout `10000 ms`.

- Every device call is a read (`getUsers`, `getAttendances`) behind one process-wide lock, and the socket always disconnects in `finally`. There is deliberately no enrollment, name-push or clock-sync call: the terminal is never written.
- Manual punches are stored locally with `source='manual'` and an audit entry; deleting them never touches device history. Badge↔employee mapping is stored on the local employee record only.
- Pulls run on **Sync logs now**, or automatically at each `autoSyncTimes` minute (Riyadh time, default `10:30`/`18:30`); set `ZKTECO_AUTO_SYNC=false` to disable auto-pull. Scheduled runs require jobs enabled (the dev script sets `JOBS_DISABLED=true`).
- Reports export to CSV/XLSX from the Reports tab; **Backup database** downloads a consistent `VACUUM INTO` snapshot of the local database (nothing is read back into the device).
- Tests: `node --test test/zkteco-attendance.test.mjs test/zkteco-sync.test.mjs test/zkteco-api.test.mjs test/zkteco-readonly.test.mjs`. Design and delivery notes live in [ZKTeco-Attendance-Feature.md](ZKTeco-Attendance-Feature.md); the branch guide is [README-zkteco-attendance.md](README-zkteco-attendance.md).

## Back up and restore

Set a strong `BACKUP_PASSWORD` using the host secret manager or the process environment. `npm run backup` takes an online SQLite snapshot and encrypts the database, private uploads and storage key in an authenticated `.amhr` archive. When the running server has this variable, its background worker attempts a daily backup and reports status in Settings; failed attempts retry after an hour. Reminders run each minute while the server is running, independently of any browser.

Restore only into a new isolated directory:

```powershell
npm run restore -- "backups\BACKUP_FILE.amhr" "H:\HR System\restore-rehearsal"
```

The restore process rejects existing targets, checks the database, clears sessions and reset tokens, rewrites private-file paths, and writes a configuration with `JOBS_DISABLED=true`. Keep jobs and all delivery integrations disabled during a rehearsal. Review [deployment.md](docs/deployment.md) before using actual company records.

## Security and access

Administrator and Viewer are login roles, independent of employees. Viewer writes fail on the server. Salary, identity, bank, medical, attachment, report/export and print grants are separate. Branch/module restrictions apply to server reads, detailed records and exports. Auth uses scrypt passwords, opaque hashed sessions, rate limits, strict same-site HttpOnly cookies and origin checks. Administrator TOTP MFA can be enrolled using the account controls/API. Reset tokens are one-time and expire after 30 minutes; an administrator generates them for secure delivery. An owner with local database access can use `node scripts/recover-owner.mjs owner@company.example` if all account access is lost; this does not remove MFA. No email delivery is simulated.

HTTPS with secure cookies, a secret manager, disk encryption, OS file permissions, supervised jobs and approved hosting/retention arrangements are required for production. No live wage-transfer, Qiwa, GOSI, POS, SMS or email-provider integration is claimed. A local Al Rajhi WPS-format salary file can be exported from a locked payroll for the company to review and upload, and attendance punches can be pulled from the configured ZKTeco terminal on the local network.

## Validation and guidance

Run `npm test` for meaningful calculation, permission and workflow tests; `npm run build` for the production interface. Read [administrator guide](docs/guide.md), [legal register](docs/legal-register.md), [policy schema](docs/policy-schema.md), [deployment](docs/deployment.md) and [acceptance status](PROGRESS.md). The user guides and acceptance checklist distinguish manual review from unimplemented automation. The official rule review is dated 7 November 2026. Company-specific legal and wage-basis questions remain open; financial posting/finalization is blocked by default.
