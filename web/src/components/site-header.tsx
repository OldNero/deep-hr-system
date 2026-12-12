import * as React from 'react';
import { Bell, CalendarDays, Globe2, Moon, Sun } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
} from '@/components/ui/breadcrumb';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarTrigger } from '@/components/ui/sidebar';
import type { Translator } from '../i18n';

type Row = Record<string, any>;

export type SiteHeaderProps = {
  heading: string;
  lang: 'ar' | 'en';
  t: Translator;
  search: React.ReactNode;
  notifications: Row[];
  fmtDate: (value: string) => string;
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  setLang: (lang: 'ar' | 'en') => void;
  setPage: (page: string) => void;
};

export function SiteHeader({
  heading,
  lang,
  t,
  search,
  notifications,
  fmtDate,
  theme,
  setTheme,
  setLang,
  setPage,
}: SiteHeaderProps) {
  return (
    <header className="flex h-16 shrink-0 items-center gap-2 transition-[width,height] ease-linear group-has-data-[collapsible=icon]/sidebar-wrapper:h-12">
      <div className="flex min-w-0 items-center gap-2 px-4">
        <SidebarTrigger className="-ms-1" />
        <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-4" />
        <Breadcrumb className="hidden md:block">
          <BreadcrumbList>
            <BreadcrumbItem className="hidden lg:block">
              <span className="text-muted-foreground">{t('workspace-2')}</span>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbPage className="truncate font-medium">{heading}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      <div className="flex min-w-0 flex-1 justify-center px-2">{search}</div>

      <div className="flex shrink-0 items-center gap-1 px-4">
        <span className="text-muted-foreground hidden items-center gap-1.5 text-xs xl:flex">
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
          aria-label={t('toggle-appearance')}
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Sun /> : <Moon />}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 px-2"
          onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}
        >
          <Globe2 className="size-4" />
          <span className="text-xs">{lang === 'ar' ? 'EN' : 'عربي'}</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" className="relative" aria-label={t('notifications')}>
              <Bell />
              {notifications.length > 0 && (
                <span className="bg-destructive ring-background absolute end-1 top-1 size-2 rounded-full ring-2" />
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <DropdownMenuLabel className="flex items-center justify-between">
              <span>{t('notifications')}</span>
              <span className="text-muted-foreground text-xs">{notifications.length}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {notifications.slice(0, 4).map((notification) => (
              <DropdownMenuItem
                key={notification.id}
                className="flex items-start gap-2.5"
                onClick={() => setPage('notifications')}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-500/10 text-amber-600">
                  <Bell className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xs font-medium">
                    {notification.titleAr || notification.title || t('upcoming-deadline')}
                  </span>
                  <span className="text-muted-foreground mt-0.5 block text-[10px]">
                    {fmtDate(notification.dueDate)}
                  </span>
                </span>
              </DropdownMenuItem>
            ))}
            {!notifications.length && (
              <p className="text-muted-foreground px-3 py-6 text-center text-xs">
                {t('no-new-notifications')}
              </p>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => setPage('notifications')}>
              {t('open-notification-center')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}


