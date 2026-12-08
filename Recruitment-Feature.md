# Recruitment & ATS — working notes and remaining phases

This file is the hand-off brief. It records what already exists, what the next phase must
do, and the house conventions a new phase has to follow. It is written so the work can be
picked up on another machine with no other context.

**Branch: `recruitment-ats`** (pushed to `origin`). `main` is deliberately untouched.

| Commit  | Message                                          |
| ------- | ------------------------------------------------ |
| `197a582` | Add recruitment records with bilingual screens |
| `4b84eb3` | Read uploaded resumes into text                |
| `0648191` | Read resumes in the background                 |
| `5f71b4b` | Group the sidebar into sections                |

Phases 1 and 2 are complete and verified. **Phase 3 (parse the resume text + Match Score)
is the next step.**

---

## 1. What works today

End to end, on a local instance:

1. Upload a resume (PDF, DOCX, DOC, PNG, JPEG) from the candidate dialog.
2. The file is encrypted into `STORAGE_PATH/<id>.enc`, a `candidate_documents` row is
   created with `parseStatus: 'pending'`, and the HTTP request returns in ~15 ms.
3. A background worker (`drainResumeQueue`, every 3 s, two files per tick) extracts text
   with pdfjs / JSZip / LibreOffice / tesseract, updates the row and writes a
   `job_runs` entry of kind `resume-parse`.
4. The dialog polls every 4 s while anything is `pending` and flips to *Show text*.
5. The extracted text can be read through the API but **never** rides along in
   `/api/bootstrap`.

Measured extraction, per document: text PDF 0.15 s (6,573 chars, 4 pages), DOCX 0.03 s,
image-only PDF 27 s for 2 pages (OCR), PNG 2.6 s (OCR). The production box has **one
vCPU**, which is why parsing is background work and not part of the upload request.

### Files owned by this feature

| File | Role |
| --- | --- |
| `server/schema.sql` | seven recruitment tables (appended, `CREATE TABLE IF NOT EXISTS`) |
| `server/business.mjs` | `collections`, `lookupColumns`, `store()`, `normalize()` cases |
| `server/security.mjs` | `checkRecordScope` exemption list |
| `server/resume-text.mjs` | magic-byte detection + text extraction (pdfjs/docx/soffice/tesseract) |
| `server/index.mjs` | upload route, text/file routes, `drainResumeQueue`, bootstrap stripping |
| `web/src/main.tsx` | candidates dialog resume block, nav groups, `labelStatus` entries |
| `web/src/components/resource-table/resource-table.tsx` | column maps for the four pages |
| `web/src/components/resource-table/cells.tsx` | `titleAr` rendering for vacancies |
| `web/src/components/app-shell.tsx` | collapsible sidebar sections |
| `deploy/README.md` | corrected server runbook + OCR packages note |

### Routes that exist

```
POST /api/candidate-documents            admin only; {candidateId,name,mime,content,kind}
GET  /api/candidate-documents/:id/text   permission: candidates module
GET  /api/candidate-documents/:id/file   streams the decrypted original
```

Uploads are **base64 JSON**, not multipart: `{content: await readFile(file)}` in the SPA,
`bodyLimit` raised to 24 MB for that path only, 15 MB enforced in the handler.

### Data model (fields that matter to parsing and scoring)

- `candidates` — `nameAr`, `nameEn`, `phone`, `email`, `nationality`, `city`,
  `currentEmployer`, `currentJobTitle`, `totalYears`, `educationLevel`, `linkedin`,
  `notes`, `status`, `retentionDays` (90), `purgeAfter` (set on create).
- `candidate_documents` — `candidateId`, `name`, `mime`, `size`, `sha256`, `kind`,
  `storedName`, `pageCount`, `parseStatus` (`pending|parsed|ocr|unsupported|failed`),
  `parseEngine`, `parseReason`, `textChars`, `text`, `parsedAt`.
- `vacancies` — `titleAr`, `titleEn`, `jobId`, `branchId`, `departmentId`,
  `employmentType`, `openings`, `minYears`, `educationLevel`, `openedDate`,
  `mustHave[]`, `niceToHave[]`, `description`, `status`.
