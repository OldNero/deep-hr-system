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
      ["nameAr", t("المرشح", "Candidate")],
      ["phone", t("الجوال", "Mobile")],
      ["email", t("البريد", "Email")],
      ["nationality", t("الجنسية", "Nationality")],
      ["totalYears", t("سنوات الخبرة", "Years")],
      ["educationLevel", t("المؤهل", "Education")],
      ["status", t("الحالة", "Status")],
    ],
    vacancies: [
      ["titleAr", t("الوظيفة", "Vacancy")],
      ["branchId", t("الفرع", "Branch")],
      ["jobId", t("المسمى", "Job title")],
      ["openings", t("الشواغر", "Openings")],
      ["openedDate", t("تاريخ الفتح", "Opened")],
      ["status", t("الحالة", "Status")],
    ],
    applications: [
      ["candidateId", t("المرشح", "Candidate")],
      ["vacancyId", t("الوظيفة", "Vacancy")],
      ["stage", t("المرحلة", "Stage")],
      ["score", t("الدرجة", "Score")],
      ["appliedDate", t("تاريخ التقديم", "Applied")],
      ["decision", t("القرار", "Decision")],
    ],
    interviews: [
      ["applicationId", t("الطلب", "Application")],
      ["scheduledAt", t("الموعد", "Scheduled")],
      ["interviewerName", t("المقابل", "Interviewer")],
      ["mode", t("الطريقة", "Mode")],
      ["result", t("النتيجة", "Result")],
    ],
    privacyRequests: [
      ["employee", t("الموظف", "Employee")],
      ["type", t("نوع الطلب", "Request type")],
      ["requestedDate", t("تاريخ الاستلام", "Received")],
      ["dueDate", t("موعد المتابعة", "Follow-up")],
      ["status", t("الحالة", "Status")],
    ],
    processingPurposes: [
      ["nameAr", t("الغرض", "Purpose")],
      ["legalBasis", t("الأساس النظامي", "Legal basis")],
      ["retentionDays", t("أيام الاحتفاظ", "Retention days")],
      ["reviewDate", t("المراجعة القادمة", "Next review")],
      ["status", t("الحالة", "Status")],
    ],
    shiftAssignments: [
      ["employee", t("الموظف", "Employee")],
      ["shiftId", t("الوردية", "Shift")],
      ["startDate", t("من", "From")],
      ["endDate", t("إلى", "To")],
      ["weekdays", t("أيام العمل", "Workdays")],
      ["status", t("الحالة", "Status")],
    ],
    reminderRules: [
      ["nameAr", t("القاعدة", "Rule")],
      ["thresholds", t("الأيام قبل الموعد", "Days before deadline")],
      ["status", t("الحالة", "Status")],
    ],
    employees: EMPLOYEE_COLUMNS.map(([k, ar, en]: [string, string, string]) => [
      k,
      t(ar, en),
    ]),
    attendance: [
      ["employee", t("الموظف", "Employee")],
      ["workDate", t("يوم العمل", "Work date")],
      ["checkIn", t("الدخول", "Check-in")],
      ["checkOut", t("الخروج", "Check-out")],
      ["lateMinutes", t("التأخر (دقيقة)", "Late (min)")],
      ["status", t("الحالة", "Status")],
    ],
    shifts: [
      ["nameAr", t("الوردية", "Shift")],
      ["branchId", t("الفرع", "Branch")],
      ["startTime", t("البداية", "Start")],
      ["endTime", t("النهاية", "End")],
      ["breakMinutes", t("الاستراحة", "Break")],
    ],
    leave: [
      ["employee", t("الموظف", "Employee")],
      ["type", t("النوع", "Type")],
      ["startDate", t("من", "From")],
      ["endDate", t("إلى", "To")],
      ["days", t("الأيام", "Days")],
      ["status", t("الحالة", "Status")],
    ],
    advances: [
      ["employee", t("الموظف", "Employee")],
      ["requestDate", t("تاريخ الطلب", "Requested")],
      ["amountHalala", t("المبلغ", "Principal")],
      ["outstandingHalala", t("المتبقي", "Outstanding")],
      ["status", t("الحالة", "Status")],
    ],
    deductions: [
      ["employee", t("الموظف", "Employee")],
      ["period", t("الفترة", "Period")],
      ["category", t("الفئة", "Category")],
      ["amountHalala", t("المبلغ", "Amount")],
      ["status", t("الحالة", "Status")],
    ],
    shortages: [
      ["businessDate", t("يوم العمل", "Business date")],
      ["branchId", t("الفرع", "Branch")],
      ["till", t("الصندوق", "Till")],
      ["varianceHalala", t("الفرق", "Variance")],
      ["status", t("الحالة", "Status")],
    ],
    payroll: [
      ["period", t("شهر الرواتب", "Payroll month")],
      ["branchId", t("الفرع", "Branch")],
      ["total", t("صافي تقديري", "Estimated net")],
      ["status", t("الحالة", "Status")],
    ],
    documents: [
      ["employee", t("الموظف", "Employee")],
      ["name", t("الوثيقة", "Document")],
      ["type", t("النوع", "Type")],
      ["expiryDate", t("انتهاء الصلاحية", "Expiry")],
      ["status", t("الحالة", "Status")],
    ],
    contracts: [
      ["employee", t("الموظف", "Employee")],
      ["type", t("نوع العقد", "Contract type")],
      ["startDate", t("البداية", "Start")],
      ["endDate", t("الانتهاء", "End")],
      ["status", t("الحالة", "Status")],
    ],
    customFields: [
      ["labelAr", t("اسم الحقل", "Field name")],
      ["key", t("المفتاح الثابت", "Stable key")],
      ["type", t("النوع", "Type")],
      ["classification", t("تصنيف الوصول", "Classification")],
      ["status", t("الحالة", "Status")],
    ],
    branches: [
      ["nameAr", t("الاسم", "Name")],
      ["code", t("الرمز", "Code")],
      ["address", t("العنوان", "Address")],
      ["status", t("الحالة", "Status")],
    ],
    departments: [
      ["nameAr", t("الاسم بالعربية", "Arabic name")],
      ["nameEn", t("الاسم بالإنجليزية", "English name")],
    ],
    jobs: [
      ["occupationCode", t("الرمز المهني", "Occupation code")],
      ["nameAr", t("المسمى بالعربية", "Arabic title")],
      ["occupationGroup", t("المجموعة المهنية", "Occupation group")],
      ["nameEn", t("المسمى بالإنجليزية", "English title")],
    ],
    policies: [
      ["nameAr", t("السياسة", "Policy")],
      ["category", t("الفئة", "Category")],
      ["effectiveDate", t("السريان", "Effective from")],
      ["status", t("الحالة", "Status")],
    ],
  };
  const cols = columns[collection] || [
    ["nameAr", t("الاسم", "Name")],
    ["status", t("الحالة", "Status")],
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
    <section className={"overflow-hidden rounded-xl border border-border bg-card " + (compact ? "" : "")}>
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
          onColumns={() => {
            setDialog({ kind: "columns" });
            setForm({
              customColumn: localStorage.getItem("deep-hr-custom-column") || "",
            });
          }}
        />
      )}
      {!compact && collection === "employees" && gap && (
        <div className="drilldown-bar">
          <Filter size={14} />
          {t("مرشّح النواقص", "Missing-data filter")}: {gapName(gap)} ·{" "}
          {t(
            `${countText(rows.length)} سجل`,
            `${countText(rows.length)} records`
          )}
          <button className="text-button" onClick={() => setGap("")}>
            <X size={12} />
            {t("مسح المرشح", "Clear filter")}
          </button>
        </div>
      )}
      {!compact && drilldown?.collection === collection && (
        <div className="drilldown-bar">
          <CalendarDays size={14} />
          {t("تقرير الفترة", "Period report")}: {drilldown?.month}{" "}
          {drilldown?.type === "annual"
            ? t("· إجازة سنوية", "· Annual leave")
            : drilldown?.type === "sick"
            ? t("· إجازة مرضية", "· Sick leave")
            : ""}
          <button className="text-button" onClick={() => setDrilldown(null)}>
            <X size={12} />
            {t("مسح المرشح", "Clear filter")}
          </button>
        </div>
      )}
      {!compact && collection === "employees" && (
        <div className="table-refine sponsor-seg">
          <ShieldCheck size={15} />
          {sponsorshipOptions.map((option: any) => (
            <button
              key={option.key}
              className={sponsorship === option.key ? "active" : ""}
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
        <div className="table-refine">
          <Filter size={14} />
          <Select
            aria-label={t("تصفية بحقل مخصص", "Filter by custom field")}
            value={customFilter}
            onChange={(e: any) => {
              setCustomFilter(e.target.value);
              setCustomFilterValue("");
              setCurrentPage(1);
            }}
          >
            <option value="">
              {t("تصفية بمعلومات إضافية", "Filter additional information")}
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
              aria-label={t("قيمة المرشح", "Filter value")}
              type={
                customOptions.find((f: any) => f.key === customFilter)?.type ===
                "date"
                  ? "date"
                  : "text"
              }
              value={customFilterValue}
              placeholder={t("القيمة المطلوبة...", "Filter value…")}
              onChange={(e) => {
                setCustomFilterValue(e.target.value);
                setCurrentPage(1);
              }}
            />
          )}
          {customFilter && (
            <button
              className="icon-button"
              onClick={() => {
                setCustomFilter("");
                setCustomFilterValue("");
              }}
              aria-label={t("مسح المرشح", "Clear filter")}
            >
              <X size={14} />
            </button>
          )}
        </div>
      )}
      {selected.length > 0 && (
        <div className="selection-bar">
          <span>
            {countText(selected.length)} {t("سجلات محددة", "records selected")}
          </span>
          <button className="text-button" onClick={() => setSelected([])}>
            {t("إلغاء التحديد", "Clear selection")}
          </button>
          {can("exports") && (
            <a
              href={`/api/reports/${collection}.csv?ids=${selected.join(
                ","
              )}&lang=${lang}`}
            >
              {t("تصدير المحدد", "Export selected")}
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
                        aria-label={t("تحديد الكل", "Select all")}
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
                  <TableHead>{t("الإجراءات", "Actions")}</TableHead>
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
                            aria-label={t("تحديد السجل", "Select record")}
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
