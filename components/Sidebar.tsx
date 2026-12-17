'use client';

import {
  LayoutDashboard,
  MessageSquare,
  Inbox,
  ShoppingBag,
  SlidersHorizontal,
  BookOpen,
  PlugZap,
  X,
  Download,
  LogOut,
} from 'lucide-react';
import { UI_STRINGS, type UiLang } from '@/lib/i18n';
import type { DashboardTab } from '@/lib/types';

interface SidebarProps {
  brandName: string;
  businessName: string;
  userEmail: string;
  roleLabel?: 'Owner';
  uiLang: UiLang;
  allowedTabs: DashboardTab[];
  activeTab: DashboardTab;
  unreadCount: number;
  pendingOrdersCount?: number;
  mobileOpen: boolean;
  canExport: boolean;
  onSelectTab: (tab: DashboardTab) => void;
  onCloseMobile: () => void;
  onExportConfig: () => void;
  onSignOut: () => void;
}

const NAV_ITEMS: Array<{
  id: DashboardTab;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', icon: LayoutDashboard },
  { id: 'orders', icon: ShoppingBag },
  { id: 'simulator', icon: MessageSquare },
  { id: 'inbox', icon: Inbox },
  { id: 'agent', icon: SlidersHorizontal },
  { id: 'knowledge', icon: BookOpen },
  { id: 'connect', icon: PlugZap },
];

export default function Sidebar({
  brandName,
  businessName,
  userEmail,
  roleLabel,
  uiLang,
  allowedTabs,
  activeTab,
  unreadCount,
  pendingOrdersCount = 0,
  mobileOpen,
  canExport,
  onSelectTab,
  onCloseMobile,
  onExportConfig,
  onSignOut,
}: SidebarProps) {
  const t = UI_STRINGS[uiLang].nav;
  const visibleItems = NAV_ITEMS.filter((item) => allowedTabs.includes(item.id));

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200">
      <div className="flex h-14 lg:h-16 items-center justify-between px-5 border-b border-slate-200 shrink-0">
        <div className="min-w-0">
          <span
            className="block text-lg font-semibold tracking-tight text-slate-900 truncate"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {brandName || 'WaFlow'}
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto overscroll-contain waflow-scroll px-3 py-4 space-y-1">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`w-full min-h-[44px] flex items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-emerald-50 text-emerald-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-emerald-700' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{t[item.id]}</span>
              </span>
              {item.id === 'inbox' && unreadCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-emerald-700 font-semibold">
                  {unreadCount}
                </span>
              )}
              {item.id === 'orders' && pendingOrdersCount > 0 && (
                <span className="text-xs font-mono tabular-nums text-amber-700 font-semibold">
                  {pendingOrdersCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-4 pb-safe space-y-3 shrink-0">
        <div className="text-xs text-slate-500">
          <p className="font-medium text-slate-800 truncate">{businessName}</p>
          <p className="mt-0.5 truncate">
            {roleLabel || t.owner} · {userEmail}
          </p>
        </div>

        <div className="space-y-2">
          {canExport && (
            <button
              type="button"
              onClick={() => {
                onExportConfig();
                onCloseMobile();
              }}
              className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              {t.exportJson}
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t.signOut}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-64">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="fixed inset-y-0 left-0 w-72 max-w-[85vw] z-10 shadow-xl">
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
