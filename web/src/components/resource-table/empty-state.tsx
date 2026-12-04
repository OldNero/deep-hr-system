import { Clock3, Files, Users } from "lucide-react";

type ResourceEmptyStateProps = {
  Empty: any;
  collection: string;
  search: string;
  trainingOnly: boolean;
  isAdmin: boolean;
  openForm: (collection: string) => void;
  t: (ar: string, en: string) => string;
};

export function ResourceEmptyState({
  Empty,
  collection,
  search,
  trainingOnly,
  isAdmin,
  openForm,
  t,
}: ResourceEmptyStateProps) {
  return (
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
  );
}
