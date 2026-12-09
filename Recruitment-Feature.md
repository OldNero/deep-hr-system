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
| `d975055` | Parse resumes and compute a match score        |

Phases 1, 2, 3 and 4 are complete and verified. **Phase 5 (interviews and offers) is the next step.**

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
6. The same worker tick turns the text into structured facts (years, current title,
   employers, education, skills, languages, certifications, emails, phones) and stores
   them as `parsed` on the document's JSON `data`. Interrupted parses are recovered on
   the next boot: a `running` row is failed, a `pending` row is drained again.
7. Applications are scored against their vacancy with a fixed, explainable rule set. The
   score and its breakdown are stored on the application and recomputed whenever its
   document finishes parsing; a per-vacancy bulk route re-scores a whole posting as a
   `match-score` job.
8. In the UI the applications table shows the score with a badge, the drill-down explains
   every criterion, candidates show their parsed facts, and vacancies have a *Score all
   applicants* action.
9. A resume can be uploaded on its own, without a candidate: *Upload resume* on the
   candidates page sends the file to `POST /api/recruitment/intake`, which creates the
   candidate from the file name (`source: 'resume-upload'`, `intakeStatus: 'pending'`),
   queues the document, and lets the same worker fill the empty fields — name (Arabic or
   Latin, picked by the script of the file name and corrected from the text), email, phone,
   current title, years and education — before flipping `intakeStatus` to `parsed` or
   `failed`. The button polls until it settles, then opens nothing: the new row is simply
   refreshed, so a wrong guess is edited like any other candidate.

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
| `server/resume-parse.mjs` | `normaliseResumeText`, fact extraction, skill alias vocabulary |
| `server/match-score.mjs` | deterministic application scoring and breakdown |
| `server/index.mjs` | upload route, text/file routes, `drainResumeQueue`, facts and score routes, bootstrap stripping |
| `web/src/main.tsx` | candidates dialog resume block, score/dialog wiring, nav groups, `labelStatus` entries |
| `web/src/components/resource-table/resource-table.tsx` | column maps and score cell for the pages |
| `web/src/components/resource-table/cells.tsx` | `titleAr` rendering for vacancies, score badge and facts button |
| `web/src/components/resource-table/row-actions.tsx` | score actions for applications and vacancies |
| `web/src/components/app-shell.tsx` | collapsible sidebar sections |
| `test/recruitment-parse.test.mjs` | normalisation, extraction, scoring and storage tests |
| `scripts/dev.mjs` | `.env` parsing and explicit watch roots for the dev server |
| `deploy/README.md` | corrected server runbook + OCR packages note |

### Routes that exist

```
POST /api/candidate-documents            admin only; {candidateId,name,mime,content,kind}
POST /api/recruitment/intake             admin only; {name,mime,content} creates the candidate
GET  /api/candidate-documents/:id/text   permission: candidates module
GET  /api/candidate-documents/:id/file   streams the decrypted original
GET  /api/candidate-documents/:id/facts  parsed facts + textChars + parser version
POST /api/applications/:id/score         recompute one application, audited
POST /api/vacancies/:id/score            re-score every applicant as a job_runs entry
```

Uploads are **base64 JSON**, not multipart: `{content: await readFile(file)}` in the SPA,
`bodyLimit` raised to 24 MB for that path only, 15 MB enforced in the handler.

### Data model (fields that matter to parsing and scoring)

- `candidates` — `nameAr`, `nameEn`, `phone`, `email`, `nationality`, `city`,
  `currentEmployer`, `currentJobTitle`, `totalYears`, `educationLevel`, `linkedin`,
  `notes`, `status`, `retentionDays` (90), `purgeAfter` (set on create).
- `candidate_documents` — `candidateId`, `name`, `mime`, `size`, `sha256`, `kind`,
  `storedName`, `pageCount`, `parseStatus` (`pending|parsed|ocr|unsupported|failed`),
  `parseEngine`, `parseReason`, `textChars`, `text`, `parsedAt`. The parsed facts
  (`{parserVersion, facts, scoredApplications}`) live in the record's JSON `data`, like
  every other field, so no schema migration was needed.
- `vacancies` — `titleAr`, `titleEn`, `jobId`, `branchId`, `departmentId`,
  `employmentType`, `openings`, `minYears`, `educationLevel`, `openedDate`,
  `mustHave[]`, `niceToHave[]`, `description`, `status`.
- `applications` — `candidateId`, `vacancyId`, `stage`, `decision`, `score`, `source`,
  `appliedDate`, `notes`; unique per candidate + vacancy. Phase 3 adds the score
  breakdown, `scoreStatus`, `scoredAt` and `scoreSource` to the same record as JSON.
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

