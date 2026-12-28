import type { Lang } from '../i18n';

export type Row = Record<string, any>;

export const employeeName = (r: Row, lang: Lang) => lang === 'ar' ? (r.nameAr || r.nameEn || r.iqamaNumber || '') : (r.nameEn || r.nameAr || r.iqamaNumber || '');
export const initials = (value: string = '') => value.split(/\s+/).filter(Boolean).slice(0, 2).map(x => x[0]).join('');
export const amount = (r: any) => Number(r || 0) / 100;
export const safeRows = (r: any): Row[] => Array.isArray(r) ? r : [];
