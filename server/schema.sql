PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS branches(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS departments(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS employees(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,branch_id TEXT REFERENCES branches(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS employees_number ON employees(json_extract(data,'$.number'));
CREATE UNIQUE INDEX IF NOT EXISTS employees_identity ON employees(json_extract(data,'$.iqamaNumber')) WHERE json_extract(data,'$.iqamaNumber') IS NOT NULL AND json_extract(data,'$.iqamaNumber')<>'';
CREATE INDEX IF NOT EXISTS employees_branch ON employees(branch_id);
CREATE TABLE IF NOT EXISTS custom_fields(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS custom_fields_key ON custom_fields(json_extract(data,'$.key'));
CREATE TABLE IF NOT EXISTS contracts(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shifts(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
-- Company holiday calendars (attendance policy engine). Dates are stored as
-- resolved Gregorian ranges; Hijri entries keep their original calendar fields.
CREATE TABLE IF NOT EXISTS holidays(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS holidays_dates ON holidays(json_extract(data,'$.startDate'),json_extract(data,'$.endDate'));
-- Approved-overtime requests (attendance policy engine). One row per
-- employee/work date; approval is an explicit administrator action.
CREATE TABLE IF NOT EXISTS overtime_requests(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS overtime_employee_date ON overtime_requests(employee_id,json_extract(data,'$.workDate'));
CREATE UNIQUE INDEX IF NOT EXISTS overtime_unique ON overtime_requests(employee_id,json_extract(data,'$.workDate')) WHERE json_extract(data,'$.status') IN ('pending','approved');
CREATE TABLE IF NOT EXISTS shift_assignments(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),shift_id TEXT NOT NULL REFERENCES shifts(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assignment_employee_dates ON shift_assignments(employee_id,json_extract(data,'$.startDate'),json_extract(data,'$.endDate'));
CREATE UNIQUE INDEX IF NOT EXISTS assignment_unique ON shift_assignments(employee_id,shift_id,json_extract(data,'$.startDate'));
CREATE TABLE IF NOT EXISTS attendance(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS attendance_source ON attendance(json_extract(data,'$.sourceReference')) WHERE json_extract(data,'$.sourceReference') IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS attendance_employee_workshift ON attendance(employee_id,json_extract(data,'$.workDate'),COALESCE(json_extract(data,'$.shiftId'),'manual'));
CREATE INDEX IF NOT EXISTS attendance_work_date ON attendance(json_extract(data,'$.workDate'));
CREATE TABLE IF NOT EXISTS leave_records(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
-- Leave carryover caps and settlement payouts (leave year-end workflows).
-- Settlement records track the payout lifecycle; the leave balance is reduced
-- by an immutable leave_ledger entry when a settlement is requested.
CREATE TABLE IF NOT EXISTS leave_settlements(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS leave_settlements_employee ON leave_settlements(employee_id);
CREATE TABLE IF NOT EXISTS leave_ledger(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),leave_id TEXT REFERENCES leave_records(id),kind TEXT NOT NULL,days_milli INTEGER NOT NULL,reference TEXT NOT NULL UNIQUE,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL);
-- Corrections to a posted opening balance are requested first and take effect only when a
-- second administrator approves them; the row is the review log, not just a queue.
CREATE TABLE IF NOT EXISTS leave_opening_requests(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),days_milli INTEGER NOT NULL,as_of TEXT NOT NULL,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),requested_by TEXT NOT NULL,requested_at TEXT NOT NULL,decided_by TEXT,decided_at TEXT,decision_note TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS leave_opening_requests_one_pending ON leave_opening_requests(employee_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS leave_opening_requests_employee ON leave_opening_requests(employee_id,requested_at);
CREATE TABLE IF NOT EXISTS advances(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS deductions(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS deduction_source ON deductions(json_extract(data,'$.sourceReference')) WHERE json_extract(data,'$.sourceReference') IS NOT NULL;
CREATE TABLE IF NOT EXISTS shortages(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS payroll(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS payroll_period ON payroll(json_extract(data,'$.period'),COALESCE(json_extract(data,'$.branchId'),''));
CREATE TABLE IF NOT EXISTS end_of_service_settlements(
  id TEXT PRIMARY KEY,
  employee_id TEXT NOT NULL REFERENCES employees(id),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','approved','paid')),
  hire_date TEXT NOT NULL,
  last_working_day TEXT NOT NULL,
  exit_reason TEXT NOT NULL,
  last_monthly_wage INTEGER NOT NULL CHECK(last_monthly_wage > 0),
  unpaid_salary_days REAL NOT NULL DEFAULT 0 CHECK(unpaid_salary_days >= 0),
  unused_leave_days REAL NOT NULL DEFAULT 0 CHECK(unused_leave_days >= 0),
  deductions_amount INTEGER NOT NULL DEFAULT 0 CHECK(deductions_amount >= 0),
  deductions_notes TEXT NOT NULL DEFAULT '',
  tenure_years INTEGER NOT NULL DEFAULT 0,
  tenure_months INTEGER NOT NULL DEFAULT 0,
  tenure_days INTEGER NOT NULL DEFAULT 0,
  total_tenure_decimal REAL NOT NULL DEFAULT 0,
  first_5_years_eosb INTEGER NOT NULL DEFAULT 0,
  beyond_5_years_eosb INTEGER NOT NULL DEFAULT 0,
  gross_eosb INTEGER NOT NULL DEFAULT 0,
  eosb_multiplier REAL NOT NULL DEFAULT 0,
  net_eosb INTEGER NOT NULL DEFAULT 0,
  include_service_benefit INTEGER NOT NULL DEFAULT 1,
  unpaid_salary_amount INTEGER NOT NULL DEFAULT 0,
  unused_leave_amount INTEGER NOT NULL DEFAULT 0,
  custody_amount INTEGER NOT NULL DEFAULT 0 CHECK(custody_amount >= 0),
  advance_amount INTEGER NOT NULL DEFAULT 0 CHECK(advance_amount >= 0),
  settlement_details TEXT NOT NULL DEFAULT '{}',
  total_gross_settlement INTEGER NOT NULL DEFAULT 0,
  final_net_payout INTEGER NOT NULL DEFAULT 0,
  payout_deadline_date TEXT NOT NULL,
  created_by TEXT,
  approved_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  paid_at TEXT,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS eosb_employee ON end_of_service_settlements(employee_id);
CREATE INDEX IF NOT EXISTS eosb_status ON end_of_service_settlements(status);
CREATE INDEX IF NOT EXISTS eosb_last_day ON end_of_service_settlements(last_working_day);
CREATE TABLE IF NOT EXISTS templates(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS issued_documents(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT NOT NULL REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS issued_reference ON issued_documents(json_extract(data,'$.reference'));
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT REFERENCES employees(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS notification_dedupe ON notifications(json_extract(data,'$.dedupeKey')) WHERE json_extract(data,'$.dedupeKey') IS NOT NULL;
CREATE TABLE IF NOT EXISTS policies(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS reminder_rules(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trash_items(id TEXT PRIMARY KEY,collection TEXT NOT NULL,record_id TEXT NOT NULL,snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),deleted_by TEXT,deleted_at TEXT NOT NULL,reason TEXT NOT NULL,UNIQUE(collection,record_id));
CREATE INDEX IF NOT EXISTS trash_deleted_at ON trash_items(deleted_at DESC);
CREATE TABLE IF NOT EXISTS salary_history(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),effective_date TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS employment_history(id TEXT PRIMARY KEY,employee_id TEXT NOT NULL REFERENCES employees(id),effective_date TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS finance_ledger(id TEXT PRIMARY KEY,employee_id TEXT REFERENCES employees(id),entity TEXT NOT NULL,record_id TEXT NOT NULL,kind TEXT NOT NULL,amount_halala INTEGER NOT NULL,reference TEXT NOT NULL UNIQUE,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS finance_employee ON finance_ledger(employee_id,created_at);
CREATE TABLE IF NOT EXISTS job_runs(id TEXT PRIMARY KEY,kind TEXT NOT NULL,status TEXT NOT NULL,started_at TEXT NOT NULL,completed_at TEXT,error TEXT,data TEXT NOT NULL CHECK(json_valid(data)));
CREATE TABLE IF NOT EXISTS record_versions(entity TEXT NOT NULL,record_id TEXT NOT NULL,version INTEGER NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),created_at TEXT NOT NULL,PRIMARY KEY(entity,record_id,version));
CREATE TRIGGER IF NOT EXISTS versions_immutable_update BEFORE UPDATE ON record_versions BEGIN SELECT RAISE(ABORT,'Historical versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS versions_immutable_delete BEFORE DELETE ON record_versions BEGIN SELECT RAISE(ABORT,'Historical versions are immutable'); END;
CREATE TRIGGER IF NOT EXISTS finance_immutable_update BEFORE UPDATE ON finance_ledger BEGIN SELECT RAISE(ABORT,'Financial ledger entries are immutable; use linked reversals'); END;
CREATE TRIGGER IF NOT EXISTS finance_immutable_delete BEFORE DELETE ON finance_ledger BEGIN SELECT RAISE(ABORT,'Financial ledger entries are immutable; use linked reversals'); END;
CREATE TRIGGER IF NOT EXISTS leave_immutable_update BEFORE UPDATE ON leave_ledger BEGIN SELECT RAISE(ABORT,'Leave ledger entries are immutable; use linked reversals'); END;
CREATE TRIGGER IF NOT EXISTS leave_immutable_delete BEFORE DELETE ON leave_ledger BEGIN SELECT RAISE(ABORT,'Leave ledger entries are immutable; use linked reversals'); END;

CREATE TABLE IF NOT EXISTS payslips(
  id TEXT PRIMARY KEY,
  payroll_id TEXT NOT NULL REFERENCES payroll(id),
  employee_id TEXT NOT NULL REFERENCES employees(id),
  period TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued' CHECK(status IN ('issued','voided')),
  net_halala INTEGER NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  issued_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(payroll_id, employee_id, version)
);
CREATE INDEX IF NOT EXISTS payslips_employee ON payslips(employee_id, period DESC);
CREATE INDEX IF NOT EXISTS payslips_payroll ON payslips(payroll_id);
CREATE INDEX IF NOT EXISTS payslips_period ON payslips(period DESC);

-- Recruitment / applicant tracking.
-- Same record shape as every other collection (JSON data + version + timestamps)
-- so these rows inherit history, the recycle bin and the audit trail. Lookup
-- columns exist only for the joins the lists need; everything else stays in data.
CREATE TABLE IF NOT EXISTS candidates(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,purge_after TEXT);
CREATE INDEX IF NOT EXISTS candidates_purge ON candidates(purge_after);
CREATE TABLE IF NOT EXISTS candidate_documents(id TEXT PRIMARY KEY,candidate_id TEXT NOT NULL REFERENCES candidates(id),kind TEXT NOT NULL DEFAULT 'resume',sha256 TEXT,page_count INTEGER,parse_status TEXT NOT NULL DEFAULT 'pending',data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS candidate_documents_candidate ON candidate_documents(candidate_id,created_at);
CREATE TABLE IF NOT EXISTS vacancies(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS vacancies_created ON vacancies(created_at);
CREATE TABLE IF NOT EXISTS applications(id TEXT PRIMARY KEY,candidate_id TEXT NOT NULL REFERENCES candidates(id),vacancy_id TEXT NOT NULL REFERENCES vacancies(id),stage TEXT NOT NULL DEFAULT 'applied',decision TEXT NOT NULL DEFAULT 'pending',score INTEGER,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL,UNIQUE(candidate_id,vacancy_id));
CREATE INDEX IF NOT EXISTS applications_vacancy ON applications(vacancy_id,stage);
CREATE INDEX IF NOT EXISTS applications_candidate ON applications(candidate_id);
CREATE TABLE IF NOT EXISTS application_events(id TEXT PRIMARY KEY,application_id TEXT NOT NULL REFERENCES applications(id),kind TEXT NOT NULL DEFAULT 'note',at TEXT NOT NULL,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS application_events_application ON application_events(application_id,at);
CREATE TABLE IF NOT EXISTS interviews(id TEXT PRIMARY KEY,application_id TEXT NOT NULL REFERENCES applications(id),scheduled_at TEXT,result TEXT NOT NULL DEFAULT 'pending',data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS interviews_application ON interviews(application_id);
CREATE INDEX IF NOT EXISTS interviews_scheduled ON interviews(scheduled_at);
CREATE TABLE IF NOT EXISTS offers(id TEXT PRIMARY KEY,application_id TEXT NOT NULL REFERENCES applications(id),status TEXT NOT NULL DEFAULT 'draft',data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS offers_application ON offers(application_id);

-- Read-only ZKTeco attendance module.
-- raw_punches keeps every punch pulled from the terminal (or added manually) in
-- its own table so reports never depend on the payroll attendance rows being
-- refreshed first. daily_overrides records approved leave, excused absence and
-- holidays per employee and work date.
CREATE TABLE IF NOT EXISTS raw_punches(
  id TEXT PRIMARY KEY,
  ac_no TEXT NOT NULL,
  employee_id TEXT REFERENCES employees(id),
  punch_time TEXT NOT NULL,
  source TEXT NOT NULL CHECK(source IN ('device','manual')),
  device TEXT,
  note TEXT,
  kind TEXT CHECK(kind IN ('in','out')),
  created_at TEXT NOT NULL,
  UNIQUE(ac_no,punch_time)
);
CREATE INDEX IF NOT EXISTS raw_punches_employee_time ON raw_punches(employee_id,punch_time);
CREATE INDEX IF NOT EXISTS raw_punches_time ON raw_punches(punch_time);
CREATE TABLE IF NOT EXISTS daily_overrides(
  id TEXT PRIMARY KEY,
  ac_no TEXT NOT NULL,
  employee_id TEXT REFERENCES employees(id),
  work_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('leave','excused','holiday')),
  note TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(ac_no,work_date)
);
CREATE INDEX IF NOT EXISTS daily_overrides_date ON daily_overrides(work_date);

CREATE TABLE IF NOT EXISTS violation_events(id TEXT PRIMARY KEY, employee_id TEXT NOT NULL REFERENCES employees(id), data TEXT NOT NULL CHECK(json_valid(data)), version INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS violation_events_occurred ON violation_events(json_extract(data,'$.occurredAt'));
CREATE INDEX IF NOT EXISTS violation_events_employee ON violation_events(employee_id,json_extract(data,'$.occurredAt'));
CREATE UNIQUE INDEX IF NOT EXISTS violation_events_dedupe ON violation_events(json_extract(data,'$.dedupeKey')) WHERE json_extract(data,'$.dedupeKey') IS NOT NULL;

CREATE TABLE IF NOT EXISTS assets(id TEXT PRIMARY KEY,data TEXT NOT NULL CHECK(json_valid(data)),version INTEGER NOT NULL DEFAULT 1,employee_id TEXT REFERENCES employees(id),branch_id TEXT REFERENCES branches(id),created_at TEXT NOT NULL,updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS assets_employee ON assets(employee_id);
CREATE INDEX IF NOT EXISTS assets_branch ON assets(branch_id);
