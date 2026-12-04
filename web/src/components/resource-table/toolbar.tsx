import { Download, Printer, Search, SlidersHorizontal } from "lucide-react";

import { Select } from "@/select-control";

type ResourceToolbarProps = {
  collection: string;
  search: string;
  setSearch: (value: string) => void;
  sort: string;
  setSort: (value: string) => void;
  can: (permission: string) => boolean;
  branch: string;
  lang: string;
  customFilter: string;
  customFilterValue: string;
  sponsorship: string;
  attendanceReportQuery: string;
  onColumns: () => void;
  t: (ar: string, en: string) => string;
};

export function ResourceToolbar({
  collection,
  search,
  setSearch,
  sort,
  setSort,
  can,
  branch,
  lang,
  customFilter,
  customFilterValue,
  sponsorship,
  attendanceReportQuery,
  onColumns,
  t,
}: ResourceToolbarProps) {
  return (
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
          onChange={(e: any) => setSort(e.target.value)}
        >
          <option value="name">{t("ترتيب بالاسم", "Sort by name")}</option>
          <option value="recent">{t("الأحدث أولاً", "Most recent")}</option>
        </Select>
        {collection === "employees" && (
          <button className="button secondary small" onClick={onColumns}>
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
            )}&sponsorship=${collection === "employees" ? sponsorship : ""}${
              collection === "attendance" ? attendanceReportQuery : ""
            }`}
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
            )}&sponsorship=${collection === "employees" ? sponsorship : ""}${
              collection === "attendance" ? attendanceReportQuery : ""
            }`}
          >
            <Download size={15} />
            {t("تصدير", "Export")}
          </a>
        )}
      </div>
    </div>
  );
}
