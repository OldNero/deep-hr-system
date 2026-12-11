import { RotateCcw, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type Translator } from "../../i18n";

type SavedView = { id: string; name: string; collection?: string; data: Record<string, unknown> };

type SavedViewsControlProps = {
  views: SavedView[];
  collection: string;
  activeView: string;
  onSave: () => void;
  onApply: (view: SavedView) => void;
  onDelete: () => void;
  t: Translator;
};

// Toolbar control shared by every list page: pick a saved view, or save the
// current search, sort, branch and filters as a new one.
export function SavedViewsControl({
  views,
  collection,
  activeView,
  onSave,
  onApply,
  onDelete,
  t,
}: SavedViewsControlProps) {
  const scoped = (views || []).filter((view) => !view.collection || view.collection === collection);
  const selected = scoped.find((view) => view.id === activeView);
  return (
    <>
      <Select
        value={activeView || ""}
        onValueChange={(value) => {
          if (value === "__save__") onSave();
          else {
            const view = scoped.find((item) => item.id === value);
            if (view) onApply(view);
          }
        }}
      >
        <SelectTrigger size="sm" className="w-40" aria-label={t('saved-views')}>
          <SelectValue placeholder={t('saved-views')} />
        </SelectTrigger>
        <SelectContent>
          {scoped.map((view) => (
            <SelectItem key={view.id} value={view.id}>
              {view.name}
            </SelectItem>
          ))}
          <SelectItem value="__save__">{t('save-current-view')}</SelectItem>
        </SelectContent>
      </Select>
      {selected && (
        <>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t('apply-view')}
            onClick={() => onApply(selected)}
          >
            <RotateCcw size={15} />
          </Button>
          <Button type="button" variant="outline" size="sm" aria-label={t('delete-saved-view')} onClick={onDelete}>
            <Trash2 size={15} />
          </Button>
        </>
      )}
    </>
  );
}
