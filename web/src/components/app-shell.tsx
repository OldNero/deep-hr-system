import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import type { Translator } from '../i18n';
import { Button } from '@/components/ui/button';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/app-sidebar';
import { SiteHeader } from '@/components/site-header';

type Row = Record<string, any>;

export type AppShellProps = {
  navGroups: readonly any[];
  page: string;
  heading: string;
  lang: 'ar' | 'en';
  t: Translator;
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
  void sidebarWidth;
  void onResizeStart;
  void mobileMenu;
  void setMobileMenu;
  void showNotifications;
  void setShowNotifications;

  const go = (key: string) => {
    setPage(key);
    setGap('');
    setDrilldown(null);
    if (key === 'documents') setTab('documents');
    if (key === 'finance') setTab('advances');
    if (key === 'templates') setTab('templates');
  };

  return (
    <SidebarProvider
      open={!sidebarCollapsed}
      onOpenChange={(open) => setSidebar(!open)}
      className="bg-muted/30"
    >

      <AppSidebar
        navGroups={navGroups}
        page={page}
        lang={lang}
        t={t}
        user={user}
        company={company}
        initials={initials}
        isAdmin={isAdmin}
        notifications={notifications}
        theme={theme}
        setTheme={setTheme}
        setLang={setLang}
        branch={branch}
        branchOptions={branchOptions}
        onBranchChange={onBranchChange}
        setPage={go}
        onSignOut={onSignOut}
      />
      <SidebarInset>
        <SiteHeader
          heading={heading}
          lang={lang}
          t={t}
          search={search}
          notifications={notifications}
          fmtDate={fmtDate}
          theme={theme}
          setTheme={setTheme}
          setLang={setLang}
          setPage={go}
        />
        <div className="flex flex-1 flex-col gap-4 p-4 lg:p-6">
          {demo && (
            <div className="text-muted-foreground flex items-center gap-2 text-xs">
              <span className="size-1.5 rounded-full bg-emerald-500" />
              {t('demonstration-mode')}
            </div>
          )}
          {error && (
            <div
              className="border-destructive/30 bg-destructive/5 text-destructive flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-sm"
              role="alert"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span className="flex-1">{error}</span>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-destructive"
                onClick={clearError}
                aria-label={t('dismiss-error')}
              >
                <X />
              </Button>
            </div>
          )}
          {children}
        </div>
      </SidebarInset>
    </SidebarProvider>
  );
}