- `applications` — `candidateId`, `vacancyId`, `stage`, `decision`, `score`, `source`,
  `appliedDate`, `notes`; unique per candidate + vacancy.
- `application_events` — append-only trail (`kind`, `at`, free text in `data`).
- `interviews` — `applicationId`, `scheduledAt`, `interviewerName`, `mode`, `result`.
- `offers` — `applicationId`, `status` (exists server-side, no screens yet).

---

## 2. Running it on the work PC

```bash
git clone https://github.com/OldNero/deep-hr-system.git
cd deep-hr-system
git checkout recruitment-ats
npm ci
# copy .env.example to .env and point the paths at a scratch folder, for example:
#   DATABASE_PATH=C:/hr-data-dev/data/hr.sqlite
#   STORAGE_PATH=C:/hr-data-dev/storage
#   JOBS_DISABLED=true is fine; resume parsing is gated on disableJobs, not this flag
npm run dev
```

UI on <http://127.0.0.1:5173>, API on <http://127.0.0.1:4310>.

Checks that must stay green before a commit:

```bash
npx tsc --noEmit     # must print nothing
npm run build        # only the chunk-size warning is expected
```

`npm test` runs the server and web suites; it is safe to run, but it is not a substitute
for the manual pass below.

**Do not push `main` to test something.** `.github/workflows/oracle-build-deploy.yml`
deploys on every push to `main`. Work on `recruitment-ats` and only merge when the release
is intended.

---

## 3. Conventions the codebase enforces

- Every user-visible string is bilingual inline: `t('عربي', 'English')`. Arabic is the
  default language and the layout is RTL (`dir` comes from `deep-hr-language`).
- Schema changes are **additive** inside `server/schema.sql`; the whole file re-runs on
  every boot and every statement is `CREATE TABLE IF NOT EXISTS`. There is no migration
  runner and none should be invented for additive work.
- A new record type needs four touch points: `collections`, a `normalize()` case (only
  if it needs validation), `lookupColumns` (only if the table has indexed columns), and
  UI config. Missing `lookupColumns` is the classic bug here: `store()` only writes the
  columns it is told about, so an indexed column silently stays `NULL` and keeps its
  default forever.
- System writes go through `updateRecord(..., {internal: true})`; optimistic concurrency
  would otherwise reject them with `VERSION_CONFLICT`.
- Non-administrators are read-only on every generic collection (`server/business.mjs:785`).
- No new npm dependencies without raising it first; the tree is deliberately small
  (`pdfjs-dist`, `jszip`, `exceljs`, `zod`, `playwright-core`, `node-zklib`, `nodemailer`).

---

## 4. Phase 3 — Parse the resume and compute a Match Score

Goal: turn the extracted text into structured evidence, and score each application
against its vacancy with a visible, explainable breakdown. **No auto-rejection** — the
score ranks and explains, a human decides.

### 3.1 Normalise the text before anything else

New file `server/resume-parse.mjs`, export `normaliseResumeText(text)`.

The PDFs produced by LibreOffice hand back Arabic in visual order, in presentation forms,
with a space between every glyph — the sample renders as `ﻪ ﺮ ﺤ ﻪ ﻛ ﺮ ﺳ`. Without
normalisation no pattern will ever match. Apply, in this order:

1. `String.prototype.normalize('NFKC')` — maps Arabic presentation forms (U+FB50–U+FEFF)
   back to base letters.
2. Strip tatweel `U+0640` and the harakat range `U+064B–U+0652`, plus the bidi controls
   `U+200E`, `U+200F`, `U+202A–U+202E`, `U+061C`.
3. Unify alef: `أ إ آ ٱ` → `ا`; `ى` → `ي`; `ة` → `ه` (only for matching, keep the
   original string for display).
4. Convert Arabic-Indic digits `٠-٩` and `۰-۹` to ASCII, and `٫` to `.`.
5. Collapse whitespace and, when a run of characters is separated by single spaces
   (`(\S) (?=\S)`) more than a few times per line, join it — this is the artefact above.

Keep both strings: `text` (original, for the reader) and `normalised` (for patterns).

