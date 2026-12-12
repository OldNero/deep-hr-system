import * as React from 'react';
import {
  Building2,
  ChevronsUpDown,
  Globe2,
  History,
  LogOut,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from '@/components/ui/sidebar';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import type { Translator } from '../i18n';

type Row = Record<string, any>;
type NavGroup = readonly [string, string, string, readonly any[]];

export type AppSidebarProps = {
  navGroups: readonly NavGroup[];
  page: string;
  lang: 'ar' | 'en';
  t: Translator;
  user: Row;
  company: Row;
  initials: (value: string) => string;
  isAdmin: boolean;
  notifications: Row[];
  theme: 'light' | 'dark';
  setTheme: (theme: 'light' | 'dark') => void;
  setLang: (lang: 'ar' | 'en') => void;
  branch: string;
  branchOptions: { value: string; label: string }[];
  onBranchChange: (branch: string) => void;
  setPage: (page: string) => void;
  onSignOut: () => void;
};

function useNavigate(setPage: (page: string) => void) {
  const { setOpenMobile } = useSidebar();
  return (page: string) => {
    setPage(page);
    setOpenMobile(false);
  };
}

export function AppSidebar({
  navGroups,
  page,
  lang,
  t,
  user,
  company,
  initials,
  isAdmin,
  notifications,
  theme,
  setTheme,
  setLang,
  branch,
  branchOptions,
  onBranchChange,
  setPage,
  onSignOut,
}: AppSidebarProps) {
  const companyName =
    lang === 'ar'
      ? company?.nameAr || company?.companyNameAr || t('your-company-2')
      : company?.nameEn || company?.companyNameEn || t('your-company');
  const displayName = user?.name || user?.adminName || t('administrator');
  const navigate = useNavigate(setPage);
  const activeBranch = branchOptions.find((option) => option.value === branch);

  return (
    <Sidebar collapsible="offcanvas" variant="inset" side={lang === 'ar' ? 'right' : 'left'} dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <div className="bg-sidebar-primary text-sidebar-primary-foreground flex aspect-square size-8 items-center justify-center rounded-lg">
                    <Building2 className="size-4" />
                  </div>
                  <div className="grid flex-1 text-start text-sm leading-tight">
                    <span className="truncate font-medium">{companyName}</span>
                    <span className="text-muted-foreground truncate text-xs">{activeBranch?.label || t('all-branches')}</span>
                  </div>
                  <ChevronsUpDown className="ms-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-56" align="start" side="bottom" sideOffset={4}>
                <DropdownMenuLabel className="text-muted-foreground text-xs">{t('select-branch')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={branch} onValueChange={onBranchChange}>
                  <DropdownMenuRadioItem value="all">{t('all-branches')}</DropdownMenuRadioItem>
                  {branchOptions.map((option) => (
                    <DropdownMenuRadioItem key={option.value} value={option.value}>
                      {option.label}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        {navGroups.map(([groupKey, groupAr, groupEn, groupItems]) => {
          const items = (groupItems as any[]).filter(([key]) => key !== 'trash' || isAdmin);
          if (!items.length) return null;
          return (
            <SidebarGroup key={groupKey}>
              <SidebarGroupLabel>{t(groupAr, groupEn)}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {items.map(([key, Icon, ar, en]) => {
                    const label = t(ar, en);
                    const unread = key === 'notifications' ? notifications.length : 0;
                    return (
                      <SidebarMenuItem key={key}>
                        <SidebarMenuButton asChild isActive={page === key} tooltip={label}>
                          <button type="button" onClick={() => navigate(key)}>
                            <Icon />
                            <span>{label}</span>
                          </button>
                        </SidebarMenuButton>
                        {unread > 0 && <SidebarMenuBadge>{unread}</SidebarMenuBadge>}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          );
        })}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {isAdmin && (
            <>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={page === 'audit'} tooltip={t('audit-history')}>
                  <button type="button" onClick={() => navigate('audit')}>
                    <History />
                    <span>{t('audit-history')}</span>
                  </button>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={page === 'settings'} tooltip={t('settings')}>
                  <button type="button" onClick={() => navigate('settings')}>
                    <Settings />
                    <span>{t('settings')}</span>
                  </button>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </>
          )}
          {!isAdmin && (
            <SidebarMenuItem>
              <SidebarMenuButton tooltip={t('a-private-workspace')}>
                <ShieldCheck />
                <span>{t('a-private-workspace')}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )}

          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground">
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="bg-sidebar-primary text-sidebar-primary-foreground rounded-lg text-[11px] font-semibold">
                      {initials(displayName)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-start text-sm leading-tight">
                    <span className="truncate font-medium">{displayName}</span>
                    <span className="text-muted-foreground truncate text-xs">
                      {isAdmin ? t('administrator') : t('read-only-viewer-2')}
                    </span>
                  </div>
                  <ChevronsUpDown className="ms-auto" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-56" side="top" align="end" sideOffset={4}>
                <DropdownMenuLabel className="p-0 font-normal">
                  <div className="flex items-center gap-2 px-1 py-1.5 text-start text-sm">
                    <Avatar className="h-8 w-8 rounded-lg">
                      <AvatarFallback className="rounded-lg text-[11px] font-semibold">{initials(displayName)}</AvatarFallback>
                    </Avatar>
                    <div className="grid flex-1 text-start text-sm leading-tight">
                      <span className="truncate font-medium">{displayName}</span>
                      <span className="text-muted-foreground truncate text-xs">{user?.email || ''}</span>
                    </div>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
                  {theme === 'dark' ? <Sun /> : <Moon />}
                  {t('toggle-appearance')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
                  <Globe2 />
                  {lang === 'ar' ? 'English' : 'العربية'}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={onSignOut}>
                  <LogOut />
                  {t('sign-out')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}



