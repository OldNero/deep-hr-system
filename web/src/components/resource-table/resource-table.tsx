import { Select } from "@/select-control";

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
    const f = customOptions.find((f:any) => f.key === fieldKey);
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
  function cell(r: Row, key: string) {
    const fieldDef = (configs[collection]?.fields || []).find(
      (field: Field) => field.key === key
    );
    if (fieldDef && key !== "employee") {
      if (fieldDef.type === "money")
        return (
          <span className="tabular">
            {r[key] == null || r[key] === "" ? "—" : money(r[key])}
          </span>
        );
      if (fieldDef.type === "date")
        return <bdi>{r[key] ? fmtDate(r[key]) : "—"}</bdi>;
      if (fieldDef.type === "select") {
        const option = (fieldDef.options || []).find(
          (entry: Row) => entry.value === r[key]
        );
        if (option) return option.label;
        if (key === "jobTitleId" && r.jobTitle) return r.jobTitle;
        return r[key] || "—";
      }
    }
    if (collection === "payroll" && key === "period") {
      const range =
        r.periodStart && r.periodEnd
          ? { start: String(r.periodStart), end: String(r.periodEnd) }
          : payrollBounds(String(r.period || ""));
      return (
        <span className="tabular">
          <bdi dir="ltr">{r.period || "—"}</bdi>
          {payrollStartDay > 1 && (
            <>
              <br />
              <small className="muted" dir="ltr">
                {range.start} → {range.end}
              </small>
            </>
          )}
        </span>
      );
    }
    if (key === "employee") {
      const e = collection === "employees" ? r : findEmployee(r.employeeId);
      return (
        <button
          className="employee-cell"
          onClick={() => {
            setProfile(e);
            setProfileTab("overview");
          }}
        >
          <span className="avatar">{initials(name(e))}</span>
          <span>
            <strong>
              {name(e) || "—"}
              {collection === "employees" &&
                (hasNewBadge(e) || hasSupervisorBadge(e)) && (
                  <span className="name-badges">
                    {hasNewBadge(e) && (
                      <span className="badge badge-new">
                        {t("جديد", "New")}
                      </span>
                    )}
                    {hasSupervisorBadge(e) && (
                      <span className="badge badge-supervisor">
                        {t("مشرف فرع", "Supervisor")}
                      </span>
                    )}
                  </span>
                )}
            </strong>
            {e.iqamaNumber && <small dir="ltr">{e.iqamaNumber}</small>}
          </span>
        </button>
      );
    }
    if (key === "leaveBalance")
      return r.leaveBalance?.accrualStartDate ? (
        <span className="tabular">
          {Number(r.leaveBalance.availableDays || 0).toFixed(2)}{" "}
          {t("يوم", "days")}
        </span>
      ) : (
        <span className="muted">
          {t("تاريخ غير متوفر", "Date unavailable")}
        </span>
      );
    if (key === "shiftId") {
      const sh = safeRows(data.shifts).find((s:any) => s.id === r.shiftId);
      return sh ? (lang === "ar" ? sh.nameAr : sh.nameEn || sh.nameAr) : "—";
    }
    if (key === "weekdays")
      return (r.weekdays || [])
        .map((d: number) =>
          t(
            ["أحد", "اثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"][d],
            ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]
          )
        )
        .join("، ");
    if (key === "thresholds") return (r.thresholds || []).join(" / ");
    if (key === "status") return <Badge value={r[key] || "draft"} />;
    if (key === "branchId") return branchName(r[key]);
    if (key === "jobTitleId") {
      const job = safeRows(data.jobs).find((j:any) => j.id === r[key]);
      return job
        ? lang === "ar"
          ? job.nameAr
          : job.nameEn || job.nameAr
        : r.jobTitle || "—";
    }
    if (key.endsWith("Halala"))
      return (
        <span className="tabular" dir="auto">
          {money(r[key])}
        </span>
      );
    if (key === "total")
      return money(r.totals?.netHalala || r.totals?.net || 0);
    if (["checkIn", "checkOut"].includes(key)) {
      if (!r[key]) return "—";
      if (/^\d{2}:\d{2}$/.test(r[key])) return <bdi>{r[key]}</bdi>;
      const d = new Date(r[key]);
      return Number.isNaN(d.getTime())
        ? "—"
        : new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-nu-latn" : "en-GB", {
            timeZone: "Asia/Riyadh",
            hour: "2-digit",
            minute: "2-digit",
          }).format(d);
    }
    if (key.endsWith("Date")) return fmtDate(r[key]);
    if (key === "nameAr" || key === "labelAr")
      return (
        <strong>
          {lang === "ar"
            ? r[key]
            : r[key === "nameAr" ? "nameEn" : "labelEn"] || r[key]}
        </strong>
      );
    if (key === "type")
      return (
        (
          {
            access: t("وصول", "Access"),
            correction: t("تصحيح", "Correction"),
            deletion: t("حذف", "Deletion"),
            restriction: t("تقييد", "Restriction"),
            annual: t("سنوية", "Annual"),
            sick: t("مرضية", "Sick"),
            fixed: t("محدد المدة", "Fixed term"),
            indefinite: t("غير محدد المدة", "Indefinite"),
            iqama: t("هوية / إقامة", "Identity / iqama"),
            passport: t("جواز سفر", "Passport"),
          } as Row
        )[r[key]] ||
        r[key] ||
        "—"
      );
    if (key === "nationality") return nationalityLabel(r[key], lang) || "—";
    if (key.startsWith("custom:"))
      return String(r.customValues?.[key.slice(7)] ?? "—");
    return r[key] ?? "—";
  }
  const rowActions = (r: Row) => {
    if (!isAdmin)
      return (
        <button
          className="icon-button"
          title={t("تفاصيل", "Details")}
          onClick={() => {
            setDialog({ kind: "details", collection, record: r });
          }}
        >
          <Eye size={16} />
        </button>
      );
    const acts: Row = {
      leave: {
        draft: ["approve", "cancel"],
        pending: ["approve", "cancel"],
        approved: ["cancel"],
      },
      advances: {
        draft: ["approve"],
        pending: ["approve"],
        approved: ["disburse"],
        disbursed: ["repay", "reverse"],
        partially_repaid: ["repay"],
        repaid: [],
      },
      deductions: {
        draft: ["approve"],
        pending: ["approve"],
        approved: ["post"],
        posted: ["reverse"],
      },
      shortages: {
        reported: ["transition"],
        investigating: ["transition"],
        reconciled: ["transition"],
        company_loss: ["transition"],
        proposed_recovery: ["transition"],
      },
      payroll: {
        draft: ["calculate", "validate"],
        validated: ["approve"],
        approved: ["lock"],
        locked: ["settle"],
      },
    };
    const actions = acts[collection]?.[r.status || "draft"] || [];
    return (
      <div className="row-actions">
        {collection === "payroll" &&
          ["draft", "calculated", "validated"].includes(
            String(r.status || "draft")
          ) && (
            <button
              className="mini-action"
              onClick={() => openPayrollReview(r)}
            >
              {t("مراجعة البنود", "Review lines")}
            </button>
          )}
        {collection === "payroll" && r.lines?.length > 0 && (
          <button className="mini-action" onClick={() => setBankFile(r)}>
            {t("ملف الأجور (الراجحي)", "WPS file (Al Rajhi)")}
          </button>
        )}
        {actions.slice(0, 2).map((a: string) => (
          <button
            className="mini-action"
            key={a}
            onClick={() => openAction(collection, r, a)}
          >
            {
              (
                {
                  approve: t("اعتماد", "Approve"),
                  cancel: t("إلغاء", "Cancel"),
                  disburse: t("صرف", "Disburse"),
                  repay: t("سداد", "Repay"),
                  reverse: t("عكس", "Reverse"),
                  post: t("ترحيل", "Post"),
                  transition: t("متابعة", "Progress"),
                  calculate: t("حساب", "Calculate"),
                  validate: t("تحقق", "Validate"),
                  lock: t("إقفال", "Lock"),
                  settle: t("تسوية", "Settle"),
                } as Row
              )[a]
            }
          </button>
        ))}
        {r.fileId && can("attachments") && can("exports") && (
          <a
            className="icon-button"
            aria-label={t("تنزيل المرفق", "Download attachment")}
            href={`/api/files/${r.fileId}`}
            target="_blank"
          >
            <Download size={15} />
          </a>
        )}
        <button
          className="icon-button"
          aria-label={t("تفاصيل السجل", "Record details")}
          onClick={() => setDialog({ kind: "details", collection, record: r })}
        >
          <Eye size={15} />
        </button>
        {!["posted", "locked", "paid", "settled"].includes(r.status) && (
          <>
            <button
              className="icon-button"
              aria-label={t("نقل إلى سلة المحذوفات", "Move to recycle bin")}
              title={t("نقل إلى سلة المحذوفات", "Move to recycle bin")}
              onClick={() => {
                setDialog({ kind: "trash-move", collection, record: r });
                setForm({ reason: "" });
              }}
            >
              <Trash2 size={15} />
            </button>
            <button
              className="icon-button"
              aria-label={t("تعديل", "Edit")}
              onClick={() =>
                collection === "attendance"
                  ? setAttEditor({
                      employeeId: r.employeeId,
                      workDate: r.workDate,
                      record: r,
                    })
                  : openForm(collection, r)
              }
            >
              <Pencil size={15} />
            </button>
          </>
        )}
      </div>
    );
  };
  return (
    <section className={"card resource-card " + (compact ? "compact" : "")}>
      {!compact && (
        <div className="table-toolbar">
          <div className="table-search">
            <Search size={17} />
            <input
              aria-label={t("بحث في السجلات", "Search records")}
              placeholder={
                collection === "employees"
                  ? t(
                      "ابحث بالاسم، رقم الهوية / الإقامة، أو بيانات الموظف...",
                      "Search name, ID/Iqama number or details…"
                    )
                  : t("ابحث في السجلات...", "Search records…")
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="toolbar-actions">
            <Select
              aria-label={t("ترتيب السجلات", "Sort records")}
              className="control"
              value={sort}
              onChange={(e:any) => setSort(e.target.value)}
            >
              <option value="name">{t("ترتيب بالاسم", "Sort by name")}</option>
              <option value="recent">{t("الأحدث أولاً", "Most recent")}</option>
            </Select>
            {collection === "employees" && (
              <button
                className="button secondary small"
                onClick={() => {
                  setDialog({ kind: "columns" });
                  setForm({
                    customColumn:
                      localStorage.getItem("deep-hr-custom-column") || "",
                  });
                }}
              >
                <SlidersHorizontal size={15} />
                {t("الأعمدة", "Columns")}
              </button>
            )}
            {can("reports") && can("print") && (
              <a
                className="button secondary small"
                target="_blank"
                href={`/api/reports/${collection}.html?branch=${branch}&lang=${lang}&search=${encodeURIComponent(
                  search
                )}&customField=${encodeURIComponent(
                  customFilter
                )}&customValue=${encodeURIComponent(
                  customFilterValue
                )}&sponsorship=${
                  collection === "employees" ? sponsorship : ""
                }${collection === "attendance" ? attendanceReportQuery : ""}`}
              >
                <Printer size={15} />
                {t("طباعة", "Print")}
              </a>
            )}
            {can("reports") && can("exports") && (
              <a
                className="button secondary small"
                href={`/api/reports/${collection}.csv?branch=${branch}&lang=${lang}&search=${encodeURIComponent(
                  search
                )}&customField=${encodeURIComponent(
                  customFilter
                )}&customValue=${encodeURIComponent(
                  customFilterValue
                )}&sponsorship=${
                  collection === "employees" ? sponsorship : ""
                }${collection === "attendance" ? attendanceReportQuery : ""}`}
              >
                <Download size={15} />
                {t("تصدير", "Export")}
              </a>
            )}
          </div>
        </div>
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
          {sponsorshipOptions.map((option:any) => (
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
                    : scopedEmployees.filter((e:any) =>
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
            onChange={(e:any) => {
              setCustomFilter(e.target.value);
              setCustomFilterValue("");
              setCurrentPage(1);
            }}
          >
            <option value="">
              {t("تصفية بمعلومات إضافية", "Filter additional information")}
            </option>
            {customOptions.map((f:any) => (
              <option key={f.key} value={f.key}>
                {lang === "ar" ? f.labelAr : f.labelEn}
              </option>
            ))}
          </Select>
          {customFilter && (
            <input
              aria-label={t("قيمة المرشح", "Filter value")}
              type={
                customOptions.find((f:any) => f.key === customFilter)?.type ===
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
        <Empty
          icon={
            collection === "employees"
              ? Users
              : collection === "attendance"
              ? Clock3
              : Files
          }
          title={
            search
              ? t("لا توجد نتائج مطابقة", "No matching results")
              : trainingOnly
              ? t("لا يوجد موظفون تحت التدريب", "No workers in training")
              : t("لا توجد سجلات حتى الآن", "No records yet")
          }
          text={
            search
              ? t(
                  "جرّب كلمات أخرى أو غيّر المرشحات.",
                  "Try another search or update your filters."
                )
              : trainingOnly
              ? t(
                  "افتح دليل الموظفين، عدّل الموظف الجديد، واختر حالة العامل «تحت التدريب».",
                  "Open the employee directory, edit the new worker and set the status to “In training”."
                )
              : t(
                  "أضف أول سجل لتبدأ متابعة التفاصيل هنا.",
                  "Add your first record to start tracking the details here."
                )
          }
          action={
            isAdmin && !search && !trainingOnly
              ? () => openForm(collection)
              : undefined
          }
          actionText={t("إضافة سجل", "Add a record")}
        />
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {!compact && (
                    <th className="checkbox-cell">
                      <input
                        type="checkbox"
                        aria-label={t("تحديد الكل", "Select all")}
                        checked={
                          selected.length === rows.length && rows.length > 0
                        }
                        onChange={(e) =>
                          setSelected(
                            e.target.checked ? rows.map((r: Row) => r.id) : []
                          )
                        }
                      />
                    </th>
                  )}
                  {shownCols.map(([key, title]: string[]) => (
                    <th key={key}>{title}</th>
                  ))}
                  <th>{t("الإجراءات", "Actions")}</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .slice((tablePage - 1) * 10, tablePage * 10)
                  .map((r: Row) => (
                    <tr key={r.id}>
                      {!compact && (
                        <td className="checkbox-cell">
                          <input
                            type="checkbox"
                            aria-label={t("تحديد السجل", "Select record")}
                            checked={selected.includes(r.id)}
                            onChange={(e) =>
                              setSelected(
                                e.target.checked
                                  ? [...selected, r.id]
                                  : selected.filter((id:any) => id !== r.id)
                              )
                            }
                          />
                        </td>
                      )}
                      {shownCols.map(([key]: string[]) => (
                        <td key={key}>{cell(r, key)}</td>
                      ))}
                      <td>{rowActions(r)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              {t(
                `عرض ${countText((tablePage - 1) * 10 + 1)}–${countText(
                  Math.min(tablePage * 10, rows.length)
                )} من ${countText(rows.length)} سجل`,
                `Showing ${(tablePage - 1) * 10 + 1}–${Math.min(
                  tablePage * 10,
                  rows.length
                )} of ${rows.length} records`
              )}
            </span>
            <div className="pagination">
              <button
                aria-label={t("الصفحة السابقة", "Previous page")}
                disabled={tablePage === 1}
                onClick={() => setTablePage(tablePage - 1)}
              >
                <ChevronRight size={16} />
              </button>
              <span>{countText(tablePage)}</span>
              <button
                aria-label={t("الصفحة التالية", "Next page")}
                disabled={tablePage * 10 >= rows.length}
                onClick={() => setTablePage(tablePage + 1)}
              >
                <ChevronLeft size={16} />
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
