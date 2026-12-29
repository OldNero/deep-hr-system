# Google Form inspection ingestion

DeepHR can use the existing **استمارة التفتيش والتدقيق الدوري الميداني الشامل** instead of a second checklist created in DeepHR. The Google Form and its response sheet remain the data-entry source. DeepHR imports the responses into its visit history, creates corrective actions for answers of `لا` / `No`, and generates Word or PDF reports.

## Source sheet

- Spreadsheet ID: `1P5smLf2EsqrClLuyccFi7TbA3WglwLzGdTyjUEnS6_M`
- Response tab GID: `1420677334`
- Response sheet: https://docs.google.com/spreadsheets/d/1P5smLf2EsqrClLuyccFi7TbA3WglwLzGdTyjUEnS6_M/edit?gid=1420677334#gid=1420677334

The daily-opening form is not used by this integration.

## Files

- `scripts/google-form-bridge.gs` — token-protected Google Apps Script web app that reads the response tab.
- `server/google-form-ingest.mjs` — maps Google columns to DeepHR inspection answers and imports visits.
- `server/inspections.mjs` — stores visits/actions and prevents duplicate imports with `source_key`.
- `web/src/inspections-page.tsx` — import/status panel, visit history, corrective actions, reports, and handover.

## One-time Google setup

1. Open the comprehensive **response spreadsheet**, not the form editor.
2. Choose **Extensions → Apps Script**.
3. Replace the editor contents with `scripts/google-form-bridge.gs`.
4. Open **Project Settings → Script properties → Add script property**. Add `DEEP_HR_FEED_TOKEN` with a long random secret. Use the same value for `GOOGLE_FORM_INGEST_TOKEN` in DeepHR. Do not put the real token in the script or commit it to Git.
5. Confirm that `RESPONSE_SPREADSHEET_ID` and `RESPONSE_GID` still match the sheet above.
6. Save the project and authorize the requested spreadsheet permission.
7. Choose **Deploy → New deployment → Web app**:
   - **Execute as:** `Me`
   - **Who has access:** anyone with the deployment URL may try it, but the script still requires the token. Use the most restrictive access option available if your Google account supports it.
8. Deploy and copy the `/exec` web-app URL.

The script is deliberately fail-closed: a missing `DEEP_HR_FEED_TOKEN` script property does not authorize requests. Apps Script web apps return JSON errors with HTTP 200, so DeepHR checks the JSON `error` field as well as the HTTP status. Some Apps Script deployments do not forward custom headers; DeepHR therefore retries an unauthorized header request with a `token` query parameter, which the bridge also accepts. Query tokens can appear in logs or browser history, so use a strong token and rotate it if a URL may have been exposed.

## DeepHR configuration

Set these variables manually in the environment used to run DeepHR; do not ask the agent to read or write your `.env` files:

```text
GOOGLE_FORM_FEED_URL=https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec
GOOGLE_FORM_INGEST_TOKEN=THE_SAME_LONG_RANDOM_SECRET
GOOGLE_FORM_RESPONSE_URL=https://docs.google.com/spreadsheets/d/1P5smLf2EsqrClLuyccFi7TbA3WglwLzGdTyjUEnS6_M/edit?gid=1420677334#gid=1420677334
```

`GOOGLE_FORM_RESPONSE_URL` is optional; the comprehensive response-sheet URL is the default shown in DeepHR. DeepHR does **not** poll Google automatically. Restart the DeepHR process after changing its environment. The development server used for this work remains bound to localhost; do not expose it to the internet. DeepHR makes an outbound HTTPS request to Google only when you press the manual Import button.

No Excel file needs to be downloaded or shared with the agent. The Apps Script is installed in your Google spreadsheet and authorized in your own Google account; it needs permission to read that response sheet. DeepHR receives only the token-protected feed response. You do not need to give the agent your Google password, Excel file, or response data.

## Use

1. Supervisors continue submitting the existing Google Form.
2. Open **التفتيش الدوري / Branch inspections** in DeepHR.
3. Confirm that the panel says the Google Form feed is configured.
4. Press **استيراد ردود Google Form / Import Google Form responses** whenever you want to fetch new responses. Nothing is fetched automatically in the background.
5. Review the received, new, skipped, and failed counts. Open the imported visit to download its Word or PDF report.
6. Use **متابعة ما يجب إصلاحه** and **إرسال المتابعة** to give the next supervisor all unresolved actions for the selected branch.

Each `لا` / `No` answer creates an open corrective action. The inspector typed in the form is the default owner, and the default due date is seven days after the inspection date. An inspector whose Google email matches an active DeepHR user is linked to that user; otherwise the typed name and email are still preserved. Blank answers are retained as unanswered in the compliance summary. Repeated imports skip submissions already stored.

## Verification and troubleshooting

- Live verification completed: 12 Google responses were imported into 12 DeepHR visits, creating 152 corrective actions with 0 import errors. A DOCX report was also generated successfully from an imported visit.
- The mapper supports the actual response sheet’s Arabic `طابع زمني` timestamp, numbered and spelling-variant questions, `مطبق` / `غير مطبق` answers, section-specific notes, duplicate workforce fields, additional delivery questions, and Google/DeepHR branch-name differences.
- `Unmapped Google Form columns` means a sheet header does not match the definition. DeepHR reports the column instead of silently dropping it. Update the mapping if Google changed a question title.
- `Branch not found in DeepHR` means the typed branch name must match a DeepHR branch name (Arabic or English), or the response must contain the DeepHR branch ID.
- `Unauthorized` means the deployment token does not match or an older bridge is still deployed. Check the token in both places and redeploy the updated `scripts/google-form-bridge.gs`, which supports the query-token fallback.
- A missing inspector account does not discard the response; it only means the inspector cannot be linked to a DeepHR login.
- The response sheet contains names, email addresses, and inspection notes. Restrict access to that sheet and protect both copies of the token.

## Checks run locally

The mapper, repeated-notes handling, blank-answer handling, duplicate protection, manual feed errors, inspection migration, report generation, full test suite, production build, and localhost health endpoints are covered by the repository checks. Live Google ingestion and DOCX generation have also been verified against the real response sheet. Because the token was shared in chat and in the deployed script, rotate it and keep future tokens in Script properties rather than source code.
