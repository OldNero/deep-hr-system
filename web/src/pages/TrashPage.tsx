import React from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { PageHeading } from '@/components/page-heading';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

type Props = {
  data: any;
  t: (ar: string, en: string) => string;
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
    branches: t('الفروع', 'Branches'),
    departments: t('الأقسام', 'Departments'),
    jobs: t('المسميات الوظيفية', 'Job titles'),
    employees: t('الموظفون', 'Employees'),
    customFields: t('الحقول المخصصة', 'Custom fields'),
    contracts: t('العقود', 'Contracts'),
    documents: t('الوثائق', 'Documents'),
    shifts: t('الورديات', 'Shifts'),
    shiftAssignments: t('تكليفات الورديات', 'Shift assignments'),
    attendance: t('الحضور', 'Attendance'),
    leave: t('الإجازات', 'Leave'),
    advances: t('السلف', 'Advances'),
    deductions: t('الحسميات', 'Deductions'),
    shortages: t('عجز الصندوق', 'Cash shortages'),
    payroll: t('مسير الرواتب', 'Payroll'),
    templates: t('النماذج', 'Templates'),
    issued: t('النماذج الصادرة', 'Issued forms'),
    notifications: t('التنبيهات', 'Notifications'),
    policies: t('السياسات', 'Policies'),
    reminderRules: t('قواعد التذكير', 'Reminder rules'),
    privacyRequests: t('طلبات الخصوصية', 'Privacy requests'),
    processingPurposes: t('أغراض المعالجة', 'Processing purposes'),
    files: t('المرفقات', 'Attachments'),
    imports: t('دفعات الاستيراد', 'Import batches'),
  };

  const purge = (ids: string[]) => run(async () => {
    const result = await post('/api/trash/purge', { ids, reason: t('حذف نهائي', 'Permanent deletion') });
    setSelected([]);
    await refresh();
    const failed = result.failed || [];
    if (failed.length) setError(t('تعذّر حذف ', 'Not deleted: ') + failed.length + t(' عنصر — ', ' item(s) — ') + failed.map((item: any) => item.message).slice(0, 5).join(' • '));
    else setToast(t('تم حذف المحدد نهائياً', 'Selected items deleted permanently'));
  });

  return (
    <div>
      <PageHeading
        title={t('سلة المحذوفات', 'Recycle bin')}
        description={t('تُحفظ العناصر هنا مؤقتاً ويمكن استعادتها. حدّد ما تريد حذفه نهائياً.', 'Items stay here temporarily and can be restored. Select what to delete permanently.')}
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
              <RefreshCw /> {t('تحديث', 'Refresh')}
            </Button>
            {selected.length > 0 && (
              <Button variant="destructive" size="sm" onClick={() => purge(selected)}>
                <Trash2 /> {t('حذف المحدد', 'Delete selected')} ({selected.length})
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
                        aria-label={t('تحديد الكل', 'Select all')}
                        checked={items.length > 0 && selected.length === items.length}
                        onCheckedChange={(checked) => setSelected(checked ? items.map((row: any) => row.id) : [])}
                      />
                    </TableHead>
                    <TableHead>{t('العنصر', 'Item')}</TableHead>
                    <TableHead>{t('تاريخ النقل للسلة', 'Moved to trash')}</TableHead>
                    <TableHead>{t('السبب', 'Reason')}</TableHead>
                    <TableHead className="text-end">{t('الإجراءات', 'Actions')}</TableHead>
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
                            {t('الموظف', 'Employee')}: {item.employeeName}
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
                              setToast(t('تمت استعادة العنصر', 'Item restored'));
                            })}
                          >
                            {t('استعادة', 'Restore')}
                          </Button>
                          <Button variant="destructive" size="sm" onClick={() => purge([item.id])}>
                            <Trash2 /> {t('حذف نهائي', 'Delete permanently')}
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
              <p className="font-medium">{t('السلة فارغة', 'Recycle bin is empty')}</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {t('العناصر التي تنقلها إلى السلة ستظهر هنا حتى تستعيدها أو تحذفها نهائياً.', 'Items moved to the bin will appear here until restored or permanently deleted.')}
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {files.length > 0 && (
        <Card className="mt-4">
          <CardHeader>
            <CardTitle>{t('المرفقات المحفوظة', 'Stored attachments')}</CardTitle>
            <p className="text-sm text-muted-foreground">
              {t('انقل المرفق إلى السلة عند الحاجة. لا يمكن حذف مرفق نهائياً ما دام مرتبطاً بسجل محفوظ.', 'Move an attachment to the bin when needed. A file linked to a retained record cannot be permanently deleted.')}
            </p>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('الملف', 'File')}</TableHead>
                    <TableHead>{t('الموظف', 'Employee')}</TableHead>
                    <TableHead>{t('التصنيف', 'Classification')}</TableHead>
                    <TableHead className="text-end">{t('الإجراء', 'Action')}</TableHead>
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
                          <Trash2 /> {t('نقل للسلة', 'Move to bin')}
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
