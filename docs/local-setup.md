# Running Deep HR System locally

The application is a single Node.js 24 process with SQLite and local encrypted
file storage. No cloud service is required.

## First-time setup

1. Install Node.js 24 (or use an existing runtime by setting `DEEP_HR_NODE`).
2. Copy `.env.local.example` to `.env.local` and set:
   - `BACKUP_PASSWORD`: at least 16 characters (32+ random recommended) and store it separately.
   - `BACKUP_DIRECTORY`: preferably a folder on another disk or a synced folder, not the repository itself.
   - `ZKTECO_IP`/`ZKTECO_PORT`: the office terminal address, e.g. `192.168.2.201:4370`.
   - For LAN access from other office computers, change `HOST` to `0.0.0.0`, set
     `APP_ORIGIN` to the server's LAN URL (for example `http://192.168.1.10:4310`),
     and allow TCP port 4310 in Windows Firewall. Keep the service on the trusted office network.
3. Run `npm run start:local` (or double-click `Start-DeepHR.cmd`). The launcher
   loads `.env.local`, builds `web/dist` if missing, and starts the production server.
4. Open <http://127.0.0.1:4310> and complete owner enrollment. The real database
   is `data/hr.sqlite`; it is separate from the development database.

## Development vs local mode

- `npm run dev` uses `.env`, the development database (`data/dev-hr.sqlite`), port 4311,
  Vite at 5173, and disables jobs. Do not use it for real records.
- `npm run start:local` uses `.env.local`, the production-style database, port 4310,
  and serves the built `web/dist` interface. It never starts the file watcher.

## Documents and OCR

- Word forms and PDF printing work through Microsoft Word on Windows (detected in `/api/health`).
- Text PDF and DOCX resumes parse without extra tools.
- `.doc` resumes fall back to Microsoft Word on Windows when LibreOffice is not installed.
- Scanned resumes/images require Tesseract OCR and Poppler (`pdftoppm`); without them those
  documents stay marked as needing OCR. Installing LibreOffice is optional on Windows.

## Backups and auto-start

When `BACKUP_PASSWORD` is configured and jobs are enabled, the running server creates a
daily encrypted `.amhr` backup in `BACKUP_DIRECTORY`. Copy those files off the server disk
regularly. The backup includes the storage encryption key, so keep the password separately.

For unattended startup, create a Windows Task Scheduler task at logon/startup that runs
`Start-DeepHR.cmd` from the repository folder, or run the process under a service wrapper.
If Node is not on PATH, set `DEEP_HR_NODE` to the full path of `node.exe` before starting.
Do not copy SQLite files to a network share or run multiple server processes against the same database.

## Optional local tools

- Tesseract + Poppler: OCR for scanned resumes/images.
- LibreOffice: alternative Word-to-PDF conversion or Linux deployment; not required on Windows with Word.
- Microsoft Edge: optional PDF browser rendering if configured with `PDF_BROWSER_PATH`.
