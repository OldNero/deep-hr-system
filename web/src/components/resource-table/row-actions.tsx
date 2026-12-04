import type { ReactNode } from "react";

import { Download, Eye, Pencil, Trash2 } from "lucide-react";

type Row = any;

export type RowActionsContext = Record<string, any>;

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
          <button className="mini-action" onClick={() => openPayrollReview(r)}>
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
}
