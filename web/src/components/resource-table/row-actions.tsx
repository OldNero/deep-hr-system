import type { ReactNode } from "react";

import { Download, Eye, MoreHorizontal, Pencil, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Row = any;

export type RowActionsContext = Record<string, any>;

const STATUS_ACTION_LABELS: Row = {
  approve: ["اعتماد", "Approve"],
  reject: ["رفض", "Reject"],
  cancel: ["إلغاء", "Cancel"],
  disburse: ["صرف", "Disburse"],
  repay: ["سداد", "Repay"],
  pay: ["صرف", "Pay out"],
  reverse: ["عكس", "Reverse"],
  post: ["ترحيل", "Post"],
  transition: ["متابعة", "Progress"],
  calculate: ["حساب", "Calculate"],
  validate: ["تحقق", "Validate"],
  lock: ["إقفال", "Lock"],
  settle: ["تسوية", "Settle"],
  unsettle: ["إلغاء التسوية", "Undo settlement"],
  reopen: ["فك الإقفال", "Undo lock"],
  discard: ["حذف المسير", "Remove payroll"],
};

export function renderRowActions(ctx: RowActionsContext, r: Row): ReactNode {
  const {
    can,
    collection,
    isAdmin,
    openAction,
    openForm,
    openPayrollReview,
    setAttEditor,
    setBankFile,
    setDialog,
    setForm,
    t,
  } = ctx;

  const openDetails = () =>
    setDialog({ kind: "details", collection, record: r });

  if (!isAdmin)
    return (
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('details')}
        title={t('details')}
        onClick={openDetails}
      >
        <Eye size={15} />
      </Button>
    );

  const acts: Row = {
    leave: {
      draft: ["approve", "cancel"],
      pending: ["approve", "cancel"],
      approved: ["cancel"],
    },
    overtimeRequests: {
      pending: ["approve", "reject", "cancel"],
      approved: ["cancel"],
    },
    leaveSettlements: {
      pending_review: ["approve", "reject"],
      approved: ["pay"],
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
      settled: ["unsettle"],
      locked: ["reopen", "settle", "discard"],
    },
  };
  const actions = acts[collection]?.[r.status || "draft"] || [];
  const canEdit = !["posted", "locked", "paid", "settled"].includes(r.status);

  return (
    <div className="flex items-center justify-end gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t('record-details')}
        title={t('record-details')}
        onClick={openDetails}
      >
        <Eye size={15} />
      </Button>
      {canEdit && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={t('edit')}
          title={t('edit')}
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
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={t('more-actions')}
            title={t('more-actions')}
          >
            <MoreHorizontal size={15} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {collection === "applications" && (
            <DropdownMenuItem onSelect={() => ctx.scoreApplication(r)}>
              {t('calculate-match-score')}
            </DropdownMenuItem>
          )}
          {collection === "applications" && r.scoreBreakdown?.length > 0 && (
            <DropdownMenuItem
              onSelect={() =>
                setDialog({
                  kind: "score-breakdown",
                  record: r,
                  title: t('match-score-breakdown'),
                })
              }
            >
              {t('score-breakdown')}
            </DropdownMenuItem>
          )}
          {collection === "vacancies" && (
            <DropdownMenuItem onSelect={() => ctx.scoreVacancy(r)}>
              {t('score-all-applicants')}
            </DropdownMenuItem>
          )}
          {collection === "payroll" &&
            ["draft", "calculated", "validated"].includes(
              String(r.status || "draft")
            ) && (
              <DropdownMenuItem onSelect={() => openPayrollReview(r)}>
                {t('review-lines')}
              </DropdownMenuItem>
            )}
          {collection === "payroll" && r.lines?.length > 0 && (
            <DropdownMenuItem onSelect={() => setBankFile(r)}>
              {t('wps-file-al-rajhi')}
            </DropdownMenuItem>
          )}
          {actions.map((a: string) => {
            const label = STATUS_ACTION_LABELS[a];
            return (
              <DropdownMenuItem
                key={a}
                onSelect={() => openAction(collection, r, a)}
              >
                {label ? t(label[0], label[1]) : a}
              </DropdownMenuItem>
            );
          })}
          {r.fileId && can("attachments") && can("exports") && (
            <DropdownMenuItem asChild>
              <a
                href={`/api/files/${r.fileId}`}
                target="_blank"
                rel="noreferrer"
              >
                <Download size={15} />
                {t('download-attachment')}
              </a>
            </DropdownMenuItem>
          )}
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  setDialog({ kind: "trash-move", collection, record: r });
                  setForm({ reason: "" });
                }}
              >
                <Trash2 size={15} />
                {t('move-to-recycle-bin')}
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
