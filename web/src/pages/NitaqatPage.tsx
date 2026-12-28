import {type Translator} from '../i18n';
import React, {useMemo, useState} from 'react';
import {Info} from 'lucide-react';
import {PageHeader} from '@/components/page-header';
import {Badge} from '@/components/ui/badge';
import {Card, CardContent, CardDescription, CardHeader, CardTitle} from '@/components/ui/card';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table';
import {nationalityBreakdown, projectSaudization, saudizationStats, type NitaqatBand, type SaudizationStats} from '../nitaqat';
import {nationalityValue} from '../nationalities';

type Row = Record<string, any>;
type Props = {
  data: any;
  lang: 'ar' | 'en';
  t: Translator;
  nationalityLabel: (value: any, lang: 'ar' | 'en') => string;
};

const safeRows = (value: any): Row[] => (Array.isArray(value) ? value : []);
const bandVariant = (band: string) => (band === 'red' ? 'destructive' : band === 'low_green' ? 'outline' : 'secondary');
const bandColor: Record<NitaqatBand, string> = {
  platinum: '#7c3aed',
  high_green: '#16a34a',
  medium_green: '#65a30d',
  low_green: '#ca8a04',
  red: '#dc2626',
};

function BandDonut({percentage, band, t}: {percentage: number; band: NitaqatBand; t: Translator}) {
  const color = bandColor[band];
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const filled = (circumference * Math.min(100, Math.max(0, percentage))) / 100;
  return (
    <div className="relative mx-auto size-28">
      <svg viewBox="0 0 120 120" className="size-28 -rotate-90" role="img" aria-label={`${t('saudization-percentage')}: ${percentage}%`}>
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="12" className="stroke-muted" />
        <circle cx="60" cy="60" r={radius} fill="none" stroke={color} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${filled} ${circumference - filled}`} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold tabular-nums">{percentage}%</span>
        <span className="text-[10px]" style={{color}}>{t(`band-${band}`)}</span>
      </div>
    </div>
  );
}

function StatCard({label, value, suffix}: {label: string; value: React.ReactNode; suffix?: string}) {
  return (
    <Card className="gap-1 py-4">
      <CardHeader className="px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {value}
          {suffix && <span className="ms-1 text-sm font-normal text-muted-foreground">{suffix}</span>}
        </CardTitle>
      </CardHeader>
    </Card>
  );
}

function BandBadge({band, t}: {band: string; t: Translator}) {
  return <Badge variant={bandVariant(band)}>{t(`band-${band}`)}</Badge>;
}

function StatsCards({stats, t}: {stats: SaudizationStats; t: Translator}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
      <StatCard label={t('total-active-employees')} value={stats.total} />
      <StatCard label={t('saudi-nationals')} value={stats.saudi} />
      <StatCard label={t('expatriates')} value={stats.expatriates} />
      <StatCard label={t('saudization-percentage')} value={stats.percentage} suffix="%" />
      <Card className="gap-1 py-4">
        <CardHeader className="px-4">
          <CardDescription>{t('estimated-band')}</CardDescription>
          <BandDonut percentage={stats.percentage} band={stats.band} t={t} />
        </CardHeader>
      </Card>
    </div>
  );
}

export function NitaqatPage({data, lang, t, nationalityLabel}: Props) {
  // Nitaqat applies to the whole establishment, so this dashboard is company-wide.
  const employees = useMemo(() => safeRows(data.employees), [data.employees]);
  const stats = useMemo(() => saudizationStats(employees), [employees]);
  const nationalities = useMemo(() => nationalityBreakdown(employees, nationalityValue), [employees]);
  const [saudiHires, setSaudiHires] = useState(0);
  const [expatriateHires, setExpatriateHires] = useState(0);
  const [saudiExits, setSaudiExits] = useState(0);
  const [expatriateExits, setExpatriateExits] = useState(0);
  const projected = useMemo(
    () => projectSaudization(stats, {saudiHires, expatriateHires, saudiExits, expatriateExits}),
    [stats, saudiHires, expatriateHires, saudiExits, expatriateExits],
  );
  const delta = Math.round((projected.percentage - stats.percentage) * 10) / 10;
  const num = (setter: (v: number) => void) => (e: React.ChangeEvent<HTMLInputElement>) => setter(Math.max(0, Number(e.target.value) || 0));

  return (
    <div className="space-y-4">
      <PageHeader title={t('nitaqat')} description={t('nitaqat-description')} />
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        <span>{t('nitaqat-estimate-note')}</span>
      </div>

      <StatsCards stats={stats} t={t} />

      <Card>
        <CardHeader>
          <CardTitle>{t('nationality-breakdown')}</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('nationality')}</TableHead>
                <TableHead>{t('total-active-employees')}</TableHead>
                <TableHead>{t('saudi-nationals')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {nationalities.slice(0, 10).map((n) => (
                <TableRow key={n.nationality}>
                  <TableCell>{n.nationality === '—' ? '—' : nationalityLabel(n.nationality, lang)}</TableCell>
                  <TableCell className="tabular-nums">{n.count}</TableCell>
                  <TableCell className="tabular-nums">{n.saudi}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('what-if-simulator')}</CardTitle>
          <CardDescription>{t('what-if-simulator-description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="grid gap-1.5">
              <Label htmlFor="saudi-hires">{t('saudi-hires')}</Label>
              <Input id="saudi-hires" type="number" min={0} value={saudiHires} onChange={num(setSaudiHires)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="expatriate-hires">{t('expatriate-hires')}</Label>
              <Input id="expatriate-hires" type="number" min={0} value={expatriateHires} onChange={num(setExpatriateHires)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="saudi-exits">{t('saudi-exits')}</Label>
              <Input id="saudi-exits" type="number" min={0} value={saudiExits} onChange={num(setSaudiExits)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="expatriate-exits">{t('expatriate-exits')}</Label>
              <Input id="expatriate-exits" type="number" min={0} value={expatriateExits} onChange={num(setExpatriateExits)} />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard label={t('projected-saudi-nationals')} value={projected.saudi} />
            <StatCard label={t('projected-percentage')} value={projected.percentage} suffix="%" />
            <Card className="gap-1 py-4">
              <CardHeader className="px-4">
                <CardDescription>{t('projected-band')}</CardDescription>
                <CardTitle className="flex items-center gap-2 pt-1">
                  <BandBadge band={projected.band} t={t} />
                  <span className={`text-sm tabular-nums ${delta >= 0 ? 'text-emerald-600' : 'text-destructive'}`}>
                    {delta >= 0 ? '+' : ''}{delta}%
                  </span>
                </CardTitle>
              </CardHeader>
            </Card>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
