import type { ReactNode } from "react";
import { Info } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge as UiBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type Row = any;
type Field = any;

export type CellContext = Record<string, any>;

export function renderCell(ctx: CellContext, r: Row, key: string): ReactNode {
  const {
    branchName,
    collection,
    configs,
    data,
    findEmployee,
    fmtDate,
    hasNewBadge,
    hasSupervisorBadge,
    initials,
    labelStatus,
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
  // A match score is a stored decision aid: shown as a colour band, with the
  // per-criterion breakdown one click away.
  if (collection === "applications" && key === "score") {
    if (r.score == null) {
      return (
        <span className="text-xs text-muted-foreground">
          {t('no-text')}
        </span>
      );
    }
    const value = Number(r.score);
    return (
      <span className="inline-flex items-center gap-1.5">
        <UiBadge
          variant={value >= 75 ? "default" : value >= 50 ? "secondary" : "outline"}
          className="tabular-nums"
        >
          {value}
        </UiBadge>
        {Array.isArray(r.scoreBreakdown) && r.scoreBreakdown.length > 0 && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-6"
            aria-label={t('score-breakdown')}
            title={t('score-breakdown')}
            onClick={() =>
              ctx.setDialog?.({
                kind: "score-breakdown",
                record: r,
                title: t('match-score-breakdown'),
              })
            }
          >
            <Info size={14} />
          </Button>
        )}
      </span>
    );
  }
  if (fieldDef && key !== "employee") {
    if (fieldDef.type === "money")
      return (
        <span className="tabular-nums">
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
      <span className="tabular-nums">
        <bdi dir="ltr">{r.period || "—"}</bdi>
        {payrollStartDay > 1 && (
          <>
            <br />
            <small className="text-muted-foreground" dir="ltr">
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
      <Button
        type="button"
        variant="ghost"
        className="h-auto w-full justify-start gap-2 px-1 py-1 text-start"
        onClick={() => {
          setProfile(e);
          setProfileTab("overview");
        }}
      >
        <Avatar className="size-8">
          <AvatarFallback>{initials(name(e))}</AvatarFallback>
        </Avatar>
        <span className="flex min-w-0 flex-col items-start gap-0.5">
          <span className="flex flex-wrap items-center gap-1 font-medium">
            {name(e) || "—"}
            {collection === "employees" && hasNewBadge(e) && (
              <UiBadge variant="secondary" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400">
                {t('new')}
              </UiBadge>
            )}
            {collection === "employees" && hasSupervisorBadge(e) && (
              <UiBadge variant="outline">{t('supervisor')}</UiBadge>
            )}
          </span>
          {e.iqamaNumber && (
            <small className="text-xs text-muted-foreground" dir="ltr">
              {e.iqamaNumber}
            </small>
          )}
        </span>
      </Button>
    );
  }
  if (key === "leaveBalance")
    return r.leaveBalance?.accrualStartDate ? (
      <span className="tabular-nums">
        {Number(r.leaveBalance.availableDays || 0).toFixed(2)}{" "}
        {t('days-3')}
      </span>
    ) : (
      <span className="text-muted-foreground">{t('date-unavailable')}</span>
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
  if (key === "status") {
    const value = String(r[key] || "draft");
    const positive = [
      "active",
      "approved",
      "posted",
      "paid",
      "settled",
      "validated",
      "locked",
      "completed",
      "present",
      "reconciled",
      "disbursed",
      "repaid",
      "resolved",
      "acknowledged",
    ].includes(value);
    const negative = [
      "inactive",
      "rejected",
      "cancelled",
      "absent",
      "overdue",
      "company_loss",
      "archived",
    ].includes(value);
    const outline = ["in_review", "under_review", "training"].includes(value);
    const financeKinds: Record<string, string> = {
      partially_repaid: t('partially-repaid'),
      under_review: t('under-review'),
      in_review: t('in-review'),
      void: t('void'),
      disputed: t('disputed'),
      on_hold: t('on-hold'),
      failed: t('failed'),
      snoozed: t('snoozed'),
      unread: t('unread'),
      closed: t('closed-2'),
    };
    const attendanceKinds: Record<string, string> = {
      present: t('present-2'),
      late: t('late-2'),
      absent: t('absent-3'),
      unpaid: t('unpaid'),
      excused: t('medical-excuse'),
      missing_punch: t('missing-punch'),
    };
    return (
      <UiBadge variant={positive ? "default" : negative ? "destructive" : outline ? "outline" : "secondary"}>
        {financeKinds[value] || attendanceKinds[value] || (labelStatus ? labelStatus(value) : value)}
      </UiBadge>
    );
  }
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
      <span className="tabular-nums" dir="auto">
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
  if (key.endsWith("Date") || key === "effectiveFrom" || key === "effectiveTo") return fmtDate(r[key]);
  if (key === "nameAr" || key === "labelAr")
    return (
      <strong>
        {(lang === "ar"
          ? r[key]
          : r[key === "nameAr" ? "nameEn" : "labelEn"] || r[key]) || r.name || "—"}
      </strong>
    );
  if (key === "titleAr")
    return (
      <strong>{lang === "ar" ? r[key] : r.titleEn || r[key] || "—"}</strong>
    );
  if (key === "type")
    return (
      (
        {
          access: t('access'),
          correction: t('correction'),
          deletion: t('deletion'),
          restriction: t('restriction'),
          annual: t('annual'),
          sick: t('sick'),
          fixed: t('fixed-term'),
          indefinite: t('indefinite'),
          iqama: t('identity-iqama'),
          passport: t('passport'),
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
