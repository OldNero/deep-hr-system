# Work-PC ZKTeco push agent

The terminal stays on the office LAN. A small agent on the work PC reads its attendance log and pushes the punches to Deep HR on the Oracle server. The cloud never connects to `192.168.2.201`, no inbound port is opened, and the device is never written to.

```
ZKTeco MB20-VL 192.168.2.201:4370
        │  read-only getAttendances()
        ▼
Work-PC agent (scripts/zkteco-agent.mjs)
        │  HTTPS POST /api/device/punches  +  x-device-token
        ▼
Deep HR on Oracle  →  employee mapping → attendance records → UI
```

## Cloud server setup

1. Deploy the same Deep HR application and database with the employee records, `zktecoId` values and shift assignments already in place. The cloud maps device user IDs to employees exactly as the local installation does.
2. In the cloud `.env`, set a long random token and the allowed device id; leave `ZKTECO_IP` empty so the cloud does not try to reach the terminal directly:

```env
DEVICE_INGEST_TOKEN=<32+ random characters>
DEVICE_ID=zkteco-mb20-vl
ZKTECO_IP=
```

3. Publish the app over **HTTPS** through a reverse proxy. The endpoint is `POST /api/device/punches`; it requires `Content-Type: application/json` and the `x-device-token` header. It accepts 1–5,000 punches per request and rejects anything else. The token is compared in constant time; requests are rate-limited per source address.
4. Do not forward port 4370. Do not enable ADMS on the terminal. Only TCP 443 on the cloud needs to be public.

The endpoint writes normal attendance records (`source: zkteco_device`), refreshes open records for today/yesterday when a later punch arrives, refuses manual/corrected records and locked payroll periods, and records an audit event. It never contacts the device.

## Work-PC agent setup

Copy `device-agent.env.example` to `.env.agent` on the work PC and fill it in:

```env
DEEP_HR_URL=https://hr.example.com
DEVICE_INGEST_TOKEN=<same token as the cloud>
DEVICE_ID=zkteco-mb20-vl
ZKTECO_IP=192.168.2.201
ZKTECO_PORT=4370
AGENT_STATE_PATH=data/zkteco-agent-state.json
```

Then run:

```powershell
npm run agent:zkteco
```

The first run sends all punches in the agent's 60-day cloud window. Later runs send new punches only, using `AGENT_STATE_PATH` as a cursor with a one-day overlap; duplicate sends are safe because the cloud is idempotent. The agent retries each batch three times and only advances the cursor after the batch succeeds.

Manual get: run the same command on the work PC. The cloud cannot trigger a read of a private device, so a "Get now" button on the cloud would need a command channel to the agent; the local command is the simple manual path.

## Schedule

Create a Windows Task Scheduler task for the work PC that runs:

```powershell
cd C:\Users\i\dev-work\deep-hr-system
npm run agent:zkteco
```

Run it at **11:00, 13:00, 15:00, 17:00 and 19:00** on workdays. The 19:00 run catches late check-outs; a last run at 18:00 would miss them. The agent is safe to run manually at any time.

## Security notes

- HTTPS is required; the agent refuses plain HTTP unless `AGENT_ALLOW_HTTP=true` is set for a local test.
- The token is a bearer secret: keep it in the cloud secret manager and in the work PC's `.env.agent` (gitignored). Rotate it by changing both sides and restarting the agent.
- Limit cloud ingress to 443; do not expose 4370 or the device's web/ADMS port.
- The agent only calls `getAttendances()` and disconnects. It has no code path that adds users, clears logs, changes time or edits settings on the terminal.
- If the cloud database has no matching `zktecoId`, the punches are counted as unknown and no attendance is created; fix the mapping before expecting records.

## Troubleshooting

| Symptom | Check |
|---|---|
| `503 Device ingest is not configured` | `DEVICE_INGEST_TOKEN` missing or shorter than 24 characters on the cloud |
| `401 Invalid device token` | The `.env.agent` token differs from the cloud token |
| `Unknown device` | `DEVICE_ID` on the cloud is set and does not match the agent |
| `Invalid punch row` | Device returned an unexpected timestamp/user id shape |
| Agent cannot connect | Device IP/port, office firewall, device online |
| Cloud returns 0 created | Employee `zktecoId` mapping or shift assignment missing; inspect `job_runs` kind `zkteco-ingest` |

## Push window

Each run sends the last `AGENT_LOOKBACK_DAYS` (default 60) days of punches, not only new ones. This lets the cloud rebuild an open day from its full set of check-ins and check-outs even if a later run arrives after a check-out. `--all` sends the entire terminal log. The state file records the latest punch for diagnostics; it is not a delta cursor.
