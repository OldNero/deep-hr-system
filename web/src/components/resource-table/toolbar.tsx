import {type Translator} from '../../i18n';
import { Download, FileSpreadsheet, FileText, Printer, Search, SlidersHorizontal } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select as UiSelect, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SavedViewsControl } from "./saved-views";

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
  views: { id: string; name: string; data: Record<string, unknown> }[];
  activeView: string;
  onSaveView: () => void;
  onApplyView: (view: { id: string; name: string; data: Record<string, unknown> }) => void;
  onDeleteView: () => void;
  t: Translator;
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
  views,
  activeView,
  onSaveView,
  onApplyView,
  onDeleteView,
  t,
}: ResourceToolbarProps) {
  return (

    <div className="flex flex-wrap items-center gap-2 border-b border-border px-3 py-3">
      <div className="relative min-w-48 flex-1 sm:max-w-sm">
        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t('search-records-2')}
          className="ps-9"
          placeholder={
            collection === "employees"
              ? t('search-name-id-iqama-number-or-details')
              : t('search-records')
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <UiSelect value={sort || "recent"} onValueChange={(value) => setSort(value)}>
          <SelectTrigger size="sm" aria-label={t('sort-records')} className="w-36">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="name">{t('sort-by-name')}</SelectItem>
            <SelectItem value="recent">{t('most-recent')}</SelectItem>
          </SelectContent>
        </UiSelect>
        <SavedViewsControl
          views={views}
          collection={collection}
          activeView={activeView}
          onSave={onSaveView}
          onApply={onApplyView}
          onDelete={onDeleteView}
          t={t}
        />
        {collection === "employees" && (
          <Button type="button" variant="outline" size="sm" onClick={onColumns}>
            <SlidersHorizontal size={15} />
            {t('columns')}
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
            {t('print')}
          </a>
          </Button>
        )}
        {can("reports") && can("exports") && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <Download size={15} />
                {t('export')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <a
                  href={`/api/reports/${collection}.xlsx?branch=${branch}&lang=${lang}&search=${encodeURIComponent(
                    search
                  )}&customField=${encodeURIComponent(
                    customFilter
                  )}&customValue=${encodeURIComponent(
                    customFilterValue
                  )}&sponsorship=${collection === "employees" ? sponsorship : ""}${
                    collection === "attendance" ? attendanceReportQuery : ""
                  }`}
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <FileSpreadsheet size={15} />
                  {t('export-excel')}
                </a>
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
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
                  className="flex items-center gap-2 cursor-pointer"
                >
                  <FileText size={15} />
                  {t('export-csv')}
                </a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
}
