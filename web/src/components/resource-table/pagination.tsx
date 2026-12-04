import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

type ResourcePaginationProps = {
  rowsCount: number;
  tablePage: number;
  setTablePage: (page: number) => void;
  countText: (value: number) => string;
  t: (ar: string, en: string) => string;
};

export function ResourcePagination({
  rowsCount,
  tablePage,
  setTablePage,
  countText,
  t,
}: ResourcePaginationProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-muted-foreground">
      <span>
        {t(
          `عرض ${countText((tablePage - 1) * 10 + 1)}–${countText(
            Math.min(tablePage * 10, rowsCount)
          )} من ${countText(rowsCount)} سجل`,
          `Showing ${(tablePage - 1) * 10 + 1}–${Math.min(
            tablePage * 10,
            rowsCount
          )} of ${rowsCount} records`
        )}
      </span>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("الصفحة السابقة", "Previous page")}
          disabled={tablePage === 1}
          onClick={() => setTablePage(tablePage - 1)}
        >
          <ChevronRight size={16} />
        </Button>
        <span className="min-w-6 text-center text-sm">{countText(tablePage)}</span>
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={t("الصفحة التالية", "Next page")}
          disabled={tablePage * 10 >= rowsCount}
          onClick={() => setTablePage(tablePage + 1)}
        >
          <ChevronLeft size={16} />
        </Button>
      </div>
    </div>
  );
}