### 3.2 Extract facts

Add `extractResumeFacts(normalised)` returning a plain object; every field optional and
every value carrying how it was found:

```js
{
  years: {value: 7, evidence: 'خبرة 7 سنوات', confidence: 'high'},
  currentTitle: {value: 'محاسب', evidence: '...'},
  employers: ['...'],
  education: {value: 'bachelor', evidence: 'بكالوريوس'},
  degrees: ['بكالوريوس إدارة أعمال'],
  skills: ['excel', 'quickbooks'],
  languages: ['العربية', 'الإنجليزية'],
  certifications: ['...'],
  emails: [...], phones: [...]
}
```

Patterns worth writing first (Arabic + English, both normalised):

- years of experience: `(\d{1,2})\s*(?:سنه|سنوات|عام|أعوام)` and
  `(\d{1,2})\+?\s*(?:years?|yrs?)`; also date-span inference — the earliest year in an
  `20\d{2}` range minus the latest, when no explicit figure exists. Take the maximum of
  the explicit figure and the span, cap at 60.
- education: `بكالوريوس|بكلوريوس` → bachelor, `ماجستير` → master, `دكتوراه` → phd,
  `دبلوم` → diploma, `ثانويه|ثانوية عامة` → high_school, `bachelor|master|phd|diploma`.
- skills: match against a seed vocabulary (Excel, Word, PowerPoint, QuickBooks, SAP,
  Oracle ERP, SQL, Python, Photoshop, AutoCAD, customer service, sales, accounting,
  payroll, HR, recruitment, …) plus, at scoring time, the vacancy's own `mustHave` and
  `niceToHave` strings — so the ontology grows with the job ad rather than with code.
- job titles: the vacancy `titleAr`/`titleEn` and the `jobs` table names; a candidate
  `currentTitle` counts as a match when the vacancy title or job name appears in the
  first 15 lines of the resume (the header area).
- emails/phones: normalise phone like `normalize()` does (`+9665…`), so they can be
  compared with `candidates.phone`.

Store the result on the document: new columns `parsed TEXT` (JSON, `json_valid`),
`parser_version TEXT`, `parsed_at TEXT`. Extend `schema.sql`, `lookupColumns.candidateDocuments`
with `[['parser_version','parserVersion']]`, and keep `parsed` out of the bootstrap the
same way `text` is stripped.

Run the extractor inside `drainResumeQueue` right after `extractResumeText`, so parsing is
a single pipeline and `parse_status` ends at `parsed` whether the source was a text layer
or OCR. Bump `parser_version` when patterns change, then re-run over the corpus.

### 3.3 Score the application

New file `server/match-score.mjs`, export `scoreApplication({candidate, document, vacancy})`.

Deterministic and explainable — no model calls, no hidden weights:

| Criterion | Max | Rule |
| --- | --- | --- |
| Must-have coverage | 45 | share of vacancy `mustHave` items found in the resume (exact, normalised, or token overlap) |
| Years of experience | 20 | 100 % at `minYears`, linear below, capped at 100 %; 0 when `minYears` is 0 |
| Education | 15 | meets or exceeds `vacancy.educationLevel` |
| Title relevance | 10 | vacancy or `jobs` title appears in the candidate's title / first 15 lines |
| Nice-to-have | 10 | share of `niceToHave` matched |

Result:

```js
{score: 78, breakdown: [{key:'mustHave', got: 40, max: 45, detail: '4 of 5 matched'},
                        {key:'years', got: 20, max: 20, detail: '7 ≥ 5'},
                        ...],
 missing: ['Excel'], matches: ['SAP'], notes: ['…']}
```

Rules that must hold:

- `score` is an integer 0–100 and is stored on the application, not recomputed on read.
- A resume with `parseStatus` `unsupported` or `failed` scores nothing and says why —
  never zero-as-rejection. Set `score: null` and `notes: ['لا يوجد نص لتحليله']`.
- `decision` stays `pending`. Nothing in this phase writes `rejected`.
- OCR text is soft evidence: when `parseStatus === 'ocr'`, cap the total at 90 and add a
  note saying the text came from OCR, because the sample OCR'd a company name as
  `شركة أبو مهل للوجبات السريعة` when the page said `شركة تجريبية`.

