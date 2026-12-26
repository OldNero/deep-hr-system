import {type Translator} from '../i18n';
import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, History, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { TableSkeleton } from '@/components/page-skeleton';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

type Row = Record<string, any>;
type Filters = { q: string; actorId: string; action: string; entity: string; from: string; to: string };

const emptyFilters: Filters = { q: '', actorId: '', action: '', entity: '', from: '', to: '' };

function summarize(row: Row) {
  const changes = row.changes || {};
  const details = changes.details;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    const parts = Object.entries(details)
      .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 4)
      .map(([key, value]) => `${key}: ${String(value)}`);
    if (parts.length) return parts.join(' · ');
  }
  if (details && typeof details === 'string') return details;
  const after = changes.after;
  if (after && typeof after === 'object') {
    const parts = Object.entries(after)
      .filter(([, value]) => value !== null && value !== undefined && typeof value !== 'object')
      .slice(0, 4)
      .map(([key, value]) => `${key}: ${String(value)}`);
    if (parts.length) return parts.join(' · ');
  }
  return '—';
}

type Props = {
  t: Translator;
  fmtDate: (value: any) => string;
  audit: Row[];
  setAudit: (value: Row[]) => void;
  run: <T>(action: () => Promise<T>, message?: string) => Promise<T | undefined>;
  api: (path: string, options?: any) => Promise<any>;
  PageHeading: React.ComponentType<any>;
  Empty: React.ComponentType<any>;
};

export function AuditPage(props: Props) {
  const { t, fmtDate, audit, setAudit, run, api, PageHeading, Empty } = props;
  const [filters, setFilters] = useState<Filters>(emptyFilters);
  const [meta, setMeta] = useState({ total: audit.length, actors: [] as Row[], actions: [] as string[], entities: [] as string[] });
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  const load = async (next: Filters) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(next)) {
        if (value) params.set(key, String(value));
      }
      params.set('limit', '500');
      const result = await api(`/api/audit?${params.toString()}`);
      const events = Array.isArray(result) ? result : (result?.events || result?.data || []);
      setAudit(Array.isArray(events) ? events : []);
      if (result && !Array.isArray(result)) {
        setMeta({
          total: Number(result.total) || events.length,
          actors: Array.isArray(result.actors) ? result.actors : [],
          actions: Array.isArray(result.actions) ? result.actions : [],
          entities: Array.isArray(result.entities) ? result.entities : [],
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const refresh = (next: Filters = filters) => run(() => load(next));
  const clear = () => {
    setFilters(emptyFilters);
    setExpanded({});
    void refresh(emptyFilters);
  };
  const update = (key: keyof Filters, value: string) => setFilters((current) => ({ ...current, [key]: value }));

  useEffect(() => {
    void run(() => load(emptyFilters));
  }, []);

  return (
    <>
      <PageHeading
        description={t('a-record-of-who-changed-what-when-and-why')}
        extra={(
          <Button variant="outline" onClick={() => void refresh()}>
            <RefreshCw /> {t('refresh')}
          </Button>
        )}
      />

      <Card className="mb-4">
        <CardContent className="p-4">
          <form
            className="grid gap-3 md:grid-cols-3 lg:grid-cols-6"
            onSubmit={(event) => { event.preventDefault(); setExpanded({}); void refresh(); }}
          >
            <label className="flex flex-col gap-1 text-xs text-muted-foreground lg:col-span-2">
              <span>{t('search')}</span>
              <input
                value={filters.q}
                onChange={(event) => update('q', event.target.value)}
                placeholder={t('search-activity')}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t('user')}</span>
              <select
                value={filters.actorId}
                onChange={(event) => update('actorId', event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">{t('all')}</option>
                {meta.actors.map((actor) => (
                  <option key={actor.id} value={actor.id}>{actor.email ? `${actor.name} (${actor.email})` : actor.name}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t('action-2')}</span>
              <select
                value={filters.action}
                onChange={(event) => update('action', event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">{t('all')}</option>
                {meta.actions.map((action) => <option key={action} value={action}>{action}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t('record')}</span>
              <select
                value={filters.entity}
                onChange={(event) => update('entity', event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              >
                <option value="">{t('all')}</option>
                {meta.entities.map((entity) => <option key={entity} value={entity}>{entity}</option>)}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t('from')}</span>
              <input
                type="date"
                value={filters.from}
                onChange={(event) => update('from', event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t('to')}</span>
              <input
                type="date"
                value={filters.to}
                onChange={(event) => update('to', event.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground"
              />
            </label>
            <div className="flex items-end gap-2 lg:col-span-6">
              <Button type="submit"><Search /> {t('apply-filters')}</Button>
              <Button type="button" variant="outline" onClick={clear}>{t('clear-filter')}</Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          <div className="flex items-center justify-between border-b border-border px-4 py-2 text-xs text-muted-foreground">
            <span>{t('activity-total', [String(meta.total)])}</span>
          </div>
          {loading ? (
            <TableSkeleton rows={8} columns={8} />
          ) : audit.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('time')}</TableHead>
                    <TableHead>{t('actor')}</TableHead>
                    <TableHead>{t('action-2')}</TableHead>
                    <TableHead>{t('record')}</TableHead>
                    <TableHead>{t('details')}</TableHead>
                    <TableHead>{t('reason')}</TableHead>
                    <TableHead>{t('source')}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {audit.map((row, index) => {
                    const key = String(row.id || index);
                    const request = row.changes?.request || {};
                    const open = !!expanded[key];
                    return (
                      <React.Fragment key={key}>
                        <TableRow>
                          <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                            {fmtDate(row.createdAt || row.timestamp || row.at)}
                          </TableCell>
                          <TableCell className="text-sm">
                            <span className="block">{row.actorName || row.actorId || row.actor || '—'}</span>
                            {row.actorEmail && <span className="block text-[11px] text-muted-foreground" dir="ltr">{row.actorEmail}</span>}
                          </TableCell>
                          <TableCell>
                            <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]" dir="ltr">{row.action}</code>
                          </TableCell>
                          <TableCell className="text-sm">
                            <span className="block">{row.entity || row.collection || ''}</span>
                            <span className="block text-[11px] text-muted-foreground" dir="ltr">{row.recordId || row.entityId || ''}</span>
                          </TableCell>
                          <TableCell className="max-w-72 truncate text-sm text-muted-foreground" title={summarize(row)}>
                            {summarize(row)}
                          </TableCell>
                          <TableCell className="max-w-56 truncate text-sm text-muted-foreground" title={row.reason || ''}>
                            {row.reason || '—'}
                          </TableCell>
                          <TableCell className="max-w-52 text-xs text-muted-foreground" dir="ltr">
                            <span className="block">{request.ip || '—'}</span>
                            {(request.method || request.path) && (
                              <span className="block truncate" title={`${request.method || ''} ${request.path || ''}`}>
                                {request.method} {request.path}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-end">
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => setExpanded((current) => ({ ...current, [key]: !open }))}
                            >
                              {open ? <ChevronUp /> : <ChevronDown />} {t('details')}
                            </Button>
                          </TableCell>
                        </TableRow>
                        {open && (
                          <TableRow>
                            <TableCell colSpan={8} className="bg-muted/30">
                              <pre dir="ltr" className="max-h-96 overflow-auto whitespace-pre-wrap break-words text-[11px]">
                                {JSON.stringify(row.changes || {}, null, 2)}
                              </pre>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="py-2">
              {React.createElement(Empty as any, {
                icon: History,
                title: t('no-activity-matches-filters'),
                text: t('sensitive-actions-and-record-changes-will-appear-here'),
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
