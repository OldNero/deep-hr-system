# Effective-dated policy design / تصميم السياسات

Version: 2026-11-07. This document distinguishes implemented calculation primitives from the broader production configuration contract. It is not evidence that every option below has a complete workflow in the current release. Use the acceptance/progress document for feature status.

## Immutable version contract

Each approved policy version should contain the following data. New changes create a successor version; locked calculations continue referring to the original version and source snapshot. Overlapping versions for the same scope/type must be rejected in an approval transaction.

```json
{
  "id": "stable-policy-version-id",
  "policyKey": "attendance-riyadh",
  "version": 1,
  "classification": "company_preference",
  "scope": { "companyId": "company", "branchIds": [], "employeeIds": [] },
  "effectiveFrom": "2026-11-07",
  "effectiveTo": null,
  "status": "draft",
  "ruleReferences": ["SA-LAB-HOURS"],
  "sourceUrls": [],
  "review": { "status": "unresolved", "reviewer": null, "reviewedAt": null, "evidenceFileId": null },
  "approval": { "approvedBy": null, "approvedAt": null },
  "settings": {},
  "supersedesId": null
}
```

`classification` is one of `statutory`, `contract_benefit`, or `company_preference`. A company preference cannot disable a statutory right or ceiling. A legal review record needs evidence and a named reviewer; an editable `verified=true` field does not create a legal exception. Court orders or statutory exceptions need a separately validated applicability record and must not be offered as a general override.

## Policy families

| Family | Required configuration / preserved inputs | Treatment |
| --- | --- | --- |
| Calendar | Date-only ISO Gregorian value; entered calendar/date; conversion engine; company timezone | Explicit Gregorian or Umm al-Qura input, never guess `01/02`. Event timestamps include timezone, displayed in Riyadh. |
| Shifts | One or more local-time segments; work-date ownership; effective dates; branch; rest days; breaks; employee assignment | Overnight segments remain on their designated work date. Split-shift gaps are not worked time. |
| Attendance | Grace minutes; waiver versus subtraction; rounding; approved overtime; correction reason | Primitive uses zero lateness inside grace and full raw lateness outside; shows both values. Corrections preserve raw events. No automatic financial posting. |
| Annual leave | Calendar/scheduled accounting; entitlement benefit; service continuity; accrual convention; integer milli-days rounding; opening as-of date; carryover | Pure baseline 21/30 threshold and provisional actual-year accrual. Benefit approval, carryover and settlement require review. |
| Sick leave | First-leave sick-year anchor; eligibility evidence; historical usage; paid-band allocation; next anchor boundary | 30/60/30 bands from prior usage; no January reset. Year-end convention must be explicit. |
| Other leave | Stable type; bilingual label; pay basis; counting convention; supporting evidence; relevant source | Extensible structure; do not imply annual and sick cover every entitlement. |
| Salary | Effective-dated basic/allowances/additions; currency SAR; component classification; contract reference | Integer halalas; salary changes never rewrite a finalized payroll or issued statement. |
| Deductions | Actual legal category; consent where applicable; investigation; notice; dispute; approved wage basis; per-category and aggregate limits | Loan, damage, fine, unpaid time and other categories stay distinct. Unresolved categories/bases block posting. |
| Advances | Request/approval; actual disbursement; installment schedule; direct repayment; references; reversal links | Outstanding = disbursed principal − valid repayments ± approved adjustments. Never recover above outstanding. |
| Till shortages | Expected/counted cash; variance; register/business date; evidence; investigator; optional employee allocation | A report does not create debt. Recovery is a separate reviewed case/financial record. |
| Reminders | Document version; action date versus expiry; thresholds; recipient scope; channel; escalation; snooze reason | Idempotent event key, no fictitious expiry for indefinite contracts, no simulated external delivery. |
| Retention/privacy | Purpose, lawful basis, data class, retention trigger/period, holds, deletion decision, processor/location | Owner/legal review required; no arbitrary legal retention duration. Medical and religion flags are restricted. |
| Payroll | Effective salary version; source events; rule versions; calculations; unique posting keys; review/lock states | Every line explains inputs and source. Locked lines require linked reversals/corrections. |

## Calculation result contract

A finalized result must retain `calculationId`, employee and work/period date, input snapshot, source event/version IDs, policy IDs, rule references, integer money or milli-day output, breakdown, review status, actor, timestamp and unique posting reference. Repeating an operation with the same reference must return its original outcome, not post again.

Money parsing rejects scientific notation, ambiguous thousands separators and more than two decimal places. Identifiers remain text with leading zeros. Decimal display is derived from integer halalas. Money multiplication/division needs an explicit rounding rule and a reviewed purpose-specific wage base.

`annualAccrual` returns a rational numerator/denominator and rounded integer `milliDays`. Its floating display fields are not ledger balances. The local convention splits at Gregorian year boundaries and the five-year service threshold; this is a reversible estimate pending policy review. Sick-pay bands allocate days; they do not choose a wage divisor.

## Privacy operations needed before live use

Approve processing purposes for personnel administration, time/leave, contractual documents, wages and expiry follow-up. Record lawful bases separately for each purpose and for sensitive data. Set the minimum fields/access needed; separate viewing, downloading, exporting and printing grants. Document correction/access/deletion requests, legal holds, retention decisions, processor agreements, transfer assessments and incident handling. Technical access controls are only part of these organizational obligations.

## Verification

`node --test test/calculations.test.mjs` covers exact money, five-year transition, leap-year accrual, sick bands and a January crossing, overnight/split shifts, missing punches, invalid timestamp sequence, independent deduction ceilings, unreviewed-basis blocking, and explicit Umm al-Qura round trips. The first execution passed 8 tests on Node24.20.0. This verifies the pure primitives only; integration and end-to-end evidence are tracked separately.
