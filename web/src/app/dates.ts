export const dateToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
export const isoDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString().slice(0, 10);
export const dayDate = (v: string) => new Date(String(v).slice(0, 10) + 'T00:00:00Z');
export const dayShift = (v: string, n: number) => { const d = dayDate(v); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); };
export const ageFrom = (birth?: string) => { if (!birth) return null; const b = dayDate(birth), now = dayDate(dateToday()); let a = now.getUTCFullYear() - b.getUTCFullYear(); const m = now.getUTCMonth() - b.getUTCMonth(); if (m < 0 || (m === 0 && now.getUTCDate() < b.getUTCDate())) a -= 1; return a >= 0 && a < 130 ? a : null; };
export const monthsSince = (from?: string) => { if (!from) return null; const b = dayDate(from), now = dayDate(dateToday()); const n = (now.getUTCFullYear() - b.getUTCFullYear()) * 12 + (now.getUTCMonth() - b.getUTCMonth()); return n < 0 ? null : n; };
