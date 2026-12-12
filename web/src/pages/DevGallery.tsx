import {useState} from 'react';
import {ArrowUpRight, Check, Plus, TrendingDown, TrendingUp} from 'lucide-react';
import {Avatar, AvatarFallback} from '@/components/ui/avatar';
import {Badge} from '@/components/ui/badge';
import {Button} from '@/components/ui/button';
import {Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle} from '@/components/ui/card';
import {Checkbox} from '@/components/ui/checkbox';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Progress} from '@/components/ui/progress';
import {Select, SelectContent, SelectItem, SelectTrigger, SelectValue} from '@/components/ui/select';
import {Skeleton} from '@/components/ui/skeleton';
import {Table, TableBody, TableCell, TableHead, TableHeader, TableRow} from '@/components/ui/table';
import {Tabs, TabsList, TabsTrigger} from '@/components/ui/tabs';
import {Textarea} from '@/components/ui/textarea';

/**
 * Development-only component gallery. It renders every primitive the
 * dashboard-01 conversion uses so the screenshot rig can compare them against
 * the reference without signing in. Open http://127.0.0.1:5173/#dev/components.
 */
export function DevGallery() {
  const [checked, setChecked] = useState(true);
  const [tab, setTab] = useState('outline');

  return (
    <div dir="rtl" className="min-h-screen bg-background p-6 text-foreground">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-lg font-semibold">مكونات — Component gallery</h1>
            <p className="text-sm text-muted-foreground">Phase 1 verification surface, development only.</p>
          </div>
          <Badge variant="outline">dev</Badge>
        </div>

        <div className="@container">
          <div className="grid grid-cols-1 gap-4 @xl:grid-cols-2 @5xl:grid-cols-4">
          {[
            ['إجمالي الموظفين', '1,250', '+12.5%', 'يرتفع هذا الشهر', 'موظفون في آخر 6 أشهر', true],
            ['طلبات جديدة', '234', '-20%', 'انخفاض 20%', 'تحتاج متابعة', false],
            ['سجلات نشطة', '45,678', '+12.5%', 'ثبات قوي', 'تجاوز الأهداف', true],
            ['معدل النمو', '4.5%', '+4.5%', 'أداء مستقر', 'يطابق التوقعات', true],
          ].map(([label, value, delta, trend, foot, up]) => (
            <Card key={String(label)} className="@container/card [background-image:linear-gradient(to_top,color-mix(in_oklch,var(--primary),transparent_95%),var(--card))] shadow-xs">
              <CardHeader>
                <CardDescription>{label}</CardDescription>
                <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{value}</CardTitle>
                <CardAction>
                  <Badge variant="outline">
                    {up ? <TrendingUp /> : <TrendingDown />}
                    {delta}
                  </Badge>
                </CardAction>
              </CardHeader>
              <CardFooter className="flex-col items-start gap-1.5 text-sm">
                <div className="line-clamp-1 flex gap-2 font-medium">
                  {trend}
                  {up ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
                </div>
                <div className="text-muted-foreground">{foot}</div>
              </CardFooter>
            </Card>
          ))}
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>الأزرار والحقول</CardTitle>
            <CardDescription>Buttons, inputs, selects and checkboxes at reference density.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <div className="flex flex-wrap items-center gap-2">
              <Button>حفظ</Button>
              <Button variant="secondary">ثانوي</Button>
              <Button variant="outline">محدد</Button>
              <Button variant="ghost">شفاف</Button>
              <Button variant="destructive">حذف</Button>
              <Button size="sm">صغير</Button>
              <Button size="icon" variant="outline"><Plus /></Button>
              <Button variant="link">رابط <ArrowUpRight /></Button>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="g-name">الاسم</Label>
                <Input id="g-name" placeholder="اسم الموظف" />
              </div>
              <div className="space-y-2">
                <Label>الفرع</Label>
                <Select defaultValue="main">
                  <SelectTrigger><SelectValue placeholder="اختر" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="main">الفرع الرئيسي</SelectItem>
                    <SelectItem value="second">الفرع الثاني</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label htmlFor="g-note">ملاحظات</Label>
                <Textarea id="g-note" rows={3} placeholder="ملاحظات" />
              </div>
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Checkbox checked={checked} onCheckedChange={value => setChecked(Boolean(value))} /> محدد
              </label>
              <div className="flex items-center gap-3">
                <Avatar><AvatarFallback>سح</AvatarFallback></Avatar>
                <div className="text-sm">
                  <p className="font-medium">سالم الحربي</p>
                  <p className="text-muted-foreground">مدير النظام</p>
                </div>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <Check className="size-4 text-emerald-600" /> مكتمل
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>الجدول والتبويبات</CardTitle>
            <CardDescription>Table with the reference header treatment and line tabs.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <Tabs value={tab} onValueChange={setTab}>
              <TabsList variant="line">
                <TabsTrigger value="outline">Outline</TabsTrigger>
                <TabsTrigger value="past">Past Performance <Badge variant="secondary">3</Badge></TabsTrigger>
                <TabsTrigger value="people">Key Personnel <Badge variant="secondary">2</Badge></TabsTrigger>
                <TabsTrigger value="focus">Focus Documents</TabsTrigger>
              </TabsList>
            </Tabs>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10" />
                  <TableHead>الموظف</TableHead>
                  <TableHead>النوع</TableHead>
                  <TableHead>الحالة</TableHead>
                  <TableHead className="text-left">الهدف</TableHead>
                  <TableHead className="text-left">الحد</TableHead>
                  <TableHead>المراجع</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[['سالم الحربي', 'عقد', 'قيد الإجراء', '18', '5', 'إدي ليك'], ['نورة العتيبي', 'عقد', 'مكتمل', '12', '3', 'إدي ليك']].map(row => (
                  <TableRow key={row[0]}>
                    <TableCell><Checkbox /></TableCell>
                    <TableCell className="font-medium">{row[0]}</TableCell>
                    <TableCell><Badge variant="outline">{row[1]}</Badge></TableCell>
                    <TableCell><Badge variant="secondary">{row[2]}</Badge></TableCell>
                    <TableCell className="text-left tabular-nums">{row[3]}</TableCell>
                    <TableCell className="text-left tabular-nums">{row[4]}</TableCell>
                    <TableCell>{row[5]}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <div className="flex items-center gap-4 text-sm text-muted-foreground">
              <Progress value={63} className="w-40" />
              <Skeleton className="h-4 w-24" />
              <span className="tabular-nums">2,559.56 ر.س.</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}


