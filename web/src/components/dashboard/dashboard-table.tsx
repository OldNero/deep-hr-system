import * as React from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, MoreVertical, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';

export type DashboardTab = { value: string; label: string; count?: number };

export type DashboardRow = {
  id: string;
  title: string;
  meta: string;
  avatar: React.ReactNode;
  kind: string;
  date: string;
  status: { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' };
  onOpen: () => void;
  onAction: () => void;
};

type Props = {
  tabs: DashboardTab[];
  active: string;
  onActive: (value: string) => void;
  rows: DashboardRow[];
  labels: {
    search: string;
    columns: { employee: string; kind: string; date: string; status: string };
    selected: (count: number, total: number) => string;
    rowsPerPage: string;
    page: (current: number, total: number) => string;
    previous: string;
    next: string;
    open: string;
    act: string;
    empty: string;
  };
};

export function DashboardTable({ tabs, active, onActive, rows, labels }: Props) {
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [query, setQuery] = React.useState('');
  const [pageSize, setPageSize] = React.useState('10');
  const [page, setPage] = React.useState(1);

  React.useEffect(() => { setSelected(new Set()); setPage(1); }, [active]);

  const filtered = rows.filter(row => `${row.title} ${row.meta} ${row.kind}`.toLowerCase().includes(query.trim().toLowerCase()));
  const size = Number(pageSize);
  const pageCount = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pageCount);
  const visible = filtered.slice((current - 1) * size, current * size);
  const allSelected = visible.length > 0 && visible.every(row => selected.has(row.id));
  const someSelected = visible.some(row => selected.has(row.id));

  const toggleAll = (value: boolean | 'indeterminate') => {
    const next = new Set(selected);
    for (const row of visible) {
      if (value === true) next.add(row.id); else next.delete(row.id);
    }
    setSelected(next);
  };
  const toggleOne = (id: string, value: boolean | 'indeterminate') => {
    const next = new Set(selected);
    if (value === true) next.add(id); else next.delete(id);
    setSelected(next);
  };

  return (
    <Card className="overflow-hidden py-0">
      <CardHeader className="flex flex-col gap-3 border-b px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs value={active} onValueChange={onActive}>
          <TabsList variant="line" className="w-full justify-start gap-1 bg-transparent p-0 sm:w-auto">
            {tabs.map(tab => (
              <TabsTrigger key={tab.value} value={tab.value} className="px-3 data-active:after:bottom-[-13px]">
                {tab.label}
                {typeof tab.count === 'number' && <Badge variant="secondary" className="ms-1 tabular-nums">{tab.count}</Badge>}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute inset-y-0 start-2.5 my-auto size-4 text-muted-foreground" />
          <Input value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder={labels.search} className="h-8 ps-8" />
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10 ps-4">
                  <Checkbox checked={allSelected ? true : someSelected ? 'indeterminate' : false} onCheckedChange={toggleAll} aria-label={labels.selected(selected.size, filtered.length)} />
                </TableHead>
                <TableHead>{labels.columns.employee}</TableHead>
                <TableHead>{labels.columns.kind}</TableHead>
                <TableHead>{labels.columns.date}</TableHead>
                <TableHead>{labels.columns.status}</TableHead>
                <TableHead className="w-12 pe-4" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map(row => (
                <TableRow key={row.id} data-state={selected.has(row.id) ? 'selected' : undefined} className="cursor-pointer" onClick={row.onOpen}>
                  <TableCell className="ps-4" onClick={event => event.stopPropagation()}>
                    <Checkbox checked={selected.has(row.id)} onCheckedChange={value => toggleOne(row.id, value)} aria-label={row.title} />
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {row.avatar}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{row.title}</p>
                        <p className="truncate text-xs text-muted-foreground">{row.meta}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">{row.kind}</TableCell>
                  <TableCell className="text-sm text-muted-foreground"><bdi dir="ltr">{row.date}</bdi></TableCell>
                  <TableCell><Badge variant={row.status.variant}>{row.status.label}</Badge></TableCell>
                  <TableCell className="pe-4" onClick={event => event.stopPropagation()}>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={row.title}>
                          <MoreVertical />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onSelect={row.onOpen}>{labels.open}</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem onSelect={row.onAction}>{labels.act}</DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {!visible.length && (
                <TableRow>
                  <TableCell colSpan={6} className="h-24 text-center text-sm text-muted-foreground">{labels.empty}</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        <div className="flex flex-col gap-3 border-t px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="text-muted-foreground">{labels.selected(selected.size, filtered.length)}</p>
          <div className="flex items-center gap-4">
            <div className="hidden items-center gap-2 sm:flex">
              <span className="text-muted-foreground">{labels.rowsPerPage}</span>
              <Select value={pageSize} onValueChange={value => { setPageSize(value); setPage(1); }}>
                <SelectTrigger className="h-8 w-16"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {['10', '20', '50'].map(value => <SelectItem key={value} value={value}>{value}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <span className="text-muted-foreground tabular-nums">{labels.page(current, pageCount)}</span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-sm" disabled={current <= 1} onClick={() => setPage(current - 1)} aria-label={labels.previous}>
                <ChevronRight className="rtl:hidden" /><ChevronLeft className="hidden rtl:block" />
              </Button>
              <Button variant="outline" size="icon-sm" disabled={current >= pageCount} onClick={() => setPage(current + 1)} aria-label={labels.next}>
                <ChevronLeft className="rtl:hidden" /><ChevronRight className="hidden rtl:block" />
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
