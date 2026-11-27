# Oracle Cloud Always Free deployment

Target: Ubuntu 24.04 on an Ampere A1 instance (Always Free: up to 4 OCPU / 24 GB
RAM, 200 GB block storage). The application and both SQLite databases live on the
instance; nothing but a browser runs on the office PC.

This file is the runbook. It never contains credentials.

## 1. What the owner must create in the Oracle console

1. Oracle Cloud account (card verification, no charge on Always Free).
2. Home region chosen deliberately: **Saudi Arabia (Riyadh)** keeps personnel data
   in the Kingdom; Always Free ARM capacity is often exhausted in busy regions, so
   be prepared to retry later or choose another region before creating anything.
3. Compute instance:
   - Shape `VM.Standard.A1.Flex`, 4 OCPU / 24 GB (or 2/12 if capacity is short)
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
sudo apt install -y curl git ufw chromium-browser fail2ban caddy
# LibreOffice prints the owner's .docx forms on Linux (Word exists only on
# Windows) and the fonts keep the Arabic letterhead identical to the office PC.
sudo apt install -y libreoffice-writer fonts-liberation fonts-dejavu-core fonts-noto-naskh-arabic
# Node 24 from NodeSource (Ubuntu's default is too old)
curl -fsSL https://deb.nodesource.com/setup_24.x | sudo -E bash -
sudo apt install -y nodejs
node --version    # must be 24.x
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
sudo adduser --system --group --home /opt/deep-hr-system hr
```

## 3. Application

```bash
sudo mkdir -p /opt/deep-hr-system/{data,storage,backups}
sudo chown -R hr:hr /opt/deep-hr-system
# Copy the repository (source only; data moves separately) as the hr user:
#   rsync -a --exclude node_modules --exclude data --exclude storage \
#     ./ hr@<ip>:/opt/deep-hr-system/
sudo -u hr bash -lc 'cd /opt/deep-hr-system && npm ci && npm run build'
```

Copy `deploy/deep-hr.service` to `/etc/systemd/system/deep-hr.service`, then:

```bash
sudo systemctl daemon-reload && sudo systemctl enable --now deep-hr
curl -s http://127.0.0.1:4310/api/health
```

## 4. Environment file `/opt/deep-hr-system/.env` (mode 600, owner hr)

```
HOST=127.0.0.1
PORT=4310
DATABASE_PATH=data/hr.sqlite
ARCHIVE_DATABASE_PATH=data/hr-archive.sqlite
STORAGE_PATH=storage
KEY_PATH=data/storage.key
APP_ORIGIN=https://<hostname>
SECURE_COOKIES=true
JOBS_DISABLED=false
BACKUP_PASSWORD=<32+ random characters, stored in the owner's password manager>
BACKUP_DIRECTORY=backups
BACKUP_UPLOAD_URL=<Oracle Object Storage pre-authenticated request, write access>
BACKUP_KEEP_LOCAL=14
PDF_BROWSER_PATH=/usr/bin/chromium
# Optional: only needed when soffice is not on PATH.
# SOFFICE_PATH=/usr/bin/soffice
```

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
scp data/hr.sqlite data/hr-archive.sqlite data/storage.key hr@<ip>:/opt/deep-hr-system/data/
scp -r storage/. hr@<ip>:/opt/deep-hr-system/storage/
sudo chown -R hr:hr /opt/deep-hr-system/{data,storage}
sudo systemctl restart deep-hr
```

`hr.sqlite-wal` and `hr.sqlite-shm` must not be copied; stop the local server and
let it checkpoint, or run `npm run backup` locally and restore from that archive.

## 7. Cloud backups

The application writes an encrypted `.amhr` every 24 hours when
`BACKUP_PASSWORD` is set. Upload the newest archive daily:

```bash
sudo -u hr crontab -e
15 2 * * * cd /opt/deep-hr-system && /usr/bin/node --env-file-if-exists=.env scripts/upload-backup.mjs >> backups/upload.log 2>&1
```

Add a bucket lifecycle rule in the Oracle console to delete objects older than
90 days. Rehearse a restore monthly into a throwaway directory:

```bash
npm run restore -- /path/to/file.amhr /tmp/restore-test
```

## 8. Ongoing checks

- `/api/health` monitored from outside (UptimeRobot free tier works)
- `journalctl -u deep-hr -n 100` after every upgrade
- `npm ci && npm test && npm run build` before deploying a new version
- Keep `data/storage.key` recoverable: without it, attachments and MFA secrets are
  permanently unreadable

## 9. Automatic deployment from GitHub Actions

`.github/workflows/oracle-build-deploy.yml` runs on every push to `main` and can
also be started manually from the Actions tab. It SSHes to this instance, syncs
the source to `/opt/deep-hr-build`, runs `npm ci`, the full test suite and
`npm run build` there, then copies the server and web build to
`/opt/deep-hr-system`, restarts `deep-hr` and waits for `/api/health`.

The workflow needs one repository secret, `ORACLE_SSH_KEY`, containing the
private key whose public half is in `ubuntu`'s `authorized_keys`. The matching
public key comment is `github-actions-oracle-deploy`. A manual run can build
without deploying by clearing the `deploy` input.

Each deployment writes a source and `web/dist` snapshot to
`/opt/deep-hr-system/backups/pre-deploy-<timestamp>.tar.gz`. If the health check
fails, the workflow restores that snapshot and restarts the service again.
