import React from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  Globe2,
  History,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';

type Row = Record<string, any>;

export type AppShellProps = {
  navGroups: readonly any[];
  page: string;
  heading: string;
  lang: 'ar' | 'en';
  t: (ar: string, en: string) => string;
  user: Row;
  company: Row;
  initials: (value: string) => string;
  isAdmin: boolean;
  notifications: Row[];
  fmtDate: (value: string) => string;
  sidebarCollapsed: boolean;
  setSidebar: (collapsed: boolean) => void;
  sidebarWidth: number;
  onResizeStart: (event: React.PointerEvent) => void;
  mobileMenu: boolean;
  setMobileMenu: (open: boolean) => void;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  setLang: (lang: 'ar' | 'en') => void;
  showNotifications: boolean;
  setShowNotifications: (open: boolean) => void;
  search: React.ReactNode;
  demo: boolean;
  branch: string;
  branchOptions: { value: string; label: string }[];
  onBranchChange: (branch: string) => void;
  error: string;
  clearError: () => void;
  setPage: (page: string) => void;
  setGap: (key: string) => void;
  setDrilldown: (value: Row | null) => void;
  setTab: (tab: string) => void;
  onSignOut: () => void;
  children: React.ReactNode;
};

export function AppShell({
  navGroups,
  page,
  heading,
  lang,
  t,
  user,
  company,
  initials,
  isAdmin,
  notifications,
  fmtDate,
  sidebarCollapsed,
  setSidebar,
  sidebarWidth,
  onResizeStart,
  mobileMenu,
  setMobileMenu,
  theme,
  setTheme,
  setLang,
  showNotifications,
  setShowNotifications,
  search,
  demo,
  branch,
  branchOptions,
  onBranchChange,
  error,
  clearError,
  setPage,
  setGap,
  setDrilldown,
  setTab,
  onSignOut,
  children,
}: AppShellProps) {
  const companyName =
    lang === 'ar'
      ? company?.nameAr || company?.companyNameAr || t('شركتك', 'Your Company')
      : company?.nameEn || company?.companyNameEn || t('Your Company', 'Your Company');
  const displayName = user?.name || user?.adminName || t('مدير النظام', 'Administrator');

  const go = (key: string) => {
    setPage(key);
    setGap('');
    setDrilldown(null);
    if (key === 'documents') setTab('documents');
    if (key === 'finance') setTab('advances');
    if (key === 'templates') setTab('templates');
  };

  const [closedGroups, setClosedGroups] = React.useState<string[]>(() => {
    try {
      const stored = JSON.parse(window.localStorage.getItem('deep-hr-nav-closed') || '[]');
      return Array.isArray(stored) ? stored.filter((key) => typeof key === 'string') : [];
    } catch {
      return [];
    }
  });
  const toggleGroup = (key: string) => {
    setClosedGroups((current) => {
      const next = current.includes(key) ? current.filter((item) => item !== key) : [...current, key];
      try {
        window.localStorage.setItem('deep-hr-nav-closed', JSON.stringify(next));
      } catch {
        /* storage is optional; the sidebar still works without it */
      }
      return next;
    });
  };

  return (
    <div
      className="min-h-screen bg-muted/30 text-foreground"
      style={{ '--sidebar-width': `${sidebarCollapsed ? 76 : sidebarWidth}px` } as React.CSSProperties}
    >
      <aside
        className={cn(
          'fixed inset-y-0 start-0 z-50 flex flex-col border-e border-border bg-sidebar text-sidebar-foreground shadow-xl transition-transform duration-200 lg:z-40 lg:translate-x-0 lg:shadow-none',
          mobileMenu
            ? 'translate-x-0'
            : lang === 'ar'
              ? 'max-lg:translate-x-full'
              : 'max-lg:-translate-x-full',
        )}
        style={{ width: sidebarCollapsed ? 76 : sidebarWidth }}
      >
        <div
          className="absolute inset-y-0 -start-1 hidden w-2 cursor-col-resize lg:block"
          role="separator"
          aria-orientation="vertical"
          aria-label={t('تغيير عرض القائمة', 'Resize the menu')}
          onPointerDown={onResizeStart}
        />

        <div className="flex h-16 items-center gap-2 px-3">
          <div className={cn('flex min-w-0 flex-1 items-center gap-2.5', sidebarCollapsed && 'justify-center')}>
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white shadow-sm ring-1 ring-black/5">
              <img src="/logo.png" alt="Deep HR System" className="size-7 object-contain" />
            </span>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">Deep HR</p>
                <p className="truncate text-[11px] text-sidebar-foreground/60">
                  {t('نظام الموارد البشرية', 'Human resources')}
                </p>
              </div>
            )}
          </div>
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground lg:inline-flex"
            onClick={() => setSidebar(!sidebarCollapsed)}
            aria-label={sidebarCollapsed ? t('توسيع القائمة', 'Expand menu') : t('طي القائمة', 'Collapse menu')}
          >
            {sidebarCollapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            className="text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground lg:hidden"
            onClick={() => setMobileMenu(false)}
            aria-label={t('إغلاق القائمة', 'Close menu')}
          >
            <X />
          </Button>
        </div>

        {!sidebarCollapsed && (
          <div className="mx-3 mb-3 flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/50 px-3 py-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
              <Building2 className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">{companyName}</p>
              <p className="truncate text-[10px] text-sidebar-foreground/55">
                {t('مساحة العمل الرئيسية', 'Main workspace')}
              </p>
            </div>
            <ChevronDown className="size-3.5 text-sidebar-foreground/50" />
          </div>
        )}

        {!sidebarCollapsed && (
          <p className="px-5 pb-1 text-[10px] font-semibold tracking-[0.18em] text-sidebar-foreground/45">
            {t('مساحة العمل', 'WORKSPACE')}
          </p>
        )}

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
          {navGroups.map(([groupKey, groupAr, groupEn, groupItems]) => {
            const items = (groupItems as any[]).filter(([key]) => key !== 'trash' || isAdmin);
            if (!items.length) return null;
            const open =
              sidebarCollapsed || !closedGroups.includes(groupKey) || items.some(([key]) => key === page);
            return (
              <div key={groupKey} className="pb-1">
                {sidebarCollapsed ? (
                  <Separator className="my-1.5 opacity-25" />
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleGroup(groupKey)}
                    aria-expanded={open}
                    className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-[11px] font-semibold uppercase tracking-wide text-sidebar-foreground/45 transition-colors hover:text-sidebar-foreground/80"
                  >
                    <ChevronDown
                      className={cn('size-3.5 shrink-0 transition-transform', !open && '-rotate-90')}
                    />
                    <span className="truncate">{t(groupAr, groupEn)}</span>
                  </button>
                )}
                {open &&
                  items.map(([key, Icon, ar, en]) => {
                    const active = page === key;
                    return (
                      <Button
                        key={key}
                        variant={active ? 'secondary' : 'ghost'}
                        size="sm"
                        className={cn(
                          'relative h-9 w-full gap-2.5 px-2.5 text-[13px] font-medium',
                          active
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground/75 hover:bg-sidebar-accent/70 hover:text-sidebar-accent-foreground',
                          sidebarCollapsed ? 'justify-center px-0' : 'justify-start',
                        )}
                        title={t(ar, en)}
                        onClick={() => go(key)}
                      >
                        <Icon className="size-[17px] shrink-0" strokeWidth={1.8} />
                        {!sidebarCollapsed && <span className="truncate">{t(ar, en)}</span>}
                        {!sidebarCollapsed && key === 'notifications' && notifications.length > 0 && (
                          <span className="ms-auto grid min-w-5 place-items-center rounded-full bg-sidebar-primary px-1 text-[10px] font-semibold text-sidebar-primary-foreground">
                            {notifications.length}
                          </span>
                        )}
                        {sidebarCollapsed && key === 'notifications' && notifications.length > 0 && (
                          <span className="absolute end-1 top-1 size-2 rounded-full bg-destructive" />
                        )}
                      </Button>
                    );
                  })}
              </div>
            );
          })}
        </nav>

        <div className="space-y-1 border-t border-sidebar-border p-2">
          {isAdmin && (
            <>
              <Button
                variant={page === 'audit' ? 'secondary' : 'ghost'}
                size="sm"
                className={cn(
                  'h-9 w-full gap-2.5 text-[13px]',
                  sidebarCollapsed ? 'justify-center px-0' : 'justify-start',
                )}
                onClick={() => setPage('audit')}
                title={t('سجل النشاط', 'Audit history')}
              >
                <History className="size-[17px]" />
                {!sidebarCollapsed && <span>{t('سجل النشاط', 'Audit history')}</span>}
              </Button>
              <Button
                variant={page === 'settings' ? 'secondary' : 'ghost'}
                size="sm"
                className={cn(
                  'h-9 w-full gap-2.5 text-[13px]',
                  sidebarCollapsed ? 'justify-center px-0' : 'justify-start',
                )}
                onClick={() => setPage('settings')}
                title={t('الإعدادات', 'Settings')}
              >
                <Settings className="size-[17px]" />
                {!sidebarCollapsed && <span>{t('الإعدادات', 'Settings')}</span>}
              </Button>
            </>
          )}

          {!sidebarCollapsed && (
            <div className="mx-1 my-2 flex items-start gap-2.5 rounded-xl border border-sidebar-border bg-sidebar-accent/40 p-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary/15 text-sidebar-primary">
                <ShieldCheck className="size-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold">{t('مساحة خاصة وآمنة', 'A private workspace')}</p>
                <p className="mt-0.5 text-[10px] leading-4 text-sidebar-foreground/55">
                  {t('صلاحيات واضحة. بيانات محفوظة.', 'Clear permissions. Durable records.')}
                </p>
              </div>
            </div>
          )}

          <Separator className="bg-sidebar-border" />

          <div className={cn('flex items-center gap-2 rounded-xl p-1.5', sidebarCollapsed && 'justify-center')}>
            <Avatar className="size-8 shrink-0">
              <AvatarFallback className="bg-sidebar-primary text-[11px] font-semibold text-sidebar-primary-foreground">
                {initials(displayName)}
              </AvatarFallback>
            </Avatar>
            {!sidebarCollapsed && (
              <>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold">{displayName}</p>
                  <p className="truncate text-[10px] text-sidebar-foreground/55">
                    {isAdmin ? t('مدير النظام', 'Administrator') : t('عرض فقط', 'Read-only viewer')}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  className="text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                  aria-label={t('تسجيل الخروج', 'Sign out')}
                  onClick={onSignOut}
                >
                  <LogOut />
                </Button>
              </>
            )}
          </div>
        </div>
      </aside>

      {mobileMenu && (
        <button
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[2px] lg:hidden"
          aria-label={t('إغلاق القائمة', 'Close menu')}
          onClick={() => setMobileMenu(false)}
        />
      )}

      <div className="flex min-h-screen flex-col transition-[margin] duration-200 lg:ms-[var(--sidebar-width)]">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-3 backdrop-blur-md sm:px-5 lg:px-7">
          <Button
            variant="ghost"
            size="icon-sm"
            className="lg:hidden"
            aria-label={t('فتح القائمة', 'Open menu')}
            onClick={() => setMobileMenu(true)}
          >
            <Menu />
          </Button>

          <div className="hidden min-w-0 items-center gap-1.5 text-xs text-muted-foreground md:flex">
            <span className="truncate">{t('مساحة العمل', 'Workspace')}</span>
            <ChevronLeft className="size-3.5" />
            <strong className="truncate font-medium text-foreground">{heading}</strong>
          </div>

          <div className="flex min-w-0 flex-1 justify-center">{search}</div>

          <div className="flex shrink-0 items-center gap-1">
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground xl:flex">
              <CalendarDays className="size-3.5" />
              {new Intl.DateTimeFormat(lang === 'ar' ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB', {
                weekday: 'short',
                day: 'numeric',
                month: 'short',
                timeZone: 'Asia/Riyadh',
              }).format(new Date())}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('تبديل المظهر', 'Toggle appearance')}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun /> : <Moon />}
            </Button>
            <Button variant="ghost" size="sm" className="gap-1.5 px-2" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
              <Globe2 className="size-4" />
              <span className="text-xs">{lang === 'ar' ? 'EN' : 'عربي'}</span>
            </Button>

            <div className="relative">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={t('التنبيهات', 'Notifications')}
                className="relative"
                onClick={() => setShowNotifications(!showNotifications)}
              >
                <Bell />
                {notifications.length > 0 && (
                  <span className="absolute end-1 top-1 size-2 rounded-full bg-destructive ring-2 ring-background" />
                )}
              </Button>
              {showNotifications && (
                <div className="absolute end-0 top-full z-50 mt-2 w-80 overflow-hidden rounded-xl border border-border bg-popover text-popover-foreground shadow-xl">
                  <div className="flex items-center justify-between px-3 py-2.5">
                    <strong className="text-sm">{t('التنبيهات', 'Notifications')}</strong>
                    <Button variant="ghost" size="icon-xs" onClick={() => setShowNotifications(false)}>
                      <X />
                    </Button>
                  </div>
                  <Separator />
                  <div className="max-h-80 overflow-y-auto p-1.5">
                    {notifications.slice(0, 4).map((notification) => (
                      <button
                        key={notification.id}
                        className="flex w-full items-start gap-2.5 rounded-lg px-2 py-2 text-start hover:bg-muted"
                        onClick={() => {
                          setPage('notifications');
                          setShowNotifications(false);
                        }}
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-600">
                          <Bell className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-xs font-medium">
                            {notification.titleAr || notification.title || t('موعد يحتاج متابعة', 'Upcoming deadline')}
                          </span>
                          <span className="mt-0.5 block text-[10px] text-muted-foreground">
                            {fmtDate(notification.dueDate)}
                          </span>
                        </span>
                      </button>
                    ))}
                    {!notifications.length && (
                      <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                        {t('لا توجد تنبيهات جديدة.', 'No new notifications.')}
                      </p>
                    )}
                  </div>
                  <Separator />
                  <Button
                    variant="ghost"
                    size="sm"
                    className="m-1.5 w-[calc(100%-12px)] text-xs"
                    onClick={() => {
                      setPage('notifications');
                      setShowNotifications(false);
                    }}
                  >
                    {t('فتح مركز التنبيهات', 'Open notification center')}
                  </Button>
                </div>
              )}
            </div>

            <Avatar className="ms-1 size-8">
              <AvatarFallback className="bg-primary text-[11px] font-semibold text-primary-foreground">
                {initials(displayName)}
              </AvatarFallback>
            </Avatar>
          </div>
        </header>

        <main className="flex-1 px-3 py-5 sm:px-5 lg:px-8">
          <div className="mx-auto w-full max-w-[1440px]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-sm">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {demo ? t('وضع العرض التجريبي', 'Demonstration mode') : t('مساحة الشركة الخاصة', 'Private company workspace')}
            </span>
            <div className="flex min-w-0 items-center gap-2">
              <Building2 className="size-3.5 shrink-0 text-muted-foreground" />
              <Select value={branch} onValueChange={onBranchChange}>
                <SelectTrigger size="sm" className="min-w-44 bg-background" aria-label={t('اختيار الفرع', 'Select branch')}>
                  <SelectValue placeholder={t('اختيار الفرع', 'Select branch')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('جميع الفروع', 'All branches')}</SelectItem>
                  {branchOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {error && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-sm text-destructive" role="alert">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <Button variant="ghost" size="icon-xs" className="text-destructive" onClick={clearError} aria-label={t('إغلاق الخطأ', 'Dismiss error')}>
                <X />
              </Button>
            </div>
          )}

          {children}
          </div>
        </main>
      </div>
    </div>
  );
}