Store the result on the document's JSON `data` as `{parserVersion, facts}`; the generic
store already persists arbitrary record fields and `parse_status` is the only indexed
column involved, so no schema change was needed (the original sketch suggested dedicated
`parsed`/`parser_version`/`parsed_at` columns, but additive schema stayed untouched).
Keep both `text` and `parsed` out of the bootstrap the same way `text` is stripped.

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

### 3.7 Delivered (2026-12-08, commit `d975055`)

- `server/resume-parse.mjs` (`PARSER_VERSION = '2026-12-08.1'`): the normalisation chain
  above plus `matchTokens`, `canonicalise` over a 21-entry skill vocabulary, and
  `extractResumeFacts`. Years come from explicit counts, `7+`/`more than` forms and a
  date-span fallback at low confidence; title evidence is taken from the header lines;
  phones are normalised to `+9665…`; every value carries its evidence string.
- `server/match-score.mjs`: the five criteria from §3.3 (45/20/15/10/10), an OCR cap of
  90 expressed as a negative `ocrCap` row so the breakdown still sums to the score, and
  `score: null` with `notes: ['لا يوجد نص لتحليله']` when there is no usable text.
  `decision` stays `pending`; nothing auto-rejects.
- `server/index.mjs`: the extractor runs in `drainResumeQueue` after text extraction and
  recomputes affected applications' scores; `recoverInterruptedRuns` and
  `requeueStaleResumes` run at boot; the three new routes; `parsed` stripped from the
  bootstrap.
- UI: score column, *Score breakdown* dialog (bars with `got / max`, matched and missing
  items, notes), *Parsed facts* panel on candidates, score actions on application and
  vacancy rows with a bulk re-score that reports counts.
- Tests: `test/recruitment-parse.test.mjs` (10 tests) — glyph join, alef/digits, years,
  education in both languages, `إكسل` ↔ `Excel` must-have matching, breakdown sums, OCR
  cap, `score: null` for failed text, determinism, and the DB round-trip. Full suite:
  **250 passing** (`test/*.test.mjs` + `web/test/*.test.mjs`), `vite build` exit 0.
- Manual pass on `examples/rendered/bilingual-sample.pdf`: upload → `parsed` via
  `pdfjs` (6,573 chars), application scored and stored, bootstrap free of `text` and
  `parsed`. The fixture is a company layout rather than a CV, so its score is 0 with a
  consistent breakdown — useful proof of transport and storage, not of content quality.
- Known limitation: Chromium/LibreOffice PDFs hand Arabic back in visual order (glyphs
  reversed inside the word and spaced apart). Normalisation fixes presentation forms,
  spacing, alef/ta-marbuta and digits, but a full Unicode bidirectional reorder is not
  included; fact extraction is reliable for logically ordered text (pasted text, most
  Word exports) and can be partial for visually ordered Arabic PDFs. Improving this is
  the main candidate for a follow-up if recruiters upload such files.

---

## 5. Later phases

- **Phase 4 — pipeline board (delivered 2026-12-09).** The recruiting view now renders a
  Kanban board (`web/src/pipeline-board.tsx`) instead of the applications table. One column
  per `applicationStages` entry, bilingual column labels, HTML5 drag and drop with a
  highlighted target column, and a per-card stage `<select>` so keyboard and screen-reader
  users can move candidates too. Toolbar: vacancy filter, candidate/vacancy search, visible
  count. Each card shows candidate name, vacancy title and score (or "بدون درجة" when no
  analysis exists); clicking a card opens the details dialog with a stage select. Recruiters
  see the same board read-only. Moves call `POST /api/applications/:id/stage` with
  `{stage, version}`: unknown stages fail 422, stale versions fail 409, a no-op stage returns
  the record unchanged with `event: null`, and a real move runs inside a transaction that
  updates `stage`/`stageChangedAt` and appends an `application_events` row (`kind:
  'stage_changed'`, `fromStage`, `toStage`, optional `note`, `actorId`) plus an
  `application.stage-changed` audit entry. Covered by `test/recruitment-pipeline.test.mjs`
  (6 tests). The applications table stays available for bulk archive/edit and every other
  collection.
