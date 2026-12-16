import {
  Award,
  BookOpen,
  Camera,
  ClipboardCheck,
  LayoutDashboard,
  ScanLine,
  Settings2,
  Users,
} from 'lucide-react';
import { type BackendHealthInfo, type DashboardTab } from '../types/omr';
import { cn } from '../utils/cn';

interface TopNavProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  resultCount: number;
  studentCount: number;
  backendHealth: BackendHealthInfo;
  onOpenSmsSettings: () => void;
}

const NAV_ITEMS: {
  id: DashboardTab;
  label: string;
  compactLabel: string;
  icon: typeof LayoutDashboard;
}[] = [
  { id: 'overview', label: 'Overview', compactLabel: 'Overview', icon: LayoutDashboard },
  {
    id: 'exam-setup',
    label: 'Answer Key Setup',
    compactLabel: 'Answer Key',
    icon: ClipboardCheck,
  },
  {
    id: 'omr-generator',
    label: 'OMR Sheet Generator',
    compactLabel: 'OMR Sheet',
    icon: ScanLine,
  },
  { id: 'omr-scanner', label: 'OMR Scanner', compactLabel: 'Scanner', icon: Camera },
  {
    id: 'students',
    label: 'Students & Data',
    compactLabel: 'Students',
    icon: Users,
  },
  {
    id: 'merit-sms',
    label: 'Merit & Result Cards',
    compactLabel: 'Merit & Cards',
    icon: Award,
  },
  {
    id: 'about',
    label: 'About & Workflow',
    compactLabel: 'Workflow',
    icon: BookOpen,
  },
];

export function TopNav({
  activeTab,
  onSelectTab,
  resultCount,
  studentCount,
  backendHealth,
  onOpenSmsSettings,
}: TopNavProps) {
  return (
    <header className="app-header no-print sticky top-0 z-30 border-b border-zinc-200 bg-white">
      <div className="flex h-14 items-center justify-between gap-2.5 px-3 sm:px-5">
        {/* Brand + Desktop Tabs */}
        <div className="flex min-w-0 items-center gap-3 2xl:gap-5">
          <button
            type="button"
            onClick={() => onSelectTab('overview')}
            className="flex shrink-0 cursor-pointer items-center gap-2 rounded-md text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
                <rect x="2.5" y="2.5" width="3" height="3" fill="currentColor" />
                <rect x="18.5" y="2.5" width="3" height="3" fill="currentColor" />
                <rect x="2.5" y="18.5" width="3" height="3" fill="currentColor" />
                <rect x="18.5" y="18.5" width="3" height="3" fill="currentColor" />
                <circle cx="9.2" cy="9.2" r="2.2" fill="#60A5FA" />
                <circle cx="14.8" cy="9.2" r="2.1" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="9.2" cy="14.8" r="2.1" stroke="currentColor" strokeWidth="1.5" />
                <circle cx="14.8" cy="14.8" r="2.2" fill="currentColor" />
              </svg>
            </span>
            <div className="leading-tight">
              <span className="block text-[15px] font-bold tracking-tight text-slate-900">
                ExamDesk
              </span>
              <span className="hidden text-[10px] font-medium text-slate-500 2xl:block">
                OMR &amp; Result Suite
              </span>
            </div>
          </button>

          <nav
            aria-label="Dashboard navigation"
            role="tablist"
            className="hidden h-14 items-center gap-0.5 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const count =
                item.id === 'students'
                  ? studentCount
                  : item.id === 'merit-sms'
                    ? resultCount
                    : null;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={item.label}
                  onClick={() => onSelectTab(item.id)}
                  className={cn(
                    'relative flex h-full cursor-pointer items-center gap-1.5 whitespace-nowrap px-2 text-[12.5px] font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-600 xl:px-2.5 2xl:px-3 2xl:text-[13px]',
                    isActive ? 'text-blue-700' : 'text-slate-600 hover:text-slate-900',
                  )}
                >
                  <Icon
                    className={cn(
                      'h-3.5 w-3.5 shrink-0',
                      isActive ? 'text-blue-600' : 'text-slate-400',
                    )}
                    strokeWidth={1.8}
                  />
                  <span className="hidden xl:inline">{item.label}</span>
                  <span className="xl:hidden">{item.compactLabel}</span>
                  {count !== null && count > 0 && (
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none tabular-nums',
                        isActive
                          ? 'bg-blue-50 text-blue-700'
                          : 'bg-slate-100 text-slate-600',
                      )}
                    >
                      {count}
                    </span>
                  )}
                  {isActive && (
                    <span
                      className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-t bg-blue-600"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Backend status & SMS Gateway Settings */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenSmsSettings}
            title={
              backendHealth.connected
                ? `Connected to Express API (${backendHealth.baseUrl}) — Click for SMS & API Settings`
                : 'Running in Local/Sandbox mode — Click to configure SMS Gateway & Express API'
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-zinc-300 hover:bg-white hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span
              className={cn(
                'h-2 w-2 rounded-full',
                backendHealth.connected ? 'bg-emerald-500' : 'bg-amber-500',
              )}
              aria-hidden="true"
            />
            <span className="hidden sm:inline lg:hidden 2xl:inline">
              {backendHealth.connected ? 'API Live' : 'Local'}
            </span>
            <span className="hidden text-zinc-300 2xl:inline">·</span>
            <Settings2 className="h-3.5 w-3.5 text-slate-500" />
            <span className="hidden md:inline">SMS &amp; API</span>
          </button>
        </div>
      </div>

      {/* Tablet / Mobile horizontal scrollable tab strip */}
      <nav
        aria-label="Dashboard navigation"
        role="tablist"
        className="studio-scroll flex items-center gap-1 overflow-x-auto border-t border-zinc-100 px-3 lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(item.id)}
              className={cn(
                'relative flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap px-2.5 py-2.5 text-xs font-medium transition-colors',
                isActive ? 'text-blue-700' : 'text-slate-600',
              )}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.8} />
              <span>{item.compactLabel}</span>
              {isActive && (
                <span
                  className="absolute inset-x-2 bottom-0 h-0.5 rounded-t bg-blue-600"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
}
