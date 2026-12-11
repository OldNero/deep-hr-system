import {type Translator} from '../i18n';
import React from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Props = {
  data: any;
  t: Translator;
  fmtDate: (value: any) => string;
  api: (path: string, options?: any) => Promise<any>;
  post: (path: string, body?: any) => Promise<any>;
  run: (task: () => Promise<void>) => Promise<void>;
  setData: React.Dispatch<React.SetStateAction<any>>;
  refresh: () => Promise<void>;
  setError: (message: string) => void;
  setToast: (message: string) => void;
  selected: string[];
  setSelected: React.Dispatch<React.SetStateAction<string[]>>;
  name: (employee: any) => string;
  findEmployee: (id: string) => any;
  setDialog: (dialog: any) => void;
  setForm: (form: any) => void;
  heading: any;
  isAdmin: boolean;
};

const safeRows = (value: any): any[] => (Array.isArray(value) ? value : []);

export function TrashPage({
  data, t, fmtDate, api, post, run, setData, refresh, setError, setToast,
  selected, setSelected, name, findEmployee, setDialog, setForm, heading, isAdmin,
}: Props) {
  const items = safeRows(data.trash);
  const files = safeRows(data.files);

  const labels: Record<string, string> = {
    branches: t('branches'),
    departments: t('departments'),
    jobs: t('job-titles'),
    employees: t('employees'),
    customFields: t('custom-fields'),
    contracts: t('contracts'),
    documents: t('documents'),
    shifts: t('shifts'),
    shiftAssignments: t('shift-assignments'),
    attendance: t('attendance'),
    leave: t('leave-2'),
    advances: t('advances'),
    deductions: t('deductions-2'),
    shortages: t('cash-shortages'),
    payroll: t('payroll'),
    templates: t('templates'),
    issued: t('issued-forms'),
    notifications: t('notifications'),
    policies: t('policies'),
    reminderRules: t('reminder-rules'),
    privacyRequests: t('privacy-requests'),
    processingPurposes: t('processing-purposes'),
    files: t('attachments'),
    imports: t('import-batches'),
  };

  const purge = (ids: string[]) => run(async () => {
    const result = await post('/api/trash/purge', { ids, reason: t('permanent-deletion') });
    setSelected([]);
    await refresh();
    const failed = result.failed || [];
    if (failed.length) setError(t('not-deleted') + failed.length + t('item-s') + failed.map((item: any) => item.message).slice(0, 5).join(' • '));
    else setToast(t('selected-items-deleted-permanently'));
  });

  return (
    <div>
      <PageHeading
        title={t('recycle-bin')}
        description={t('items-stay-here-temporarily-and-can-be-restored-select')}
        heading={heading}
        isAdmin={isAdmin}
        t={t}
        extra={(
          <>
            <Button
              variant="outline"
              size="sm"
              onClick={() => run(async () => {
                const result = await api('/api/trash');
                setData((current: any) => ({ ...current, trash: result.data || result || [] }));
              })}
            >
              <RefreshCw /> {t('refresh')}
            </Button>
            {selected.length > 0 && (
              <Button variant="destructive" size="sm" onClick={() => purge(selected)}>
                <Trash2 /> {t('delete-selected')} ({selected.length})
              </Button>
            )}
          </>
        )}
      />

      {items.length ? (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-10">
                      <Checkbox
                        aria-label={t('select-all')}
                        checked={items.length > 0 && selected.length === items.length}
                        onCheckedChange={(checked) => setSelected(checked ? items.map((row: any) => row.id) : [])}
                      />
                    </TableHead>
                    <TableHead>{t('item')}</TableHead>
                    <TableHead>{t('moved-to-trash')}</TableHead>
                    <TableHead>{t('reason')}</TableHead>
                    <TableHead className="text-end">{t('actions-2')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item: any) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Checkbox
                          aria-label={item.label}
                          checked={selected.includes(item.id)}
                          onCheckedChange={(checked) => setSelected((current) => checked ? [...current, item.id] : current.filter((id) => id !== item.id))}
                        />
                      </TableCell>
                      <TableCell>
                        <span className="font-medium">{labels[item.collection] || item.collection}</span>
                        <span className="text-muted-foreground"> · {item.label}</span>
                        {item.employeeName && (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {t('employee')}: {item.employeeName}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="tabular-nums">{fmtDate(item.deletedAt)}</TableCell>
                      <TableCell>{item.reason || '—'}</TableCell>
                      <TableCell>
                        <div className="flex justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => run(async () => {
                              await post(`/api/trash/${item.id}/restore`, { reason: 'Restored by administrator' });
                              await refresh();
                              setToast(t('item-restored'));
                            })}
                          >
                            {t('restore')}
                          </Button>
                          <Button variant="destructive" size="sm" onClick={() => purge([item.id])}>
                            <Trash2 /> {t('delete-permanently-2')}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-20 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Trash2 className="size-6" />
            </span>
            <div>
              <p className="font-medium">{t('recycle-bin-is-empty')}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('items-moved-to-the-bin-will-appear-here-until-restored')}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {files.length > 0 && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>{t('stored-attachments')}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t('move-an-attachment-to-the-bin-when-needed-a-file-linked')}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('file')}</TableHead>
                    <TableHead>{t('employee')}</TableHead>
                    <TableHead>{t('classification')}</TableHead>
                    <TableHead className="text-end">{t('action-2')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {files.map((file: any) => (
                    <TableRow key={file.id}>
                      <TableCell>{file.name}</TableCell>
                      <TableCell>{name(findEmployee(file.employeeId)) || '—'}</TableCell>
                      <TableCell>{file.classification}</TableCell>
                      <TableCell className="text-end">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setDialog({ kind: 'trash-move', collection: 'files', record: { id: file.id, label: file.name } });
                            setForm({ reason: '' });
                          }}
                        >
                          <Trash2 /> {t('move-to-bin-2')}
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