### 3.4 API

- `POST /api/applications/:id/score` — recompute for one application, returns the stored
  breakdown; admin only, audited as `application.scored`.
- `POST /api/vacancies/:id/score` — recompute every application on that vacancy; run it
  as a `job_runs` entry (`kind: 'match-score'`) so progress is visible on the health page.
- Recompute automatically when a document finishes parsing, inside the same worker tick.

### 3.5 Screens

- Candidates dialog: a *Parsed facts* panel under the resume block — years, education,
  current title, skills as chips, and the evidence line for each, so a human can see why
  the machine believes it.
- Applications page: a score column with the number and a coloured badge (no colour for
  `null`), sorted descending on click; a *Score breakdown* panel in the row drill-down
  showing each criterion as a labelled bar with `got / max` and the detail string.
- Vacancies page: a *Score all applicants* action that calls the bulk route and reports
  how many were scored.

### 3.6 Tests and verification

Add `test/recruitment-parse.test.mjs` (node:test, matching the existing style) covering:

- normalisation of the LibreOffice artefact (`ﻪ ﺮ ﺤ ﻪ ﻛ ﺮ ﺳ` → readable Arabic);
- years extraction from `خبرة 7 سنوات`, `7+ years`, and a date span only;
- education mapping for both languages;
- must-have matching when the vacancy says `Excel` and the resume says `excel` or
  `إكسل`;
- OCR capping at 90 and the "no text" case returning `score: null`;
- the same input scoring identically twice (no randomness, no clock dependence).

Manual pass on a fresh dev database: create a candidate, upload
`examples/rendered/bilingual-sample.pdf`, wait for `parsed`, create a vacancy with two
must-haves, apply the candidate, press *Score*, confirm the breakdown adds up to the
stored score, and confirm the bootstrap payload still contains no `text` or `parsed`.

Definition of done for Phase 3: a recruiter can open an application, see a number, open
it, and read line by line why the number is what it is — with the candidate never
rejected by the machine.

---

## 5. Later phases (not started)

- **Phase 4 — pipeline board.** Kanban over `applicationStages` with drag and drop,
  replacing the plain applications table for the recruiting view; every move writes an
  `application_events` row.
- **Phase 5 — interviews and offers.** Screens for `interviews` and `offers` (records
  exist), reminder integration in `reminder_rules`, and a "hire" action that copies the
  candidate into `employees` with an `employment_history` entry.
- **Phase 6 — retention.** Nightly job deleting candidates whose `purgeAfter` has passed:
  documents, blobs, applications, events, then the candidate row. 90 days is the agreed
  policy because storage is 38 GB free. Log each purge to `job_runs`.
- **Phase 7 — release.** Merge `recruitment-ats` into `main` (this is the deploy),
  install `tesseract-ocr tesseract-ocr-ara poppler-utils` on the Oracle host first, and
  watch `/api/health` plus `job_runs` after the restart.

---

## 6. Gotchas already paid for

- **`lookupColumns` or nothing.** `store()` writes only `id/data/version/created_at/updated_at`
  plus the columns listed in `lookupColumns`. An indexed column that is not listed keeps
  its SQL default forever, which once made the resume worker re-read the same file every
  3 s. `parse_status`, `sha256`, `page_count`, `kind` and `candidate_id` are listed now.
- **`internal: true`** is required for worker updates; otherwise the optimistic version
  check rejects them with a 409.
- **Bootstrap size.** `text` is stripped in `/api/bootstrap`; strip `parsed` too, or every
  login ships megabytes.
- **`record_versions` is append-only** (`Historical versions are immutable`), so test data
  cannot be cleaned through the trash — delete rows directly on a dev database.
- **Windows file locks.** The editor replaces files through a `.tmpdir`, and Vite's
  watcher holds it; `edit` fails with `ReplaceFileW EIO (Win32 32)` and the dev server
  logs `EBUSY`. Just retry the edit.
- **One vCPU.** OCR is ~13.5 s per scanned page; keep the five-page cap and keep it in the
  worker.
