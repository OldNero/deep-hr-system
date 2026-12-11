# Oracle Cloud Always Free deployment

Two things live in this file: **section 0 records the instance as it actually runs**,
verified on the live host; sections 1–9 are the runbook for rebuilding it. Keep
section 0 current — earlier revisions of this file described a 4 OCPU / 24 GB shape
that was never provisioned, and sizing decisions were made against it by mistake.

This file never contains credentials.

## 0. Current production instance (verified 7 December 2026)

| | Value |
|---|---|
| Provider / shape | Oracle Cloud Always Free, `VM.Standard.A1.Flex` (Ampere ARM) |
| CPU | **1 OCPU** — `nproc` reports 1 core |
| RAM | **6 GB** (5.9 GiB usable, no swap) |
| Disk | **46.6 GB** boot volume, single `/dev/sda`, 38 GB free |
| OS / kernel | Ubuntu 24.04.5 LTS, `7.0.0-1016-oracle` |
| Node | `v24.22.3` at `/usr/bin/node` |
| Public IPv4 | `84.8.115.58` |
| HTTPS hostname | `84.8.115.58.nip.io` (nip.io wildcard, Caddy 2.11.9 + zstd/gzip) |
| Service | systemd `deep-hr`, user/group `hr`, `WorkingDirectory=/opt/deep-hr-system` |
| Application | `/opt/deep-hr-system` |
| Data root | **`/var/lib/deep-hr`** — not `/opt/deep-hr-system/data` |
| PDF engine | LibreOffice (`"pdf":{"engine":"libreoffice"}`); Chromium is **not** installed |

Data under `/var/lib/deep-hr` (~1.3 GB total):

- `hr.sqlite` — live database (~60 MB, WAL mode)
- `hr-archive.sqlite` — former-employee register
- `storage/` — encrypted uploads (`*.enc`), ~5 MB, plus `storage.key`
- `backups/` — both encrypted `.amhr` snapshots (~85 MB each, daily) and ad-hoc
  `hr-*-pre-*.sqlite` snapshots taken before data repairs

Always Free allowances are **up to** 4 OCPU / 24 GB / 200 GB total block storage.
This instance uses 1 / 6 / 46.6, so roughly 150 GB of block storage is unattached
and can be added without charge. ARM capacity in the Riyadh region is frequently
exhausted, so do not assume the 4/24 ceiling is obtainable on demand.

**Known gaps on this instance** (do not confuse them with working features):

- **No off-instance backup copy.** `BACKUP_UPLOAD_URL` and `BACKUP_KEEP_LOCAL` are
  not set, so the daily `.amhr` stays on the same disk. That is not an offsite
  backup and does not satisfy the proposed RPO.
- **No swap.** With 6 GB RAM, a Chromium print alongside any batch job can reach
  the commit limit. Add 2–4 GB of swap before introducing heavy background work.
- **No host firewall** (`ufw` absent) and no `fail2ban`; inbound exposure is
  controlled only by the OCI security list. Confirm that list matches section 1.4.
- **Test hostname.** `nip.io` works for TLS but is not a domain the company
  controls; produce a real A record before treating sessions as trustworthy.
- **No `/opt/deep-hr-system/data`**, despite the old runbook steps. Do not create
  one and point configuration at it; the live database is in `/var/lib/deep-hr`.

## 1. What the owner must create in the Oracle console

1. Oracle Cloud account (card verification, no charge on Always Free).
2. Home region chosen deliberately: **Saudi Arabia (Riyadh)** keeps personnel data
   in the Kingdom; Always Free ARM capacity is often exhausted in busy regions, so
   be prepared to retry later or choose another region before creating anything.
3. Compute instance:
   - Shape `VM.Standard.A1.Flex`. The proven working size is **1 OCPU / 6 GB**;
     the Always Free ceiling is 4 OCPU / 24 GB if capacity allows
   - Boot volume 50 GB is sufficient for the current workload
   - Image Ubuntu 24.04
   - An SSH public key pasted at creation
   - Public IPv4 address assigned
4. VCN security list ingress: TCP 80 and TCP 443 from `0.0.0.0/0`,
   TCP 22 from the office IP only. Never open 4310.
5. A hostname pointing at the public IP (A record). A free `<ip>.nip.io` name works
   for testing; a real domain is better for cookies and trust.

## 2. Base system

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y curl git caddy
# LibreOffice prints the owner's .docx forms on Linux (Word exists only on
# Windows) and the fonts keep the Arabic letterhead identical to the office PC.
sudo apt install -y libreoffice-writer fonts-liberation fonts-dejavu-core fonts-noto-core
# Calibri is Microsoft's default and cannot be shipped; Carlito is its
# metric-compatible replacement, so a document laid out with Calibri keeps its
# widths and the printed sheet matches the owner's Word copy. The same script
# maps Arabic text to Noto Sans Arabic instead of DejaVu Sans.
sudo bash deploy/install-fonts.sh
# Node 24 from NodeSource (Ubuntu's default is too old)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version    # must be 24.x
sudo adduser --system --group --home /opt/deep-hr-system hr

# Minimum 2 GB of swap on a 6 GB instance; Chromium printing is bursty.
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

