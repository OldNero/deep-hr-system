import React from 'react';
import { History, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';

type Row = Record<string, any>;

type Props = {
  t: (ar: string, en: string) => string;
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

  const refresh = () => run(async () => {
    const result = await api('/api/audit');
    setAudit(result.events || result.data || result || []);
  });

  return (
    <>
      <PageHeading
        description={t('سجل يحفظ من قام بالتغيير، ومتى، ولماذا.', 'A record of who changed what, when and why.')}
        extra={(
          <Button variant="outline" onClick={refresh}>
            <RefreshCw /> {t('تحديث', 'Refresh')}
          </Button>
        )}
      />

      <Card>
        <CardContent className="p-0">
          {audit.length ? (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('الوقت', 'Time')}</TableHead>
                    <TableHead>{t('المستخدم', 'Actor')}</TableHead>
                    <TableHead>{t('الإجراء', 'Action')}</TableHead>
                    <TableHead>{t('السجل', 'Record')}</TableHead>
                    <TableHead>{t('السبب', 'Reason')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {audit.map((row, index) => (
                    <TableRow key={row.id || index}>
                      <TableCell className="whitespace-nowrap text-xs text-muted-foreground">
                        {fmtDate(row.createdAt || row.timestamp || row.at)}
                      </TableCell>
                      <TableCell className="text-sm">{row.actorName || row.actorId || row.actor || '—'}</TableCell>
                      <TableCell>
                        <code className="rounded bg-muted px-1.5 py-0.5 text-[11px]" dir="ltr">{row.action}</code>
                      </TableCell>
                      <TableCell className="text-sm">
                        <span className="block">{row.entity || row.collection || ''}</span>
                        <span className="block text-[11px] text-muted-foreground" dir="ltr">{row.recordId || row.entityId || ''}</span>
                      </TableCell>
                      <TableCell className="max-w-72 truncate text-sm text-muted-foreground" title={row.reason || ''}>
                        {row.reason || '—'}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <div className="py-2">
              {React.createElement(Empty as any, {
                icon: History,
                title: t('لا توجد أنشطة لعرضها', 'No activity to display'),
                text: t('ستظهر الإجراءات الحساسة وتعديلات السجلات هنا.', 'Sensitive actions and record changes will appear here.'),
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
