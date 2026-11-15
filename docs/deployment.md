# Deployment, recovery and handover

## Hosting decision update, 15 November 2026

The owner replaced the local-only decision: the system is to be hosted on **Oracle Cloud Always Free** (Ubuntu 24.04, Ampere A1) behind public HTTPS, with a development copy left on the office PC. The database remains SQLite on the instance's own block storage. SQLite has no server component, so a "cloud database" means running the application on the instance rather than pointing a local process at a remote database file or network share. The step-by-step runbook is [deploy/README.md](../deploy/README.md); production gates 1–7 below still apply, in particular the Saudi-region and PDPL conditions.

## Owner hosting decision, 7 November 2026

The owner selected **keep it local for now**. Continue using this computer at `http://127.0.0.1:4310`, with the server bound to `127.0.0.1`. Remote hosting, cloud accounts and network exposure are deferred. The production gates below apply to a future deployment; this hosting decision does not approve unfinished HR calculations, company policies or retention decisions.

## Architecture decision, 7 November 2026

The supplied folder contained only the build brief. The local implementation uses Node 24, React 19, TypeScript, Vite, Node's SQLite driver, ExcelJS and installed Edge/Chromium for PDF rendering. Exact package versions are in `package-lock.json`. Node 24.20.0 is installed; official current Node 24.22.2 was verified in the legal/runtime register. Update the host before production. Node SQLite is currently a release-candidate API. No hosting service has been bought or configured.

SQLite makes the delivered app start without an external paid service. It uses WAL, foreign keys, unique keys, optimistic record versions, transactional workflows and append-only finance/leave/audit tables. It is suitable for a modest single-company, single-server pilot (target at most 100 concurrent directory reads, several administrators and roughly 2,000 employees; this scale has **not** been load tested). Store the database on a local fixed disk. Multiple servers and sustained concurrent writes require a separately planned PostgreSQL migration; do not copy SQLite files to a network share. Domain records have separate relational tables with typed validation and JSON payloads; the JSON design is not a ready-made PostgreSQL migration.

## Production gates

1. Obtain qualified Saudi review of the dated legal register, company work regulations, wage bases, leave accounting, disciplinary procedures and contract wording. Baseline research is not operational approval. Default financial blocking must remain in force. The deployment-only `HR_FINANCIAL_RULES_REVIEWED=true` switch is a review gate for controlled testing, **not a legal override or sufficient evidence of review**. The worksheet now supports evidence-backed, explicitly reviewed manual earnings, unpaid-time and sick-pay adjustments with a frozen policy/source fingerprint. Unreviewed lines cannot finalize, even with that deployment flag. Fully automatic purpose-specific proration and sick-pay calculations remain unfinished; the reviewed manual path is tested using fictional data only.
2. Approve PDPL purposes/legal bases, lawful retention, access responsibilities, rights handling, and hosting/transfer arrangements. This application alone cannot settle those decisions. Medical documents and any Ramadan applicability information require specific restrictions.
3. Choose an approved Saudi-region private VM or internal server and approved encrypted backup location. Obtain a current quote; no cost estimate is invented without a selected provider. Do not deploy actual personnel data to an unapproved region.
4. Install a current Node24 patch, Chromium/Edge and the exact dependencies with `npm ci`. Build with `npm run build`. Set process secrets outside source; restrict application directories to the service account. Encrypt the host disk and backups.
5. Put a supported HTTPS reverse proxy in front of the server. Set `SECURE_COOKIES=true`, `APP_ORIGIN=https://approved-host`, `HOST=127.0.0.1` for a local proxy and a non-default owner `SETUP_TOKEN` before remote enrollment. Forward only from the trusted proxy. Never expose port4310 directly. Configure upload limits, timeout, logs without request bodies, monitoring of `/api/health`, and a least-privilege service account.
6. Supervise the Node process using the organization's existing Windows service runner or Linux service manager. Scheduler execution depends on this process being online. Monitor last successful reminder/backup jobs; test catch-up after downtime.
7. Configure mail only after a real provider integration is implemented. Current notifications are in-app only; the UI must not report simulated mail delivery. The current password-reset handover uses an administrator-generated one-time token.

## Backups and recovery objectives

Proposed pilot objectives for owner approval: RPO24hours, RTO4hours, daily encrypted snapshots retained30days plus a monthly snapshot retained12months. These are proposed operational preferences, not statutory retention periods. This release creates daily backups when `BACKUP_PASSWORD` is configured; off-device replication, retention pruning and independent alerting are deployment responsibilities. The app's local storage key is included inside the password-encrypted backup. Keep the password independently recoverable by an authorized owner.

Use `npm run backup`. Copy successful encrypted archives to an approved independent location and restrict deletion rights. Verify restoration monthly into a new isolated directory. Jobs are disabled in the restored `.env`; all sessions and reset tokens are revoked. Check employee counts, issued-document snapshots, file decryption, audit chain and ledger totals, then destroy rehearsal copies under the approved retention procedure. The automated test evidence uses fictional data only. Never enable mail in a restoration test.

## Upgrade and rollback

Stop scheduled changes; take and verify an encrypted backup; preserve source, lockfile and the current build; run tests and schema migration against a restored copy; build and start the upgrade; check health and owner workflows. Do not run two application versions against the same DB during migrations. On failure, stop the new process, restore the verified backup into a new target, point configuration to that target and run the preserved source/build. Reconcile any writes made after the backup before reopening business operations. Preserve old keys, payroll snapshots and issued documents throughout.

## Access handover

The actual company database is left unenrolled. Its owner creates the first administrator at the private local setup screen. No owner identity, company registration number, bank data, signatory or password has been invented. Create named viewers using deliberate branch/module/field grants; export and printing require explicit grants. Enroll TOTP, store recovery procedures with the owner, test deactivation of another account, and verify that the last active administrator cannot be disabled.