Do **not** install `chromium-browser` on Ubuntu 24.04 expecting a binary: it is a
snap transitional package and is not present on the live host. PDF printing already
works through LibreOffice. Install Chromium only if a specific feature needs the
`PDF_BROWSER_PATH` engine, and then from a repository that ships a real package.

Recruitment reads resumes. PDFs with a text layer and DOCX files need nothing extra
(`pdfjs-dist` and `jszip` already ship as dependencies), and `.doc` files use the
LibreOffice install above. Scanned resumes and photos need an OCR engine; without it
those uploads are stored but marked `unsupported` with the reason `no-ocr-engine`, so
nothing is lost and nothing is silently empty:

```bash
# Optional, only if scanned resumes matter to you: ~250 MB with the Arabic model.
sudo apt install -y tesseract-ocr tesseract-ocr-ara poppler-utils
```

OCR runs in the background, not inside the upload request: an upload is stored and
accepted immediately with the status `pending`, and the reader parses it a moment
later and updates the record. On this instance a scanned page costs about 25–30
seconds of CPU, so the engine reads at most the first five pages of a document, and
the health page shows each attempt under `resume-parse`.

`ufw` and `fail2ban` are not installed on the live host; network restriction is the
OCI security list. If you add a host firewall, allow OpenSSH, 80 and 443 before
enabling it.

## 3. Application

```bash
sudo mkdir -p /opt/deep-hr-system /var/lib/deep-hr/{storage,backups}
sudo chown -R hr:hr /opt/deep-hr-system /var/lib/deep-hr
sudo chmod 750 /var/lib/deep-hr
# Copy the repository (source only; data moves separately) as the hr user:
#   rsync -a --exclude node_modules --exclude data --exclude storage \
#     ./ hr@<ip>:/opt/deep-hr-system/
sudo -u hr bash -lc 'cd /opt/deep-hr-system && npm ci && npm run build'
```

