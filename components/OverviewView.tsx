'use client';

import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Bot,
  CheckCircle2,
  ChevronRight,
  Circle,
  MessageSquare,
  Pause,
  Play,
  SlidersHorizontal,
  UserCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { mergeAutomationConfig } from '@/lib/automation';
import { UI_STRINGS, type UiLang } from '@/lib/i18n';
import type {
  AgentConfig,
  ConversationThread,
  DashboardTab,
  ServerReadiness,
} from '@/lib/types';

interface OverviewViewProps {
  config: AgentConfig;
  conversations: ConversationThread[];
  readiness: ServerReadiness | null;
  catalogCount?: number;
  catalogSourcesCount?: number;
  ordersCount?: number;
  pendingOrdersCount?: number;
  storesCount?: number;
  uiLang?: UiLang;
  onNavigate: (tab: DashboardTab) => void;
  onOpenThread: (threadId: string) => void;
  onToggleAutoReply?: () => void;
}

type ThreadFilter = 'all' | 'open' | 'human' | 'resolved';

function formatOverviewTimestamp(iso?: string, fallback?: string): string {
  if (!iso) return fallback || '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback || '';
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function OverviewView({
  config,
  conversations,
  readiness,
  catalogCount = 0,
  catalogSourcesCount = 0,
  ordersCount = 0,
  pendingOrdersCount = 0,
  storesCount = 1,
  uiLang = 'en',
  onNavigate,
  onOpenThread,
  onToggleAutoReply,
}: OverviewViewProps) {
  const t = UI_STRINGS[uiLang].overview;
  const isBn = uiLang === 'bn';
  const [threadFilter, setThreadFilter] = useState<ThreadFilter>('all');

  const automation = mergeAutomationConfig(config.automation);
  const activeRulesCount = automation.keywordRules.filter((r) => r.enabled).length;
  const activeKbCount = config.knowledgeBase.filter((item) => item.enabled).length;
  const effectiveSheetSourcesCount =
    catalogSourcesCount > 0 ? catalogSourcesCount : catalogCount > 0 ? 1 : 0;
  const totalGroundedCount = activeKbCount + catalogCount;

  const aiThreads = conversations.filter((c) => c.aiEnabled).length;
  const humanThreads = conversations.filter((c) => !c.aiEnabled).length;
  const openThreads = conversations.filter((c) => c.status === 'open').length;
  const unreadTotal = conversations.reduce((acc, c) => acc + c.unreadCount, 0);

  const avgLatencySamples = conversations.flatMap((c) =>
    c.messages
      .filter((m) => typeof m.latencyMs === 'number')
      .map((m) => m.latencyMs as number)
  );
  const avgLatencyMs =
    avgLatencySamples.length > 0
      ? Math.round(
          avgLatencySamples.reduce((acc, v) => acc + v, 0) /
            avgLatencySamples.length
        )
      : 0;

  const whatsappLive = Boolean(
    readiness?.whatsappTokenConfigured &&
      readiness?.phoneNumberIdConfigured &&
      readiness?.verifyTokenConfigured
  );

  const checklist = [
    {
      label: isBn
        ? 'ব্র্যান্ড ও এজেন্ট নির্দেশনা সেট করুন'
        : 'Customize brand & agent identity',
      detail: `${config.agentName} · ${config.businessName} · ${
        storesCount > 1
          ? isBn
            ? `${storesCount}টি স্টোর`
            : `${storesCount} stores`
          : config.businessHours || '24/7'
      }`,
      done: Boolean(
        config.agentName && config.businessName && config.systemInstructions
      ),
      actionLabel: isBn ? 'স্টুডিও' : 'Edit studio',
      tab: 'agent' as DashboardTab,
    },
    {
      label: isBn
        ? 'অটোমেশন ও অর্ডার কালেকশন রুল'
        : 'Automation rules & order intake',
      detail: isBn
        ? `${activeRulesCount}টি কীওয়ার্ড রুল · ${
            automation.orderCaptureEnabled ? 'অর্ডার ফ্লো চালু' : 'অর্ডার ফ্লো বন্ধ'
          } · ${automation.handoffEnabled ? 'হ্যান্ডঅফ চালু' : 'হ্যান্ডঅফ বন্ধ'}`
        : `${activeRulesCount} keyword rules · ${
            automation.orderCaptureEnabled ? 'Order intake ON' : 'Order intake OFF'
          } · ${automation.handoffEnabled ? 'Handoff ON' : 'Handoff OFF'}`,
      done: activeRulesCount > 0 || automation.orderCaptureEnabled,
      actionLabel: isBn ? 'অটোমেশন' : 'Automate',
      tab: 'agent' as DashboardTab,
    },
    {
      label: isBn
        ? 'FAQ, PDF ও এক্সেল/গুগল শিট ডাটা যুক্ত করুন'
        : 'Add FAQ, PDF & Excel/Google Sheet data',
      detail: isBn
        ? `${activeKbCount}টি নলেজ এন্ট্রি · ${effectiveSheetSourcesCount}টি ডাটা শিট সোর্স`
        : `${activeKbCount} FAQ/PDF entries · ${effectiveSheetSourcesCount} sheet sources`,
      done: totalGroundedCount > 0 || effectiveSheetSourcesCount > 0,
      actionLabel: isBn ? 'নলেজ হাব' : 'Manage hub',
      tab: 'knowledge' as DashboardTab,
    },
    {
      label: isBn ? 'AI রিপ্লাই ইঞ্জিন যাচাই' : 'Verify AI response engine',
      detail: readiness?.geminiConfigured
        ? isBn
          ? 'Gemini সার্ভারে সংযুক্ত আছে'
          : 'Gemini connected in server environment'
        : isBn
        ? 'সার্ভারে GEMINI_API_KEY অথবা Router Mesh যুক্ত করুন'
        : 'Configure server Gemini key or Router Mesh',
      done: Boolean(readiness?.geminiConfigured),
      actionLabel: isBn ? 'সিমুলেটর' : 'Test live',
      tab: 'simulator' as DashboardTab,
    },
    {
      label: isBn
        ? 'WhatsApp Business Cloud API সংযোগ'
        : 'Connect WhatsApp Business Cloud API',
      detail: whatsappLive
        ? isBn
          ? `Cloud API ${readiness?.apiVersion || 'v21.0'} লাইভ আছে`
          : `Cloud API ${readiness?.apiVersion || 'v21.0'} connected`
        : isBn
        ? 'ওয়েবহুক প্রস্তুত — Meta তথ্য যুক্ত করুন'
        : 'Webhook ready — add Meta credentials in Connect',
      done: whatsappLive,
      actionLabel: isBn ? 'সেটআপ' : 'Connect',
      tab: 'connect' as DashboardTab,
    },
  ];

  const completedSteps = checklist.filter((item) => item.done).length;

  const filteredConversations = useMemo(() => {
    switch (threadFilter) {
      case 'open':
        return conversations.filter((c) => c.status === 'open');
      case 'human':
        return conversations.filter((c) => !c.aiEnabled);
      case 'resolved':
        return conversations.filter((c) => c.status === 'resolved');
      default:
        return conversations;
    }
  }, [conversations, threadFilter]);

  const filterTabs: Array<{
    id: ThreadFilter;
    en: string;
    bn: string;
    count: number;
  }> = [
    { id: 'all', en: 'All', bn: 'সবগুলো', count: conversations.length },
    { id: 'open', en: 'Open', bn: 'চলমান', count: openThreads },
    { id: 'human', en: 'Human', bn: 'হিউম্যান', count: humanThreads },
    {
      id: 'resolved',
      en: 'Resolved',
      bn: 'সমাধান',
      count: conversations.length - openThreads,
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8 max-w-6xl">
      {/* Focused Workspace Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-medium text-slate-500">
            <span>{config.businessName}</span>
            <span aria-hidden="true"> · </span>
            <span
              className={
                config.autoReplyEnabled ? 'text-emerald-700' : 'text-amber-700'
              }
            >
              {config.autoReplyEnabled
                ? isBn
                  ? 'অটো-রিপ্লাই চালু'
                  : 'Auto-reply enabled'
                : isBn
                ? 'অটো-রিপ্লাই পজ'
                : 'Auto-reply paused'}
            </span>
            <span aria-hidden="true"> · </span>
            <span className="tabular-nums">
              {activeRulesCount} {isBn ? 'টি অটোমেশন রুল' : 'automation rules'}
            </span>
          </p>
          <h1
            className="mt-1.5 text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            {config.agentName} WhatsApp Workspace
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-600 leading-relaxed">
            {t.workspaceSubtitle}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
          {onToggleAutoReply && (
            <button
              type="button"
              onClick={onToggleAutoReply}
              className={`min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                config.autoReplyEnabled
                  ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  : 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
              }`}
            >
              {config.autoReplyEnabled ? (
                <Pause className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Play className="h-3.5 w-3.5 text-amber-700" />
              )}
              {config.autoReplyEnabled
                ? isBn
                  ? 'অটো-রিপ্লাই পজ'
                  : 'Pause auto-reply'
                : isBn
                ? 'অটো-রিপ্লাই চালু'
                : 'Resume auto-reply'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="h-4 w-4" />
            {t.openSimulator}
          </button>
        </div>
      </div>

      {/* Interactive 4-Column Operational Metric Strip (Hairline Dividers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => onNavigate('inbox')}
          className="text-left p-4 sm:p-5 border-b lg:border-b-0 border-r border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 truncate">{t.openConversations}</p>
          <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {openThreads}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
            {unreadTotal > 0
              ? isBn
                ? `${unreadTotal} অপঠিত · ${conversations.length} মোট`
                : `${unreadTotal} unread · ${conversations.length} total`
              : `${conversations.length} ${t.totalThreads}`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="text-left p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 truncate">
            {isBn ? 'প্রাপ্ত অর্ডারসমূহ' : 'Captured orders'}
          </p>
          <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {ordersCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
            {isBn
              ? `${pendingOrdersCount} পেন্ডিং · ${aiThreads}/${conversations.length} AI চ্যাট`
              : `${pendingOrdersCount} pending · ${aiThreads}/${conversations.length} AI threads`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('knowledge')}
          className="text-left p-4 sm:p-5 border-r border-slate-200 hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 truncate">
            {isBn ? 'নলেজ ও শিট ডেটা' : 'Knowledge & sheets'}
          </p>
          <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {activeKbCount + effectiveSheetSourcesCount}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 tabular-nums truncate">
            {isBn
              ? `${activeKbCount} FAQ · ${effectiveSheetSourcesCount} শিট সোর্স`
              : `${activeKbCount} FAQ · ${effectiveSheetSourcesCount} sheet sources`}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate(readiness?.geminiConfigured ? 'simulator' : 'connect')}
          className="text-left p-4 sm:p-5 hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <p className="text-xs text-slate-500 truncate">{t.avgReplyTime}</p>
          <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {avgLatencyMs > 0 ? `${avgLatencyMs}ms` : '—'}
          </p>
          <p className="mt-1 text-[11px] sm:text-xs text-slate-500 truncate">
            {readiness?.geminiConfigured
              ? isBn
                ? `${activeRulesCount} রুল · AI সক্রিয়`
                : `${activeRulesCount} rules · AI connected`
              : t.basedOnLogs}
          </p>
        </button>
      </div>

      {/* Core 2-Column Workspace Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
        {/* Deployment & Automation Readiness */}
        <section className="lg:col-span-2 rounded-xl border border-slate-200 bg-white flex flex-col">
          <div className="flex items-center justify-between gap-4 px-4 sm:px-5 py-4 border-b border-slate-200">
            <div className="min-w-0">
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {t.deploymentReadiness}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {completedSteps} / {checklist.length}{' '}
                {isBn ? 'টি ধাপ প্রস্তুত' : 'steps configured'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('connect')}
              className="min-h-[40px] inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.connectGuide}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="divide-y divide-slate-100 flex-1">
            {checklist.map((step) => (
              <button
                key={step.label}
                type="button"
                onClick={() => onNavigate(step.tab)}
                className="w-full text-left min-h-[58px] flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 hover:bg-slate-50/70 transition-colors cursor-pointer"
              >
                <div className="flex items-start gap-3 min-w-0">
                  {step.done ? (
                    <CheckCircle2 className="h-4.5 w-4.5 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <Circle className="h-4.5 w-4.5 text-slate-300 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {step.label}
                    </p>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {step.detail}
                    </p>
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
                  {step.actionLabel}
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                </span>
              </button>
            ))}
          </div>

          {/* Grounding & Automation Footer Summary */}
          <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 bg-slate-50/60 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              {isBn ? 'অর্ডার ফ্লো:' : 'Order intake:'}{' '}
              <strong className="font-medium text-slate-900">
                {automation.orderCaptureEnabled
                  ? automation.orderRequiredFields.join(', ') || 'Enabled'
                  : isBn
                  ? 'বন্ধ'
                  : 'Off'}
              </strong>
            </span>
            <button
              type="button"
              onClick={() => onNavigate('agent')}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap cursor-pointer"
            >
              {isBn ? 'অটোমেশন পরিবর্তন করুন →' : 'Configure automation →'}
            </button>
          </div>
        </section>

        {/* Active Store & Channel Profile */}
        <section className="rounded-xl border border-slate-200 bg-white flex flex-col">
          <div className="px-4 sm:px-5 py-4 border-b border-slate-200">
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t.activeConfig}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {t.whiteLabelProfile}
            </p>
          </div>

          <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-5">
            <dl className="divide-y divide-slate-100 text-sm">
              <div className="py-2.5 first:pt-0 flex items-center justify-between gap-3">
                <dt className="text-slate-500">{isBn ? 'ব্র্যান্ড' : 'Brand'}</dt>
                <dd className="font-medium text-slate-900 truncate">
                  {config.brandName}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">{isBn ? 'এজেন্ট' : 'Agent'}</dt>
                <dd className="font-medium text-slate-900 truncate">
                  {config.agentName}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">
                  {isBn ? 'টোন ও ভাষা' : 'Tone & language'}
                </dt>
                <dd className="font-medium text-slate-900 capitalize truncate">
                  {config.tone} ·{' '}
                  {config.replyLanguage === 'auto'
                    ? isBn
                      ? 'অটো'
                      : 'Auto'
                    : config.replyLanguage}
                </dd>
              </div>
              <div className="py-2.5 flex items-center justify-between gap-3">
                <dt className="text-slate-500">
                  {isBn ? 'হোয়াটসঅ্যাপ' : 'WhatsApp'}
                </dt>
                <dd className="font-mono text-xs text-slate-800 tabular-nums truncate">
                  {config.whatsappDisplayNumber || '—'}
                </dd>
              </div>
              <div className="py-2.5 last:pb-0 flex items-center justify-between gap-3">
                <dt className="text-slate-500">
                  {isBn ? 'Cloud API' : 'Cloud API'}
                </dt>
                <dd
                  className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                    whatsappLive ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {whatsappLive ? (
                    <>
                      <Wifi className="h-3.5 w-3.5 shrink-0" />
                      <span>{isBn ? 'সংযুক্ত' : 'Live'}</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3.5 w-3.5 shrink-0" />
                      <span>{isBn ? 'সিমুলেশন মোড' : 'Sandbox only'}</span>
                    </>
                  )}
                </dd>
              </div>
            </dl>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onNavigate('agent')}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                {t.customize}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {t.trainFaq}
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Conversations with Interactive Filter Controls */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 sm:px-5 py-4 border-b border-slate-200">
          <div className="min-w-0">
            <h2
              className="text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {t.recentConversations}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {isBn
                ? 'AI অটো-রিপ্লাই ও হিউম্যান হ্যান্ডঅফ থ্রেডসমূহ'
                : 'Live threads across AI auto-reply and human specialist handoff'}
            </p>
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-3">
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 overflow-x-auto">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setThreadFilter(tab.id)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    threadFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn ? tab.bn : tab.en} ({tab.count})
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inbox')}
              className="min-h-[38px] text-xs font-medium text-emerald-700 hover:text-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.viewAll}
            </button>
          </div>
        </div>

        {filteredConversations.length === 0 ? (
          <div className="px-5 py-10 text-center space-y-3">
            <p className="text-sm text-slate-600">
              {conversations.length === 0
                ? isBn
                  ? 'এখনো কোনো রিয়েল হোয়াটসঅ্যাপ মেসেজ আসেনি। Meta Business API সংযুক্ত হলে কাস্টমারের নাম ও মেসেজ এখানে দেখা যাবে।'
                  : 'No live WhatsApp conversations yet. Connect Meta Business API to see incoming customer chats here.'
                : isBn
                ? 'এই ফিল্টারে কোনো কথোপকথন পাওয়া যায়নি।'
                : 'No conversations match this filter.'}
            </p>
            <div className="flex items-center justify-center gap-2">
              {conversations.length === 0 ? (
                <button
                  type="button"
                  onClick={() => onNavigate('connect')}
                  className="min-h-[40px] rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'Meta API সেটআপ' : 'Setup Meta API'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setThreadFilter('all')}
                  className="min-h-[40px] rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'সবগুলো দেখুন' : 'Show all threads'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="min-h-[40px] rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
              >
                {t.openSimulator}
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Tap Rows */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredConversations.map((thread) => {
                const lastMsg = thread.messages[thread.messages.length - 1];
                const displayTime = thread.lastMessageIso
                  ? new Date(thread.lastMessageIso).toLocaleString([], {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : thread.lastMessageAt;
                return (
                  <button
                    key={thread.id}
                    type="button"
                    onClick={() => onOpenThread(thread.id)}
                    className="w-full text-left min-h-[64px] px-4 py-3.5 hover:bg-slate-50 active:bg-slate-100 transition-colors cursor-pointer space-y-1"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {thread.customerName}
                        {thread.unreadCount > 0 && (
                          <span className="ml-2 text-xs font-mono text-emerald-700">
                            · {thread.unreadCount} new
                          </span>
                        )}
                      </span>
                      <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
                        {displayTime}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 truncate">
                      {lastMsg ? lastMsg.text : 'No messages yet'}
                    </p>
                    <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                      {thread.phoneNumber} · {thread.aiEnabled ? 'AI' : 'Human'} ·{' '}
                      <span className="capitalize">{thread.status}</span>
                    </p>
                  </button>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                    <th className="py-2.5 px-5">
                      {isBn ? 'কাস্টমার' : 'Customer'}
                    </th>
                    <th className="py-2.5 px-5">
                      {isBn ? 'সর্বশেষ মেসেজ' : 'Last message'}
                    </th>
                    <th className="py-2.5 px-5">
                      {isBn ? 'পরিচালনা' : 'Handling'}
                    </th>
                    <th className="py-2.5 px-5 text-right">
                      {isBn ? 'সময়' : 'Updated'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredConversations.map((thread) => {
                    const lastMsg = thread.messages[thread.messages.length - 1];
                    const displayTime = thread.lastMessageIso
                      ? new Date(thread.lastMessageIso).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : thread.lastMessageAt;
                    return (
                      <tr
                        key={thread.id}
                        onClick={() => onOpenThread(thread.id)}
                        className="hover:bg-slate-50 cursor-pointer transition-colors"
                      >
                        <td className="py-3 px-5 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {thread.customerName}
                            {thread.unreadCount > 0 && (
                              <span className="ml-2 text-xs font-mono text-emerald-700 tabular-nums">
                                · {thread.unreadCount} unread
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 font-mono tabular-nums">
                            {thread.phoneNumber}
                          </div>
                        </td>
                        <td className="py-3 px-5 max-w-md">
                          <p className="text-slate-600 truncate">
                            {lastMsg ? lastMsg.text : 'No messages yet'}
                          </p>
                        </td>
                        <td className="py-3 px-5 whitespace-nowrap text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            {thread.aiEnabled ? (
                              <Bot className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                            )}
                            <span>
                              {thread.aiEnabled
                                ? isBn
                                  ? 'AI অটো-রিপ্লাই'
                                  : 'AI auto-reply'
                                : isBn
                                ? 'হিউম্যান সাপোর্ট'
                                : 'Human handoff'}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="capitalize">{thread.status}</span>
                          </span>
                        </td>
                        <td className="py-3 px-5 whitespace-nowrap text-right text-xs text-slate-500 font-mono tabular-nums">
                          {displayTime}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
