# Saudi legal and policy register / سجل الأنظمة والسياسات

Verified on **7 November 2026**, Asia/Riyadh. Register version `SA-2026-11-07-draft`.

This is an implementation research register, not a certification or a legal opinion. Official text was checked for the baseline rules below. The company's approved work regulations, employee contracts, wage definitions, exceptions and processing documentation were not supplied. **No row in this register constitutes company approval to post payroll deductions.** Financial posting affected by unresolved applicability must remain blocked. A database administrator changing a flag does not supply the missing legal basis.

## Official source record

| ID | Source checked | Publication/effect information | Retrieval and review status |
| --- | --- | --- | --- |
| S1 | [HRSD consolidated Arabic Labour Law](https://www.hrsd.gov.sa/sites/default/files/2025-07/nzam-al-ml----wfq-alhwyt-aljdydt-2.pdf) | Includes Royal Decree M/44, 8 Safar 1446. Historical records still need the version effective on their event date. | PDF retrieved; relevant baseline articles checked; company applicability pending. |
| S2 | [HRSD working conditions, wages, hours and leave](https://www.hrsd.gov.sa/شروط-العمل-وظروفه) | Current consolidated article presentation; no independent per-article commencement date assumed. | Retrieved; cross-checked against S1. |
| S3 | [HRSD employment relations](https://www.hrsd.gov.sa/علاقات-العمل) | Current disciplinary and contract provisions. | Retrieved; company procedures and statutory deadlines require operational review. |
| S4 | [HRSD 2025 amendment FAQ](https://www.hrsd.gov.sa/sites/default/files/2026-04/dlyl-astfsarat-t-dylat-nzam-al-ml-als-wdy-2025.pdf) | Confirms amendments effective **19 February 2025 / 20 Shaaban 1446**. | Retrieved; contextual guidance, not a replacement for legislation. |
| S5 | [HRSD implementing regulations and attachments](https://www.hrsd.gov.sa/sites/default/files/2025-04/اللائحة%20التنفيذية%20لنظام%20العمل%20وملحقاتها.pdf) | Regulations adopted by Decision 115921; [adoption decision](https://www.hrsd.gov.sa/sites/default/files/2025-02/قرار%20اعتماد%20اللائحة%20التنفيذية%20لنظام%20العمل%20وملحقاتها%20رقم%20115921.pdf), dated 19 Shaaban 1446; [HRSD commencement announcement](https://www.hrsd.gov.sa/media-center/news/وزارة-الموارد-البشرية-والتنمية-الاجتماعية-تُعلن-عن-نشر-اللائحة-التنفيذية-لتعديلات-نظام-العمل) states commencement with the amendments. | Retrieved; relevant records/work-regulation provisions inspected. Full exception and penalty schedule mapping remains unresolved. The landing page has an old publication date, so it is not treated as the attachment's effective date. |
| S6 | [SDAIA controller/processor guide, version 1.0, December 2023](https://dgp.sdaia.gov.sa/wps/wcm/connect/f579bc32-fda8-47bd-bc6f-66b8cb77985c/ENG-Guide%2Bto%2Bthe%2Bsaudi%2BPDP%2Blaw%2Bfor%2Bcontrollersprocessors.pdf?CACHEID=ROOTWORKSPACE-f579bc32-fda8-47bd-bc6f-66b8cb77985c-oQ7HfuY&CONVERT_TO=url&MOD=AJPERES) | Nonbinding guidance explaining PDPL and implementing/transfer regulations. | Retrieved. Short supplied portal link timed out; official PDF succeeded. Hosting/transfer and retention review remain open. |

## Rule matrix

All rows were checked on 2026-11-07. `baseline checked` concerns the cited legal wording; `unresolved` concerns activation or applicability. Ordinary statutory safeguards cannot be reduced by a company setting. More favorable contractual rights require an effective-dated benefit assignment.

| Stable rule key | Articles / source | Baseline and applicability | Software treatment / review |
| --- | --- | --- | --- |
| SA-LAB-ANNUAL | 109, S1/S2 | Annual entitlement: at least 21 days; at least 30 after five continuous years with the employer. | Service-date threshold calculated; higher contract benefits and continuity facts require review. |
| SA-LAB-ANNUAL-SCHED | 109–111, S1 | Notice, deferral, paid entitlement and termination settlement have separate conditions. | No cash substitution or automatic forfeiture assumed. Carryover cap and settlement payout are implemented as explicit review-gated workflows (immutable leave-ledger entries and settlement records with a financial review gate before payment); the company's carryover policy, caps and wage basis remain unresolved pending owner/legal approval. |
| SA-LAB-SICK | 117, S2 | First 30 sick days full pay; next 60 three-quarter pay; next 30 unpaid within the year starting first sick leave. | Pay bands calculated from prior anchored-year usage. Medical eligibility and exact year-boundary calendar convention require review. Never reset by January alone. |
| SA-LAB-HOURS | 98–100,108, S1/S2 | Ordinary daily/weekly standards 8/48; Muslim employees in Ramadan 6/36. Exceptions are conditional. | Attendance observations only. Exceptions and overtime wage conversion unresolved; never infer religion. |
| SA-LAB-BREAKS | 101–104, S1/S2 | Breaks and weekly rest have distinct requirements. | Segment gaps excluded from worked time; approved schedule/rest rules require review. |
| SA-LAB-91 | 91, S1 | Certain damage recovery is conditional and normally limited to five days' wage monthly; objection rights apply. | Legal category and wage basis unresolved. Till shortages never automatically classified as damage. |
| SA-LAB-92 | 92, S1 | Employer-loan wage recovery ceiling 10%; other permitted categories have distinct bases. | Integer-halalah ceiling checked; consent is not a blanket waiver. |
| SA-LAB-93 | 93, S1 | Ordinary aggregate deductions ceiling: half the wages due, subject to court provisions. | Ordinary ceiling checked; no self-service court exception override. |
| SA-LAB-DISCIPLINE | 66–73, S3 | Authorized sanctions, evidence, investigation, written notice, time limits and objection process apply. Article 70 independently limits fines and duplicate sanctions. | Recording lateness or absence creates no sanction. Applicable approved schedule and wage bases unresolved; penalty posting blocked. |
| SA-LAB-RECORDS | Regulation 5; model work-regulation rules, S5 | Staff, wages, fines, attendance and individual files are distinct records. | Separate event/history structures; full retention schedule unresolved. |
| SA-LAB-OTHER-LEAVE | 112–116,151; S1/S4 | Annual/sick leave do not exhaust statutory leave. | Extensible types; other paid-leave calculations require implementation and review. |
| SA-PDPL-PURPOSE | Guide principles; PDPL references, S6 | Lawful purposes, minimization, accuracy and accountability apply to HR processing. | Owner must approve processing inventory, lawful bases, privacy notice and processor agreements. |
| SA-PDPL-SENSITIVE | Guide sensitive-data section, S6 | Health and religious beliefs require additional protections. | Restricted data classes; no name/nationality inference; medical details excluded from general analytics. |
| SA-PDPL-RETENTION | Guide storage limitation, S6 | Retain only as needed, subject to applicable obligations. | No invented statutory retention duration. Retention holds, rights requests and deletion review remain pending. |
| SA-PDPL-HOSTING | Guide framework/territorial scope, S6 | PDPL includes implementing and cross-border-transfer instruments. | Local loopback deployment by default; overseas hosting/backups need current transfer assessment and owner decision. |

## Release gates and unresolved interpretations

1. Obtain approved company work regulations and all applicable employment/benefit policy versions. Record reviewer, evidence and approval date. Policy effective dates must not rewrite locked history.
2. Confirm the wage base for loan ceilings, aggregate deductions, damage, disciplinary fines, overtime, unpaid time, sick-pay adjustments and annual-leave settlement individually. No global `monthlySalary / 30` assumption.
3. Review leave accrual convention (calendar/service anniversary, rounding, service continuity, leap-day anniversaries), calendar versus scheduled-day accounting, overlap/holiday treatment, carryover and opening balances. The pure accrual example uses actual Gregorian calendar years and is marked provisional.
4. Confirm the legal basis and process for each shortage recovery; unresolved responsibility may include no employee or several employees. A case is not a payroll liability.
5. Map investigation and objection deadlines using applicable working-day/holiday calendars. Draft form wording does not certify service of notice or satisfy a disciplinary process.
6. Obtain a data-processing inventory, lawful bases, restricted-data access policy, retention/legal holds, rights-request process, incident plan and hosting/transfer review. Do not upload real records to an unapproved hosted environment.
7. Review official sources again before deployment and after amendments. Store approved source documents and immutable rule version identifiers with each finalized calculation.

## Calculation examples checked

- SAR `0.10 + 0.20` is stored as `10 + 20 = 30` halalas.
- A join date of 2021-11-07 yields 21 annual days on 2026-11-06 and 30 on 2026-11-07, before any more favorable contractual benefit.
- 29 prior sick days plus a three-day request yields one full-pay day and two three-quarter-pay days. A request crossing 1 January carries prior usage from the same sick year.
- For the ordinary reviewed-basis example of wages due SAR 3,000, the employer-loan ceiling is SAR 300 and ordinary combined ceiling SAR 1,500. These are independent checks; amounts are blocked if the relevant wage basis is unreviewed.
- A 22:00–06:00 shift with 22:07 arrival and 05:50 departure yields 463 worked minutes, seven raw late minutes, and ten early-departure minutes. No deduction is created.
- Explicit Umm al-Qura `1446-08-20` converts to Gregorian `2025-02-19`; original calendar/date are preserved. Conversion supports AH1356–1500 and rejects ambiguous formats.

## Runtime decision evidence

The installed Node 24.20.0 was used for local verification. [Node 24.22.2 LTS](https://nodejs.org/en/blog/release/v24.22.2) was released on 28 October 2026; update to a supported security-patched LTS before deployment. The [Node 24 SQLite API](https://nodejs.org/docs/latest-v24.x/api/sqlite.html) is Stability 1.2 (release candidate). Pin runtime/API versions and test upgrades.

SQLite suits an initial single-application-server deployment with modest write concurrency; it persists data without a separate database service. [SQLite's own guidance](https://www.sqlite.org/whentouse.html) recommends a client/server database for many concurrent writers. [SQLite's network-filesystem guidance](https://www.sqlite.org/useovernet.html) identifies locking/durability risks. Keep the database on a local fixed disk on the application host, never a shared-drive database opened by several workstations. Browser clients use the server's API. PostgreSQL migration is a production scaling option, not a claimed implementation.