Copy `deploy/deep-hr.service` to `/etc/systemd/system/deep-hr.service`. Its
`ReadWritePaths=` must cover the data root; the unit in this repository is kept in
sync with the installed one. Then:

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now deep-hr
curl -s http://127.0.0.1:4310/api/health
```

## 4. Environment file `/opt/deep-hr-system/.env` (mode 600, owner hr)

Paths below are the live ones. The data root is `/var/lib/deep-hr`, not the
application directory.

```
HOST=127.0.0.1
PORT=4310
DATABASE_PATH=/var/lib/deep-hr/hr.sqlite
ARCHIVE_DATABASE_PATH=/var/lib/deep-hr/hr-archive.sqlite
STORAGE_PATH=/var/lib/deep-hr/storage
KEY_PATH=/var/lib/deep-hr/storage.key
APP_ORIGIN=https://<hostname>
SECURE_COOKIES=true
JOBS_DISABLED=false
BACKUP_PASSWORD=<32+ random characters, stored in the owner's password manager>
BACKUP_DIRECTORY=/var/lib/deep-hr/backups
BACKUP_KEEP_LOCAL=7
BACKUP_UPLOAD_URL=<Oracle Object Storage pre-authenticated request, write access>
# Optional: only needed when soffice is not on PATH.
# SOFFICE_PATH=/usr/bin/soffice
# Optional: only when a Chromium/Edge binary is actually installed.
# PDF_BROWSER_PATH=/usr/bin/chromium
```

`BACKUP_KEEP_LOCAL` and `BACKUP_UPLOAD_URL` are **not currently set**; see the known
gaps. Without `BACKUP_UPLOAD_URL` the only copy of a backup is on the same disk as
the database.

The Word forms print through Microsoft Word on Windows and through LibreOffice on
Linux. `/api/health` reports the engine it found: `"pdf":{"engine":"libreoffice"}`.
If it says `"engine":null`, install LibreOffice (or set `SOFFICE_PATH`) — the
preview and «طباعة PDF» cannot work without one of the two.

`SECURE_COOKIES=true` requires HTTPS, which is why Caddy must be running first.

## 5. HTTPS

```bash
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile   # after replacing the hostname
sudo systemctl reload caddy
curl -sI https://<hostname>/ | head -1          # expect HTTP/2 200
```

## 6. Data migration from the office PC

Stop writes on the old machine first. Then:

```bash
# from the Windows PC, into the instance:
scp data/hr.sqlite data/hr-archive.sqlite data/storage.key hr@<ip>:/var/lib/deep-hr/
scp -r storage/. hr@<ip>:/var/lib/deep-hr/storage/
ssh hr@<ip> 'sudo chown -R hr:hr /var/lib/deep-hr'
sudo systemctl restart deep-hr
```

`hr.sqlite-wal` and `hr.sqlite-shm` must not be copied; stop the local server and
let it checkpoint, or run `npm run backup` locally and restore from that archive.

## 7. Cloud backups

The application writes an encrypted `.amhr` every 24 hours when
`BACKUP_PASSWORD` is set, into `BACKUP_DIRECTORY` (live: `/var/lib/deep-hr/backups`,
~85 MB per snapshot and growing). Upload the newest archive daily:

```bash
sudo -u hr crontab -e
15 2 * * * cd /opt/deep-hr-system && /usr/bin/node --env-file-if-exists=.env scripts/upload-backup.mjs >> /var/lib/deep-hr/backups/upload.log 2>&1
```

On the live instance that cron entry does **not** exist yet, so nothing leaves the
host. Set `BACKUP_UPLOAD_URL` and add it before claiming an offsite RPO.

Add a bucket lifecycle rule in the Oracle console to delete objects older than
90 days. Keep local retention small: at ~85 MB per snapshot, `BACKUP_KEEP_LOCAL`
above 7 visibly competes with the 38 GB of free disk. Rehearse a restore monthly
into a throwaway directory:

```bash
npm run restore -- /path/to/file.amhr /tmp/restore-test
```

## 8. Ongoing checks

- `/api/health` monitored from outside (UptimeRobot free tier works)
- `journalctl -u deep-hr -n 100` after every upgrade
- `npm ci && npm test && npm run build` before deploying a new version
- Keep `storage.key` recoverable: without it, attachments and MFA secrets are
  permanently unreadable. It lives at `/var/lib/deep-hr/storage.key`.
- Watch disk: `df -h /`, `du -sh /var/lib/deep-hr/*`. The ad-hoc
  `hr-*-pre-*.sqlite` snapshots are never pruned automatically.
- Watch memory: `free -m`. There is no swap on the current host.

## 9. Automatic deployment from GitHub Actions

`.github/workflows/oracle-build-deploy.yml` runs on every push to `main` and can
also be started manually from the Actions tab. It SSHes to this instance, syncs
the source to `/opt/deep-hr-build`, runs `npm ci`, the full test suite and
`npm run build` there, then copies the server and web build to
`/opt/deep-hr-system`, restarts `deep-hr` and waits for `/api/health`.

The workflow needs one repository secret, `ORACLE_SSH_KEY`, containing the
private key whose public half is in `ubuntu`'s `authorized_keys`. The matching
public key comment is `github-actions-oracle-deploy`. On the operator workstation
the private half is `~/.ssh/deep-hr-actions`. A manual run can build without
deploying by clearing the `deploy` input.

Each deployment writes a source and `web/dist` snapshot to
`/opt/deep-hr-system/backups/pre-deploy-<timestamp>.tar.gz`. If the health check
fails, the workflow restores that snapshot and restarts the service again.

Note what the workflow leaves behind: `/opt/deep-hr-system` ends up with
**runtime dependencies only**, because the final step runs
`npm ci --omit=dev`. The production tree is therefore not a place to build —
`vite` and `tsc` are not there. All building happens in `/opt/deep-hr-build`.

### One deployer only — do not add a second one

A self-hosted `deep-hr-deploy.timer` (running `/usr/local/bin/deep-hr-deploy`)
existed on this host from 18 November to 9 December 2026. It polled `origin/main`
every two minutes, ran `git reset --hard` inside `/opt/deep-hr-system`, then
`npm ci` and `npm run build`. It was removed after it corrupted a deployment:

1. the workflow deployed `main` and finished with `npm ci --omit=dev` in
   `/opt/deep-hr-system`, leaving no `vite` there;
2. the next timer tick reset the tree to the new commit and ran `npm run build`,
   which died with `sh: 1: vite: not found`;
3. the timer's own rollback ran `git reset --hard` to the *previous* commit and
   restarted the service — so production served the pre-recruitment server code
   while the freshly built `web/dist` from step 1 stayed in place. New screens,
   old API, and no `pre-deploy-*` backup recorded for the change.

Two deployers cannot share one directory. If a fallback deploy path is ever
wanted, it must build in `/opt/deep-hr-build` (which keeps dev dependencies) and
copy the result here, exactly as the workflow does — never build in place.

Manual deploy, should Actions be unavailable (run from the operator workstation;
`$K` is the private key):

```bash
ssh -i "$K" ubuntu@84.8.115.58 'bash -s' <<'ENDSSH'
set -euo pipefail
TS=$(date +%Y%m%d-%H%M%S)
BACKUP="/opt/deep-hr-system/backups/pre-deploy-$TS.tar.gz"
sudo tar -czf "$BACKUP" -C /opt/deep-hr-system server web/src web/dist package.json package-lock.json
sudo rsync -a --delete --chown=hr:hr --exclude data --exclude storage --exclude backups \
  --exclude '.env*' --exclude node_modules --exclude web/dist --exclude .git --exclude test-output \
  /opt/deep-hr-build/ /opt/deep-hr-system/
sudo rsync -a --delete --chown=hr:hr /opt/deep-hr-build/web/dist/ /opt/deep-hr-system/web/dist/
sudo -u hr bash -lc 'cd /opt/deep-hr-system && npm ci --omit=dev --no-audit --no-fund'
sudo systemctl restart deep-hr
curl -fsS http://127.0.0.1:4310/api/health || sudo tar -xzf "$BACKUP" -C /opt/deep-hr-system
ENDSSH
```

That only copies a tree that was already built and tested. Refresh
`/opt/deep-hr-build` first if it is older than the commit you intend to run.
