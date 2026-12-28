import { isSaudiCitizenEmployee, isUnderSponsorship } from './validation.ts';

export type NitaqatBand = 'platinum' | 'high_green' | 'medium_green' | 'low_green' | 'red';

export interface SaudizationStats {
  total: number;
  saudi: number;
  expatriates: number;
  percentage: number;
  band: NitaqatBand;
}

/** Simplified estimate only — the official Nitaqat band also depends on establishment size and sector. */
export function bandForPercentage(percentage: number): NitaqatBand {
  if (percentage >= 75) return 'platinum';
  if (percentage >= 50) return 'high_green';
  if (percentage >= 30) return 'medium_green';
  if (percentage >= 15) return 'low_green';
  return 'red';
}

export function isActiveEmployee(e: any): boolean {
  return e.status !== 'archived' && e.status !== 'ended' && e.workerStatus !== 'ended';
}

export function saudizationStats(employees: any[]): SaudizationStats {
  const active = employees.filter(isActiveEmployee);
  // Only workers on kafala count toward the workforce. Saudi nationals are
  // never on kafala, but they remain the numerator of Saudization.
  const counted = active.filter((e) => isSaudiCitizenEmployee(e) || isUnderSponsorship(e));
  const saudi = counted.filter((e) => isSaudiCitizenEmployee(e)).length;
  const total = counted.length;
  const percentage = total ? Math.round((saudi / total) * 1000) / 10 : 0;
  return { total, saudi, expatriates: total - saudi, percentage, band: bandForPercentage(percentage) };
}

export function projectSaudization(stats: SaudizationStats, change: { saudiHires?: number; expatriateHires?: number; saudiExits?: number; expatriateExits?: number }): SaudizationStats {
  const saudi = Math.max(0, stats.saudi + (change.saudiHires || 0) - (change.saudiExits || 0));
  const expatriates = Math.max(0, stats.expatriates + (change.expatriateHires || 0) - (change.expatriateExits || 0));
  const total = saudi + expatriates;
  const percentage = total ? Math.round((saudi / total) * 1000) / 10 : 0;
  return { total, saudi, expatriates, percentage, band: bandForPercentage(percentage) };
}

export function nationalityBreakdown(employees: any[], resolve: (value: any) => string = (value) => String(value ?? '').trim()): { nationality: string; count: number; saudi: number }[] {
  const map = new Map<string, { count: number; saudi: number }>();
  for (const e of employees.filter(isActiveEmployee)) {
    const key = resolve(e.nationality) || '—';
    const entry = map.get(key) || { count: 0, saudi: 0 };
    entry.count += 1;
    if (isSaudiCitizenEmployee(e)) entry.saudi += 1;
    map.set(key, entry);
  }
  return [...map.entries()].map(([nationality, v]) => ({ nationality, ...v })).sort((a, b) => b.count - a.count);
}
