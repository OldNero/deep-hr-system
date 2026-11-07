# Observed browser and PDF checks

Verified 7 November 2026, Asia/Riyadh, using fictional records in a separate database under `test-output/`. The observations below describe the initial build check, when the actual company database was unenrolled. It has since been enrolled by the owner. Current debugging evidence is recorded separately in [debug-results.md](debug-results.md); company records were not used for debugging.

## Browser observations

- The Arabic first-run screen uses the actual supplied logo and correct RTL layout. Company names are prefilled from the brief; branch and first administrator details are not invented. Language switching preserved an unsaved branch name. Test input was cleared before handover.
- Signed into an isolated fictional demonstration account. Created employee `UI-0001` using sustained keyboard text entry, selected a branch, saved, refreshed the page, searched the code and observed the same stored employee.
- Created the bilingual custom date field `training_expiry` / انتهاء التدريب / Training expiry through the interface. The field appeared in the employee form and the directory filter.
- Entered the custom date in Hijri as `1448-06-01`, explicitly confirmed conversion, observed Gregorian `2026-11-11`, saved, reopened the record and observed the original Hijri entry. The date controls now have distinct accessible labels, calendar selectors and conversion buttons.
- Entered an unsaved note, switched language within the open employee dialog, and read the same note and Hijri value in the English form. Form state survived the change.
- Opened Attendance, Shift schedules, Leave, Finance, Documents/contracts, Forms, Imports, Reports, Settings and Audit. Each displayed its content; no browser console errors were captured during this navigation smoke check. This does not claim every button or form in those modules was tested manually.
- Checked a 390 × 844 phone viewport in English and Arabic. An initial dashboard intrinsic-width defect was fixed. The final document scroll width matched the client width in both languages; wide employee tables scroll within their container. Returned the browser to its normal viewport after checking.
- The real application was returned to its Arabic owner setup screen. The demonstration tab and temporary demonstration server were closed.

The retained screenshot `examples/screenshots/owner-setup-ar.jpg` shows the actual owner handover state. Automated permission, calculation, import, payroll and restore evidence is in `test-results.md`; it is separate from these sampled UI checks.

## PDF observations

The application renderer produced `examples/rendered/bilingual-sample.pdf` with installed Microsoft Edge/Chromium, an embedded local Noto Sans Arabic font and the supplied logo. Poppler reported four A4 pages, PDF1.4, no JavaScript and no form widgets. Each page was rendered to PNG and inspected.

Observed Arabic shaping, mixed Arabic/English names and identifiers, an RTL bilingual table, intact paragraph blocks across page boundaries, appropriate margins, four page counters, and final manual signature space. No clipping, overlap, missing glyph boxes or unexpected blank pages were observed. The sample and every named person are fictional. The PDF is an ordinary printable document, not a certified digital signature or a legal-compliance certificate.

## Limits

Full keyboard-only coverage, screen-reader testing, all long-name layouts, every template variant, every import wizard decision and all browser/device combinations remain unverified. Actual company acceptance, representative load testing and the deployment controls listed in `PROGRESS.md` are still required.
