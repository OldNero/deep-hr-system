import type { ReactNode } from "react";

type Row = any;
type Field = any;

export type CellContext = Record<string, any>;

export function renderCell(ctx: CellContext, r: Row, key: string): ReactNode {
  const {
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
    setProfile,
    setProfileTab,
    t,
  } = ctx;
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
                    <span className="badge badge-new">{t("جديد", "New")}</span>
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
      <span className="muted">{t("تاريخ غير متوفر", "Date unavailable")}</span>
    );
  if (key === "shiftId") {
    const sh = safeRows(data.shifts).find((s: any) => s.id === r.shiftId);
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
    const job = safeRows(data.jobs).find((j: any) => j.id === r[key]);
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
  if (key === "total") return money(r.totals?.netHalala || r.totals?.net || 0);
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