- **Phase 5 — interviews and offers (delivered 2026-12-09).** Two new screens,
  `web/src/interviews-page.tsx` and `web/src/offers-page.tsx`, join the hiring navigation
  group. Interviews list upcoming/past/all with candidate, vacancy, scheduled time, mode,
  interviewer, status and result; administrators can record `passed`/`failed`/`no_show`/
  `cancelled` (optional 0–100 score) through `POST /api/interviews/:id/result`, which stores
  `completedAt`, closes the interview and audits `interview.result`. Offers list
  active/closed/all and walk `draft → sent → accepted → declined → withdrawn → hired`
  through `POST /api/offers/:id/{send|accept|decline|withdraw|hire}`; decline requires a
  reason, and `hire` runs in one transaction that creates the `employees` row
  (`sourceCandidateId`, `sourceApplicationId`, `sourceOfferId`, salary split
  65% basic / 25% housing / rest transport, `joinDate` from the offer start date), writes
  the `employment_history` entry through `createRecord`, marks the offer `hired`, moves the
  application to `hired` and appends a `stage_changed` event. A candidate can only be hired
  once (409 on a second attempt) and only after the offer is accepted. Reminders: a second
  seeded rule (`تذكيرات المقابلات`, `documentTypes:['interview']`, thresholds 7/1/0) makes
  `runReminders` emit interview reminders for `scheduled` interviews with a future date and
  resolve them when the interview is cancelled; the rules screen offers the
  `المقابلات` document type. Covered by `test/recruitment-phases5.test.mjs` (6 tests).
- **Phase 6 — retention (delivered 2026-12-09).** `runRetention` runs inside
  `POST /api/jobs/run` (the minute scheduler behind `/api/health`), selects candidates
  whose `purge_after` is due, deletes each candidate's encrypted resume blobs first, then
  the `candidate_documents`, `applications`, `application_events`, `interviews`, `offers`,
  reminder notifications and `record_versions` rows, and finally the candidate. Blob files
  are removed before the rows, so a locked file leaves that candidate due for the next
  nightly attempt and shows up as a `failures` entry. Every run is logged to `job_runs`
  (`kind:'retention-purge'`) with counts and failures, and each purge writes a
  `candidate.purged` audit entry. `record_versions` is normally append-only; the purge
  drops and recreates the delete trigger around the deletion so the history of purged
  applicants cannot outlive them. Covered by `test/recruitment-retention.test.mjs`
  (4 tests).
- **Phase 7 — release (delivered 2026-12-09).** `recruitment-ats` merged into `main`
  with `--no-ff` and pushed to GitHub (`origin`), which is the release the team consumes;
  the branch stays available for follow-up work. The owner decision recorded in
  `README.md` keeps remote deployment deferred, so the Oracle `server` remote was not
  touched: before any future host deploy, install `tesseract-ocr tesseract-ocr-ara
  poppler-utils`, restart, then watch `/api/health` plus `job_runs` (`expiry-reminders`,
  `retention-purge`) for one pass.

---

## 6. Gotchas already paid for

- **`lookupColumns` or nothing.** `store()` writes only `id/data/version/created_at/updated_at`
  plus the columns listed in `lookupColumns`. An indexed column that is not listed keeps
  its SQL default forever, which once made the resume worker re-read the same file every
  3 s. `parse_status`, `sha256`, `page_count`, `kind` and `candidate_id` are listed now.
- **`--env-file-if-exists` widens the watch.** Passing it next to `--watch-path` makes
  Node watch the whole working directory, so every SQLite write restarted the server (a
  reopen loop that thrashed the resume queue). `scripts/dev.mjs` parses `.env` itself and
  starts the server with explicit `--watch-path=server --watch-path=scripts` roots.
- **Arabic PDFs are visual order.** Text extracted from LibreOffice/Chromium PDFs has the
  glyphs of each word reversed and spaced; the normaliser joins the spacing but does not
  undo the bidirectional reorder, so facts extracted from such PDFs can be partial. See
  §3.7.
- **`internal: true`** is required for worker updates; otherwise the optimistic version
  check rejects them with a 409.
- **Bootstrap size.** `text` is stripped in `/api/bootstrap`; strip `parsed` too, or every
  login ships megabytes.
- **`record_versions` is append-only** (`Historical versions are immutable`), so test data
  cannot be cleaned through the trash — delete rows directly on a dev database.
- **Windows file locks.** The editor replaces files through a `.tmpdir`, and Vite's
  watcher holds it; `edit` fails with `ReplaceFileW EIO (Win32 32)` and the dev server
  logs `EBUSY`. Just retry the edit.
- **`--watch-path` still sees editor temp files.** Saving through an atomic `.tmpdir`
  makes `node --watch` restart once per save burst (and Vite log `EBUSY`); it settles by
  itself. Do not treat those restart lines as the old resume-queue loop.
- **One vCPU.** OCR is ~13.5 s per scanned page; keep the five-page cap and keep it in the
  worker.
