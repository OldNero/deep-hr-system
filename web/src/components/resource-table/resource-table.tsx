import { Checkbox } from "@/components/ui/checkbox";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Select } from "@/select-control";
import { renderCell } from "./cells";
import { renderRowActions } from "./row-actions";
import { ResourceEmptyState } from "./empty-state";
import { ResourcePagination } from "./pagination";
import { ResourceToolbar } from "./toolbar";

type Row = any;
type Field = any;

export type ResourceTableContext = Record<string, any>;

export function ResourceTable({
  ctx,
  collection,
  compact = false,
  records,
  trainingOnly = false,
}: any) {
  const {
    Badge,
    CalendarDays,
    ChevronLeft,
    ChevronRight,
    Clock3,
    Download,
    EMPLOYEE_COLUMNS,
    Empty,
    Eye,
    Files,
    Filter,
    Pencil,
    Printer,
    Search,
    ShieldCheck,
    SlidersHorizontal,
    Trash2,
    Users,
    X,
    attendanceReportQuery,
    attendanceWindow,
    branch,
    branchName,
    can,
    compactText,
    configs,
    countText,
    currentPage,
    customFilter,
    customFilterValue,
    customOptions,
    data,
    drilldown,
    findEmployee,
    fmtDate,
    gap,
    gapName,
    hasNewBadge,
    hasSupervisorBadge,
    hiddenColumns,
    inAttendancePeriod,
    initials,
    isAdmin,
    isUnderSponsorship,
    lang,
    matchesGap,
    money,
    name,
    nationalityLabel,
    openAction,
    openForm,
    openPayrollReview,
    payrollBounds,
    payrollStartDay,
    profilePage,
    safeRows,
    savedView,
    scoreApplication,
    scoreVacancy,
    scoped,
    scopedEmployees,
    search,
    searchText,
    selected,
    setAttEditor,
    setBankFile,
    setCurrentPage,
    setCustomFilter,
    setCustomFilterValue,
    setDialog,
    setDrilldown,
    setForm,
    setGap,
    setProfile,
    setProfilePage,
    setProfileTab,
    setSearch,
    setSelected,
    setSort,
    setSponsorship,
    sort,
    sponsorship,
    sponsorshipOptions,
    activeView,
    views,
    onApplyView,
    onDeleteView,
    onSaveView,
    t,
  } = ctx;
  const tablePage = compact ? profilePage : currentPage;
  const setTablePage = compact ? setProfilePage : setCurrentPage;
  const cfg = configs[collection] || {};
  let rows = (records || scoped(collection)).filter((r: Row) => {
    const periodMatches =
      !drilldown ||
      drilldown.collection !== collection ||
      ((!drilldown.status || r.status === drilldown.status) &&
        (!drilldown.type || r.type === drilldown.type) &&
        (!drilldown.month ||
          (collection === "leave"
            ? String(r.startDate || "").slice(0, 7) <= drilldown.month &&
              String(r.endDate || "").slice(0, 7) >= drilldown.month
            : String(
                r[drilldown.dateKey] ||
                  r.workDate ||
                  r.period ||
                  r.requestDate ||
                  r.joinDate ||
                  ""
              ).startsWith(drilldown.month))));
    const str = searchText(
      [
        r.joinDate,
        r.endDate,
        r.nameAr,
        r.nameEn,
        r.name,
        r.title,
        r.period,
        r.register,
        r.workDate,
        r.startDate,
        r.status,
        r.occupationCode,
        r.occupationGroup,
        r.iqamaNumber,
        r.passportNumber,
        r.phone,
        r.iban,
        r.email,
        r.jobTitle,
        r.nationality,
        nationalityLabel(r.nationality, "ar"),
        nationalityLabel(r.nationality, "en"),
        name(findEmployee(r.employeeId)),
        ...Object.values(r.customValues || {}),
      ].join(" ")
    );
    const compactStr = compactText(str);
    const term = searchText(search).trim();
    const compactTerm = compactText(term);
    return (
      periodMatches &&
      (compact ||
        collection !== "attendance" ||
        inAttendancePeriod(r, attendanceWindow)) &&
      (collection !== "employees" ||
        !customFilter ||
        !customFilterValue ||
        String(r.customValues?.[customFilter] ?? "")
          .toLowerCase()
          .includes(customFilterValue.toLowerCase())) &&
      (collection !== "employees" ||
        !gap ||
        ((r.status === "active" || !r.status) && matchesGap(r, gap))) &&
      (collection !== "employees" ||
        !sponsorship ||
        (sponsorship === "under"
          ? isUnderSponsorship(r)
          : !isUnderSponsorship(r))) &&
      (collection !== "employees" ||
        !trainingOnly ||
        r.workerStatus === "training") &&
      (str.includes(term) ||
        (compactTerm.length >= 4 && compactStr.includes(compactTerm))) &&
      (collection !== "employees" ||
        savedView === "all" ||
        (savedView === "active" && r.status === "active") ||
        (savedView === "pending" &&
          ["pending", "draft", "reported"].includes(r.status)))
    );
  });
  if (sort === "name")
    rows = [...rows].sort((a, b) =>
      String(
        a.nameAr ||
          name(findEmployee(a.employeeId)) ||
          a.period ||
          a.workDate ||
          ""
      ).localeCompare(
        String(
          b.nameAr ||
            name(findEmployee(b.employeeId)) ||
            b.period ||
            b.workDate ||
            ""
        ),
        lang
      )
    );
  else
    rows = [...rows].sort((a, b) =>
      String(b.createdAt || b.workDate || b.startDate || "").localeCompare(
        String(a.createdAt || a.workDate || a.startDate || "")
      )
    );
  const columns: Row = {
    candidates: [
      ["nameAr", t('candidate')],
      ["phone", t('mobile')],
      ["email", t('email-2')],
      ["nationality", t('nationality')],
      ["totalYears", t('years-2')],
      ["educationLevel", t('education')],
      ["status", t('status')],
    ],
    vacancies: [
      ["titleAr", t('vacancy')],
      ["branchId", t('branch')],
      ["jobId", t('job-title')],
      ["openings", t('openings')],
      ["openedDate", t('opened')],
      ["status", t('status')],
    ],
    applications: [
      ["candidateId", t('candidate')],
      ["vacancyId", t('vacancy')],
      ["stage", t('stage')],
      ["score", t('score')],
      ["appliedDate", t('applied')],
      ["decision", t('decision')],
    ],
    interviews: [
      ["applicationId", t('application')],
      ["scheduledAt", t('scheduled')],
      ["interviewerName", t('interviewer')],
      ["mode", t('mode')],
      ["result", t('result')],
    ],
    privacyRequests: [
      ["employee", t('employee')],
      ["type", t('request-type')],
      ["requestedDate", t('received')],
      ["dueDate", t('follow-up')],
      ["status", t('status')],
    ],
    processingPurposes: [
      ["nameAr", t('purpose')],
      ["legalBasis", t('legal-basis')],
      ["retentionDays", t('retention-days')],
      ["reviewDate", t('next-review')],
      ["status", t('status')],
    ],
    shiftAssignments: [
      ["employee", t('employee')],
      ["shiftId", t('shift')],
      ["startDate", t('from')],
      ["endDate", t('to')],
      ["weekdays", t('workdays')],
      ["status", t('status')],
    ],
    reminderRules: [
      ["nameAr", t('rule')],
      ["thresholds", t('days-before-deadline')],
      ["status", t('status')],
    ],
    employees: EMPLOYEE_COLUMNS.map(([k, ar, en]: [string, string, string]) => [
      k,
      t(ar, en),
    ]),
    attendance: [
      ["employee", t('employee')],
      ["workDate", t('work-date')],
      ["checkIn", t('check-in')],
      ["checkOut", t('check-out')],
      ["lateMinutes", t('late-min')],
      ["status", t('status')],
    ],
    shifts: [
      ["nameAr", t('shift')],
      ["branchId", t('branch')],
      ["startTime", t('start')],
      ["endTime", t('end-2')],
      ["breakMinutes", t('break')],
      ["effectiveFrom", t('effective-from-2')],
      ["effectiveTo", t('effective-to')],
    ],
    leave: [
      ["employee", t('employee')],
      ["type", t('type')],
      ["startDate", t('from')],
      ["endDate", t('to')],
      ["days", t('days-2')],
      ["status", t('status')],
    ],
    advances: [
      ["employee", t('employee')],
      ["requestDate", t('requested')],
      ["amountHalala", t('principal')],
      ["outstandingHalala", t('outstanding-2')],
      ["status", t('status')],
    ],
    deductions: [
      ["employee", t('employee')],
      ["period", t('period')],
      ["category", t('category')],
      ["amountHalala", t('amount')],
      ["status", t('status')],
    ],
    shortages: [
      ["businessDate", t('business-date')],
      ["branchId", t('branch')],
      ["till", t('till')],
      ["varianceHalala", t('variance')],
      ["status", t('status')],
    ],
    payroll: [
      ["period", t('payroll-month')],
      ["branchId", t('branch')],
      ["total", t('estimated-net')],
      ["status", t('status')],
    ],
    documents: [
      ["employee", t('employee')],
      ["name", t('document-2')],
      ["type", t('type')],
      ["expiryDate", t('expiry')],
      ["status", t('status')],
    ],
    contracts: [
      ["employee", t('employee')],
      ["type", t('contract-type')],
      ["startDate", t('start')],
      ["endDate", t('end')],
      ["status", t('status')],
    ],
    customFields: [
      ["labelAr", t('field-name')],
      ["key", t('stable-key')],
      ["type", t('type')],
      ["classification", t('classification-2')],
      ["status", t('status')],
    ],
    branches: [
      ["nameAr", t('name')],
      ["code", t('code')],
      ["address", t('address')],
      ["status", t('status')],
    ],
    departments: [
      ["nameAr", t('arabic-name')],
      ["nameEn", t('english-name')],
    ],
    jobs: [
      ["occupationCode", t('occupation-code')],
      ["nameAr", t('arabic-title')],
      ["occupationGroup", t('occupation-group')],
      ["nameEn", t('english-title')],
    ],
    policies: [
      ["nameAr", t('policy')],
      ["category", t('category')],
      ["effectiveDate", t('effective-from')],
      ["status", t('status')],
    ],
  };
  const cols = columns[collection] || [
    ["nameAr", t('name')],
    ["status", t('status')],
  ];
  if (collection === "employees") {
    const fieldKey = localStorage.getItem("deep-hr-custom-column");
    const f = customOptions.find((f: any) => f.key === fieldKey);
    if (f)
      cols.splice(cols.length - 1, 0, [
        `custom:${f.key}`,
        lang === "ar" ? f.labelAr : f.labelEn || f.labelAr,
      ]);
  }
  const shownCols =
    collection === "employees"
      ? cols.filter(
          (column: any[]) =>
            column[0] === "employee" || !hiddenColumns.includes(column[0])
        )
      : cols;
  const cellContext = {
    Badge,
    branchName,
    collection,
    configs,
    data,
    findEmployee,
    fmtDate,
    hasNewBadge,
    hasSupervisorBadge,
    initials,
    lang,
    money,
    name,
    nationalityLabel,
    payrollBounds,
    payrollStartDay,
    safeRows,
    setDialog,
    setProfile,
    setProfileTab,
    t,
  };
  const rowActionsContext = {
    can,
    collection,
    isAdmin,
    openAction,
    openForm,
    openPayrollReview,
    scoreApplication,
    scoreVacancy,
    setAttEditor,
    setBankFile,
    setDialog,
    setForm,
    t,
  };

  return (
    <section className={"overflow-hidden rounded-xl border border-border bg-card text-[13px] " + (compact ? "" : "")}>
      {!compact && (
        <ResourceToolbar
          collection={collection}
          search={search}
          setSearch={setSearch}
          sort={sort}
          setSort={setSort}
          can={can}
          branch={branch}
          lang={lang}
          customFilter={customFilter}
          customFilterValue={customFilterValue}
          sponsorship={sponsorship}
          attendanceReportQuery={attendanceReportQuery}
          t={t}
          views={views}
          activeView={activeView}
          onSaveView={onSaveView}
          onApplyView={onApplyView}
          onDeleteView={onDeleteView}
          onColumns={() => {
            setDialog({ kind: "columns" });
            setForm({
              customColumn: localStorage.getItem("deep-hr-custom-column") || "",
            });
          }}
        />
      )}
      {!compact && collection === "employees" && gap && (
        <div className="flex items-center gap-2 border-y border-border bg-muted/40 px-4 py-2.5 text-[13px] text-muted-foreground">
          <Filter size={14} />
          {t('missing-data-filter')}: {gapName(gap)} ·{" "}
          {t('records-2', [countText(rows.length)])}
          <button className="ms-auto inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline" onClick={() => setGap("")}>
            <X size={12} />
            {t('clear-filter')}
          </button>
        </div>
      )}
      {!compact && drilldown?.collection === collection && (
        <div className="flex items-center gap-2 border-y border-border bg-muted/40 px-4 py-2.5 text-[13px] text-muted-foreground">
          <CalendarDays size={14} />
          {t('period-report')}: {drilldown?.month}{" "}
          {drilldown?.type === "annual"
            ? t('annual-leave')
            : drilldown?.type === "sick"
            ? t('sick-leave')
            : ""}
          <button className="ms-auto inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline" onClick={() => setDrilldown(null)}>
            <X size={12} />
            {t('clear-filter')}
          </button>
        </div>
      )}
      {!compact && collection === "employees" && (
        <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 [&>svg]:shrink-0 [&>svg]:text-muted-foreground">
          <ShieldCheck size={15} />
          {sponsorshipOptions.map((option: any) => (
            <button
              key={option.key}
              className={"flex min-h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] font-semibold transition-colors " + (sponsorship === option.key ? "border-foreground/30 bg-foreground/5 text-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}
              aria-pressed={sponsorship === option.key}
              onClick={() => {
                setSponsorship(option.key);
                setCurrentPage(1);
              }}
            >
              {t(option.ar, option.en)}
              <em>
                {countText(
                  option.key === ""
                    ? scopedEmployees.length
                    : scopedEmployees.filter((e: any) =>
                        option.key === "under"
                          ? isUnderSponsorship(e)
                          : !isUnderSponsorship(e)
                      ).length
                )}
              </em>
            </button>
          ))}
        </div>
      )}
      {!compact && collection === "employees" && customOptions.length > 0 && (
        <div className="flex items-center gap-2.5 px-4 pb-3">
          <Filter size={14} />
          <Select
            aria-label={t('filter-by-custom-field')}
            value={customFilter}
            onChange={(e: any) => {
              setCustomFilter(e.target.value);
              setCustomFilterValue("");
              setCurrentPage(1);
            }}
          >
            <option value="">
              {t('filter-additional-information')}
            </option>
            {customOptions.map((f: any) => (
              <option key={f.key} value={f.key}>
                {lang === "ar" ? f.labelAr : f.labelEn}
              </option>
            ))}
          </Select>
          {customFilter && (
            <Input
              className="h-9 w-44"
              aria-label={t('filter-value-2')}
              type={
                customOptions.find((f: any) => f.key === customFilter)?.type ===
                "date"
                  ? "date"
                  : "text"
              }
              value={customFilterValue}
              placeholder={t('filter-value')}
              onChange={(e) => {
                setCustomFilterValue(e.target.value);
                setCurrentPage(1);
              }}
            />
          )}
          {customFilter && (
            <button
              className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              onClick={() => {
                setCustomFilter("");
                setCustomFilterValue("");
              }}
              aria-label={t('clear-filter')}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
      {selected.length > 0 && (
        <div className="flex items-center gap-3 border-t border-border bg-muted/40 px-4 py-2.5 text-[13px] text-muted-foreground">
          <span>
            {countText(selected.length)} {t('records-selected')}
          </span>
          <button className="inline-flex items-center gap-1 text-xs font-semibold text-destructive hover:underline" onClick={() => setSelected([])}>
            {t('clear-selection')}
          </button>
          {can("exports") && (
            <a
              href={`/api/reports/${collection}.csv?ids=${selected.join(
                ","
              )}&lang=${lang}`}
            >
              {t('export-selected')}
            </a>
          )}
        </div>
      )}
      {!rows.length ? (
        <ResourceEmptyState
          Empty={Empty}
          collection={collection}
          search={search}
          trainingOnly={trainingOnly}
          isAdmin={isAdmin}
          openForm={openForm}
          t={t}
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  {!compact && (
                    <TableHead className="w-10">
                      <Checkbox
                        aria-label={t('select-all')}
                        checked={
                          selected.length === rows.length && rows.length > 0
                        }
                        onCheckedChange={(checked) =>
                          setSelected(
                            checked ? rows.map((r: Row) => r.id) : []
                          )
                        }
                      />
                    </TableHead>
                  )}
                  {shownCols.map(([key, title]: string[]) => (
                    <TableHead key={key}>{title}</TableHead>
                  ))}
                  <TableHead>{t('actions-2')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows
                  .slice((tablePage - 1) * 10, tablePage * 10)
                  .map((r: Row) => (
                    <TableRow key={r.id}>
                      {!compact && (
                        <TableCell className="w-10">
                          <Checkbox
                            aria-label={t('select-record')}
                            checked={selected.includes(r.id)}
                            onCheckedChange={(checked) =>
                              setSelected(
                                checked
                                  ? [...selected, r.id]
                                  : selected.filter((id: any) => id !== r.id)
                              )
                            }
                          />
                        </TableCell>
                      )}
                      {shownCols.map(([key]: string[]) => (
                        <TableCell key={key}>
                          {renderCell(cellContext, r, key)}
                        </TableCell>
                      ))}
                      <TableCell>
                        {renderRowActions(rowActionsContext, r)}
                      </TableCell>
                    </TableRow>
                  ))}
              </TableBody>
            </Table>
          </div>
          <ResourcePagination
            rowsCount={rows.length}
            tablePage={tablePage}
            setTablePage={setTablePage}
            countText={countText}
            t={t}
          />
        </>
      )}
    </section>
  );
}
