export const NOTIFICATION_ORDER_OPTIONS = [
  { value: 'due', ar: 'الأقرب استحقاقاً', en: 'Due date' },
  { value: 'urgency', ar: 'الأكثر إلحاحاً', en: 'Urgency' },
  { value: 'newest', ar: 'الأحدث أولاً', en: 'Newest first' },
  { value: 'oldest', ar: 'الأقدم أولاً', en: 'Oldest first' },
  { value: 'employee', ar: 'اسم الموظف', en: 'Employee name' },
] as const;

export type NotificationOrder = (typeof NOTIFICATION_ORDER_OPTIONS)[number]['value'];

export const DEFAULT_NOTIFICATION_ORDER: NotificationOrder = 'due';

const URGENCY_RANK: Record<string, number> = {
  overdue: 0,
  due_today: 1,
  critical: 2,
  warning: 3,
  info: 4,
};

function time(value: unknown) {
  const parsed = Date.parse(String(value || ''));
  return Number.isFinite(parsed) ? parsed : 0;
}

function idOf(row: Record<string, any>) {
  return String(row.id || '');
}

function dueOf(row: Record<string, any>) {
  return String(row.dueDate || '9999-12-31');
}

function nameOf(row: Record<string, any>) {
  return String(row.employeeNameAr || row.employeeNameEn || row.nameAr || row.nameEn || '');
}

/**
 * Returns a sorted copy of the notification list. The order is a company
 * setting so every administrator sees the same arrangement.
 */
export function sortNotifications(rows: Record<string, any>[], order?: string) {
  const list = [...(Array.isArray(rows) ? rows : [])];
  const requested = String(order || DEFAULT_NOTIFICATION_ORDER) as NotificationOrder;
  const selected = NOTIFICATION_ORDER_OPTIONS.some(item => item.value === requested) ? requested : DEFAULT_NOTIFICATION_ORDER;
  if (selected === 'oldest') {
    return list.sort((a, b) => time(a.createdAt) - time(b.createdAt) || idOf(a).localeCompare(idOf(b)));
  }
  if (selected === 'urgency') {
    return list.sort((a, b) => (URGENCY_RANK[String(a.urgency)] ?? 9) - (URGENCY_RANK[String(b.urgency)] ?? 9)
      || dueOf(a).localeCompare(dueOf(b)) || idOf(a).localeCompare(idOf(b)));
  }
  if (selected === 'employee') {
    return list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ar') || dueOf(a).localeCompare(dueOf(b)) || idOf(a).localeCompare(idOf(b)));
  }
  if (selected === 'newest') {
    return list.sort((a, b) => time(b.createdAt) - time(a.createdAt) || idOf(a).localeCompare(idOf(b)));
  }
  return list.sort((a, b) => dueOf(a).localeCompare(dueOf(b))
    || time(a.createdAt) - time(b.createdAt) || idOf(a).localeCompare(idOf(b)));
}
