# Dependency advisory check

Checked **7 November 2026**, against the npm registry. Raw final report: `test-output/dependency-audit.json`. Command: `npm audit --json`. After the scoped patch below, the audit returned exit code **0** with **zero reported vulnerabilities**. This is a registry advisory result for the installed dependency snapshot, not a claim that the application has no security defects.

| Severity | Reported affected packages |
| --- | ---: |
| Critical | 0 |
| High | 0 |
| Moderate | 0 |
| Low / informational | 0 |

The initial audit reported two moderate package entries for **one underlying advisory**, propagated through `exceljs@4.4.0` to `uuid@8.3.2`: [GHSA-w5hq-g745-h8pq / CVE-2026-41907](https://github.com/advisories/GHSA-w5hq-g745-h8pq). It concerns UUID v3/v5/v6 methods accepting caller-provided output buffers without the required bounds checks. The advisory identifies `11.1.1`, `12.0.1` and `13.0.1` as patched release lines. The installed tree now resolves ExcelJS's dependency to patched **uuid11.1.1**.

Initial applicability was assessed as an **inference from inspected code**: ExcelJS imports only `v4` and calls `uuidv4()` without an external buffer in `lib/xlsx/xform/sheet/cf-ext/cf-rule-ext-xform.js`. The application generates its own IDs with Node's `crypto.randomUUID`. The affected v3/v5/v6 buffer path was not identified in those uses. The patch removes the affected package version as well.

## Applied scoped remediation

The [upstream UUID 11.1.1 release](https://github.com/uuidjs/uuid/releases/tag/v11.1.1), dated 29 April 2026, backports the advisory fix. Its [package metadata](https://raw.githubusercontent.com/uuidjs/uuid/v11.1.1/package.json) retains a CommonJS `require` export. The project applies this narrow override and records the resolved package in its lockfile:

```json
{
  "overrides": {
    "exceljs": {
      "uuid": "11.1.1"
    }
  }
}
```

The npm registry returned the following for `npm view uuid@11.1.1 version dist.integrity exports --json`:

```text
version: 11.1.1
Node require export: ./dist/cjs/index.js
Node import export: ./dist/esm/index.js
integrity: sha512-vIYxrBCC/N/K+Js3qSN88go7kIfNPssr/hHCesKCQNAjmgvYS2oqr69kIufEG+O4+PfezOH4EbIeHCfFov8ZgQ==
```

`npm ls exceljs uuid` confirms `exceljs@4.4.0 → uuid@11.1.1 overridden`; the lockfile integrity matches the registry value above. No ExcelJS downgrade was applied.

The new `test/imports.test.mjs` compatibility case writes a non-gradient data-bar rule, which uses ExcelJS's extended conditional-formatting transform and calls its actual `uuid.v4()` path. It verifies a valid v4 identifier, preserved formatting, two XLSX read/write cycles and successful employee import with exact money values. Artifact: `test-output/conditional-formatting-roundtrip.xlsx`. The final complete regression suite passed **68/68**, with no failures or skips. Build verification is tracked separately by the main handover.

## ZKTeco protocol client added — 22 November 2026

`node-zklib@1.3.0` (ISC, pure JavaScript, no install scripts) was added for the MB20-VL attendance pull over TCP 4370. `npm audit --omit=dev` reports **zero vulnerabilities**, and `npm ci --dry-run` accepts the updated lockfile.

The package declares a self-referential `node-zklib: ^1.0.0` dependency; npm dedupes it to the single installed entry (`npm ls node-zklib` shows `node-zklib@1.3.0 deduped`). It is a community implementation of the ZK binary protocol, not a vendor SDK, so it is used narrowly: connect, read the attendance log, disconnect. No user writes, log clearing or device configuration is exposed by the integration.
