import { Download, Printer, Search, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select as UiSelect, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
    <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-3">
      <div className="relative min-w-48 flex-1 sm:max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t("بحث في السجلات", "Search records")}
          className="ps-9"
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
        <UiSelect value={sort || "recent"} onValueChange={(value) => setSort(value)}>
          <SelectTrigger size="sm" aria-label={t("ترتيب السجلات", "Sort records")} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">{t("ترتيب بالاسم", "Sort by name")}</SelectItem>
            <SelectItem value="recent">{t("الأحدث أولاً", "Most recent")}</SelectItem>
          </SelectContent>
        </UiSelect>
        {collection === "employees" && (
          <Button type="button" variant="outline" size="sm" onClick={onColumns}>
            <SlidersHorizontal size={15} />
            {t("الأعمدة", "Columns")}
          </Button>
        )}
        {can("reports") && can("print") && (
          <Button asChild variant="outline" size="sm">
          <a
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
          </Button>
        )}
        {can("reports") && can("exports") && (
          <Button asChild variant="outline" size="sm">
          <a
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
          </Button>
        )}
      </div>
    </div>
  );
}
