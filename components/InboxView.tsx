'use client';

import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Bot,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Copy,
  Inbox,
  MessageSquare,
  Phone,
  Search,
  Send,
  ShoppingBag,
  UserCheck,
  X,
} from 'lucide-react';
import type { UiLang } from '@/lib/i18n';
import type { ChatMessage, ConversationThread } from '@/lib/types';

interface InboxViewProps {
  conversations: ConversationThread[];
  selectedThreadId: string | null;
  uiLang?: UiLang;
  onSelectThread: (threadId: string) => void;
  onToggleAi: (threadId: string) => void;
  onToggleResolved: (threadId: string) => void;
  onSendHumanReply: (threadId: string, text: string) => void;
  onNavigateConnect?: () => void;
}

type InboxFilter = 'all' | 'unread' | 'ai' | 'human' | 'resolved';

const QUICK_REPLIES_EN = [
  'Hello! Checking your order status right now.',
  'Yes, this item is currently in stock.',
  'Please share your full delivery address and phone number.',
];

const QUICK_REPLIES_BN = [
  'জি, আপনার অর্ডারটি এখনই চেক করে জানাচ্ছি।',
  'হ্যাঁ, এই প্রোডাক্টটি বর্তমানে স্টকে আছে।',
  'অর্ডার কনফার্ম করতে আপনার নাম, ঠিকানা ও ফোন নম্বর দিন।',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatThreadTimeLabel(iso?: string, fallback?: string): string {
  if (!iso) return fallback || '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return fallback || '';
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  if (sameDay) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatFullDateTime(iso?: string, fallback?: string): string {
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

interface ThreadRowProps {
  thread: ConversationThread;
  isSelected: boolean;
  isBn: boolean;
  onSelect: (threadId: string) => void;
}

const ThreadRow = memo(function ThreadRow({
  thread,
  isSelected,
  isBn,
  onSelect,
}: ThreadRowProps) {
  const lastMsg = thread.messages[thread.messages.length - 1];
  const hasUnread = thread.unreadCount > 0;
  const initials = getInitials(thread.customerName);
  const displayTime = formatThreadTimeLabel(
    thread.lastMessageIso || lastMsg?.sentAt,
    thread.lastMessageAt
  );

  return (
    <button
      type="button"
      onClick={() => onSelect(thread.id)}
      className={`w-full text-left px-4 py-3 transition-colors duration-150 cursor-pointer flex items-start gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-600 ${
        isSelected ? 'bg-emerald-50/80' : 'bg-white hover:bg-slate-50'
      }`}
    >
      <div
        className={`h-9 w-9 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 mt-0.5 ${
          isSelected
            ? 'bg-emerald-700 text-white'
            : hasUnread
            ? 'bg-emerald-100 text-emerald-900'
            : 'bg-slate-100 text-slate-700'
        }`}
      >
        {initials}
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span
            className={`text-sm truncate ${
              hasUnread ? 'font-semibold text-slate-950' : 'font-medium text-slate-900'
            }`}
          >
            {thread.customerName}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 shrink-0">
            {displayTime}
          </span>
        </div>

        <p className="text-[11px] font-mono tabular-nums text-slate-500 truncate mt-0.5">
          {thread.phoneNumber}
        </p>

        <p
          className={`mt-1 text-xs truncate ${
            hasUnread ? 'text-slate-800 font-medium' : 'text-slate-500'
          }`}
        >
          {lastMsg
            ? `${lastMsg.role === 'user' ? '' : isBn ? 'আপনি: ' : 'You: '}${lastMsg.text}`
            : isBn
            ? 'কোনো মেসেজ নেই'
            : 'No messages yet'}
        </p>

        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-slate-500">
          <span className="truncate">
            <span className={thread.aiEnabled ? 'text-emerald-700 font-medium' : 'text-slate-700 font-medium'}>
              {thread.aiEnabled
                ? isBn
                  ? 'AI অটো'
                  : 'AI active'
                : isBn
                ? 'ম্যানুয়াল'
                : 'Human mode'}
            </span>
            <span aria-hidden="true"> · </span>
            <span>
              {thread.status === 'resolved'
                ? isBn
                  ? 'সমাধানকৃত'
                  : 'Resolved'
                : isBn
                ? 'চলমান'
                : 'Open'}
            </span>
          </span>

          {hasUnread && (
            <span className="font-mono font-semibold text-emerald-700 tabular-nums shrink-0">
              {thread.unreadCount} {isBn ? 'নতুন' : 'new'}
            </span>
          )}
        </div>
      </div>
    </button>
  );
});

interface MessageBubbleProps {
  msg: ChatMessage;
  customerName: string;
  isBn: boolean;
}

const MessageBubble = memo(function MessageBubble({
  msg,
  customerName,
  isBn,
}: MessageBubbleProps) {
  const isCustomer = msg.role === 'user';
  const bubbleTime = formatFullDateTime(msg.sentAt, msg.timestamp);
  const senderLabel = isCustomer
    ? msg.senderName || customerName
    : msg.role === 'human'
    ? isBn
      ? 'আপনি (ম্যানুয়াল রিপ্লাই)'
      : 'You (Human reply)'
    : isBn
    ? 'AI এজেন্ট'
    : 'AI Agent';

  return (
    <div
      className={`flex ${isCustomer ? 'justify-start' : 'justify-end'}`}
      style={{ contentVisibility: 'auto', containIntrinsicSize: '0 76px' }}
    >
      <div
        className={`max-w-[84%] sm:max-w-[74%] rounded-xl px-3.5 py-2.5 border ${
          isCustomer
            ? 'bg-white border-slate-200 text-slate-900 rounded-tl-xs'
            : msg.role === 'human'
            ? 'bg-slate-900 border-slate-900 text-white rounded-tr-xs'
            : 'bg-emerald-700 border-emerald-700 text-white rounded-tr-xs'
        }`}
      >
        <div
          className={`flex items-center justify-between gap-2 text-[11px] font-medium mb-1 ${
            isCustomer ? 'text-slate-500' : 'text-white/80'
          }`}
        >
          <span className="truncate">{senderLabel}</span>
          {msg.messageType && msg.messageType !== 'text' && (
            <span className="uppercase font-mono text-[10px] opacity-80 shrink-0">
              {msg.messageType}
            </span>
          )}
        </div>

        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
          {msg.text}
        </p>

        {msg.attachments && msg.attachments.length > 0 && (
          <div className="mt-2.5 grid gap-2">
            {msg.attachments.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-slate-900"
              >
                {item.imageUrl ? (
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-md object-cover border border-slate-200 shrink-0"
                  />
                ) : (
                  <div className="h-10 w-10 rounded-md bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                    <ShoppingBag className="h-4 w-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{item.title}</p>
                  {item.price && (
                    <p className="text-[11px] font-mono tabular-nums text-emerald-700">
                      {item.price}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <div
          className={`mt-1.5 flex items-center justify-end gap-1 text-[11px] font-mono tabular-nums ${
            isCustomer ? 'text-slate-400' : 'text-white/75'
          }`}
        >
          {typeof msg.latencyMs === 'number' && <span>{msg.latencyMs}ms ·</span>}
          <span>{bubbleTime}</span>
          {!isCustomer && (
            <>
              {msg.deliveryStatus === 'failed' ? (
                <AlertCircle className="h-3.5 w-3.5 text-red-300" />
              ) : msg.deliveryStatus === 'read' ? (
                <CheckCheck className="h-3.5 w-3.5 text-sky-300" />
              ) : msg.deliveryStatus === 'delivered' ? (
                <CheckCheck className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-3.5 w-3.5" />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
});

export default function InboxView({
  conversations,
  selectedThreadId,
  uiLang = 'en',
  onSelectThread,
  onToggleAi,
  onToggleResolved,
  onSendHumanReply,
  onNavigateConnect,
}: InboxViewProps) {
  const isBn = uiLang === 'bn';
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [filter, setFilter] = useState<InboxFilter>('all');
  const [replyDraft, setReplyDraft] = useState('');
  const [mobileDetailOpen, setMobileDetailOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const replyInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    let unreadThreads = 0;
    let openThreads = 0;
    let aiThreads = 0;
    let humanThreads = 0;
    let resolvedThreads = 0;

    for (const c of conversations) {
      if (c.unreadCount > 0) unreadThreads += 1;
      if (c.status === 'open') openThreads += 1;
      if (c.status === 'resolved') resolvedThreads += 1;
      if (c.aiEnabled) aiThreads += 1;
      else humanThreads += 1;
    }

    return {
      all: conversations.length,
      unread: unreadThreads,
      open: openThreads,
      ai: aiThreads,
      human: humanThreads,
      resolved: resolvedThreads,
    };
  }, [conversations]);

  const filtered = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    return conversations.filter((thread) => {
      if (filter === 'unread' && thread.unreadCount === 0) return false;
      if (filter === 'ai' && !thread.aiEnabled) return false;
      if (filter === 'human' && thread.aiEnabled) return false;
      if (filter === 'resolved' && thread.status !== 'resolved') return false;
      if (!q) return true;
      return (
        thread.customerName.toLowerCase().includes(q) ||
        thread.phoneNumber.toLowerCase().includes(q) ||
        (thread.waId && thread.waId.toLowerCase().includes(q)) ||
        thread.messages.some((m) => m.text.toLowerCase().includes(q))
      );
    });
  }, [conversations, filter, deferredSearch]);

  const activeThread = useMemo(() => {
    return (
      conversations.find((c) => c.id === selectedThreadId) ?? filtered[0] ?? null
    );
  }, [conversations, selectedThreadId, filtered]);

  const activeMessageCount = activeThread?.messages.length ?? 0;
  useEffect(() => {
    if (!activeThread) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.id, activeMessageCount]);

  function handleSelect(threadId: string) {
    onSelectThread(threadId);
    setMobileDetailOpen(true);
  }

  function handleSendReply(e: React.FormEvent) {
    e.preventDefault();
    const cleaned = replyDraft.trim();
    if (!activeThread || !cleaned) return;
    onSendHumanReply(activeThread.id, cleaned);
    setReplyDraft('');
    replyInputRef.current?.focus();
  }

  function handleCopyPhone(phone: string) {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(phone).then(() => {
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    });
  }

  const quickReplies = isBn ? QUICK_REPLIES_BN : QUICK_REPLIES_EN;

  const filterTabs: Array<{ id: InboxFilter; label: string; count: number }> = [
    { id: 'all', label: isBn ? 'সব' : 'All', count: counts.all },
    { id: 'unread', label: isBn ? 'অপঠিত' : 'Unread', count: counts.unread },
    { id: 'ai', label: isBn ? 'AI' : 'AI', count: counts.ai },
    { id: 'human', label: isBn ? 'ম্যানুয়াল' : 'Human', count: counts.human },
    { id: 'resolved', label: isBn ? 'সমাধান' : 'Resolved', count: counts.resolved },
  ];

  const activeCustomerLastTime = activeThread
    ? formatFullDateTime(
        activeThread.lastCustomerMessageIso || activeThread.lastMessageIso,
        activeThread.lastMessageAt
      )
    : '';

  return (
    <div className="space-y-3 sm:space-y-4">
      <div className="flex flex-col gap-1.5 sm:gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isBn ? 'লাইভ হোয়াটসঅ্যাপ ইনবক্স' : 'Live WhatsApp Inbox'}
          </h1>
          <p className="mt-1 text-sm text-slate-600 hidden sm:block">
            {isBn
              ? 'Meta Business API থেকে আসা কাস্টমারের আসল নাম, নম্বর ও মেসেজের সময় এখানে দেখা যাবে।'
              : 'Real customer profiles, WhatsApp numbers, and exact message timestamps from Meta Business API.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums shrink-0">
          <span>
            {counts.open} {isBn ? 'চলমান' : 'open'}
          </span>
          <span aria-hidden="true">·</span>
          <span className={counts.unread > 0 ? 'text-emerald-700 font-medium' : ''}>
            {counts.unread} {isBn ? 'অপঠিত' : 'unread'}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {counts.ai} {isBn ? 'AI চালু' : 'AI active'}
          </span>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100dvh-14.5rem)] min-h-[430px] lg:h-[calc(100vh-13.5rem)] lg:min-h-[540px] max-h-[820px]">
        <div
          className={`lg:col-span-4 border-slate-200 lg:border-r flex-col min-h-0 ${
            mobileDetailOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3.5 border-b border-slate-200 space-y-2.5 shrink-0 bg-white">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape' && search) setSearch('');
                }}
                placeholder={
                  isBn
                    ? 'নাম, নম্বর বা মেসেজ খুঁজুন...'
                    : 'Search name, phone, message...'
                }
                className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 py-2 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 overflow-x-auto waflow-scroll">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`flex-1 min-w-fit rounded-md px-2 py-1.5 text-[11px] font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 flex items-center justify-center gap-1 ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="font-mono tabular-nums text-[10px] opacity-70">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain waflow-scroll divide-y divide-slate-100 min-h-0">
            {filtered.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                <Inbox className="h-7 w-7 text-slate-300" />
                <p className="text-xs font-medium text-slate-700">
                  {conversations.length === 0
                    ? isBn
                      ? 'এখনো কোনো আসল হোয়াটসঅ্যাপ মেসেজ আসেনি'
                      : 'No live WhatsApp messages yet'
                    : isBn
                    ? 'কোনো কথোপকথন পাওয়া যায়নি'
                    : 'No matching conversations'}
                </p>
                {conversations.length === 0 && (
                  <p className="text-[11px] text-slate-500 max-w-xs leading-relaxed">
                    {isBn
                      ? 'Meta WhatsApp Business API সংযুক্ত থাকলে কাস্টমারের নাম, নম্বর ও আসল সময় সহ মেসেজ সরাসরি এখানে জমা হবে।'
                      : 'Once Meta WhatsApp Business API is connected, real customer profiles, numbers, and timestamps appear here automatically.'}
                  </p>
                )}
                {(search || filter !== 'all') && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setFilter('all');
                    }}
                    className="text-xs font-medium text-emerald-700 hover:underline cursor-pointer"
                  >
                    {isBn ? 'ফিল্টার রিসেট করুন' : 'Reset filters'}
                  </button>
                )}
              </div>
            ) : (
              filtered.map((thread) => (
                <ThreadRow
                  key={thread.id}
                  thread={thread}
                  isSelected={activeThread?.id === thread.id}
                  isBn={isBn}
                  onSelect={handleSelect}
                />
              ))
            )}
          </div>
        </div>

        <div
          className={`lg:col-span-8 flex-col min-h-0 bg-slate-50/70 ${
            mobileDetailOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeThread ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
              <MessageSquare className="h-8 w-8 text-slate-300" />
              <div className="space-y-1 max-w-sm">
                <p className="text-sm font-medium text-slate-800">
                  {conversations.length === 0
                    ? isBn
                      ? 'ইনবক্স খালি আছে — Meta Business API সংযুক্ত করুন'
                      : 'Inbox is ready for real WhatsApp messages'
                    : isBn
                    ? 'মেসেজ দেখতে বাম পাশ থেকে একটি চ্যাট সিলেক্ট করুন'
                    : 'Select a conversation to inspect messages'}
                </p>
                {conversations.length === 0 && (
                  <p className="text-xs text-slate-500 leading-relaxed">
                    {isBn
                      ? 'কানেক্ট ও এক্সপোর্ট পেজ থেকে আপনার WhatsApp Access Token, Phone Number ID এবং Webhook URL সেট করুন।'
                      : 'Configure your Access Token, Phone Number ID, and Webhook URL in Connect & Export to receive real customer messages.'}
                  </p>
                )}
              </div>
              {conversations.length === 0 && onNavigateConnect && (
                <button
                  type="button"
                  onClick={onNavigateConnect}
                  className="min-h-[40px] rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer"
                >
                  {isBn
                    ? 'Meta Business API সংযুক্ত করুন'
                    : 'Connect Meta Business API'}
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-slate-200 bg-white shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileDetailOpen(false)}
                    aria-label={isBn ? 'তালিকায় ফিরুন' : 'Back to threads'}
                    className="lg:hidden rounded-lg border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  <div className="h-9 w-9 rounded-full bg-slate-100 text-slate-700 font-semibold text-xs flex items-center justify-center shrink-0">
                    {getInitials(activeThread.customerName)}
                  </div>

                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {activeThread.customerName}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 font-mono tabular-nums">
                      <span className="inline-flex items-center gap-1 truncate">
                        <Phone className="h-3 w-3 text-slate-400 shrink-0" />
                        <span>{activeThread.phoneNumber}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyPhone(activeThread.phoneNumber)}
                        aria-label="Copy phone number"
                        className="text-slate-400 hover:text-slate-700 cursor-pointer p-0.5"
                      >
                        {copiedPhone ? (
                          <Check className="h-3 w-3 text-emerald-600" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
                      {activeThread.businessPhoneDisplay && (
                        <span className="text-[11px] text-slate-400 truncate">
                          → {activeThread.businessPhoneDisplay}
                        </span>
                      )}
                      {activeCustomerLastTime && (
                        <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>{activeCustomerLastTime}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleAi(activeThread.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                      activeThread.aiEnabled
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {activeThread.aiEnabled ? (
                      <>
                        <Bot className="h-3.5 w-3.5" />
                        <span>{isBn ? 'AI চালু' : 'AI On'}</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="h-3.5 w-3.5" />
                        <span>{isBn ? 'ম্যানুয়াল মোড' : 'Human Mode'}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleResolved(activeThread.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0 ${
                      activeThread.status === 'resolved'
                        ? 'border-slate-900 bg-slate-900 text-white hover:bg-slate-800'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {activeThread.status === 'resolved'
                        ? isBn
                          ? 'পুনরায় খুলুন'
                          : 'Reopen'
                        : isBn
                        ? 'সমাধান হয়েছে'
                        : 'Resolve'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto overscroll-contain waflow-scroll px-4 sm:px-5 py-4 space-y-3 min-h-0">
                <div className="flex justify-center">
                  <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {activeThread.messages.length}{' '}
                    {isBn ? 'টি মেসেজ' : 'messages'} ·{' '}
                    {activeThread.aiEnabled
                      ? isBn
                        ? 'অটো রিপ্লাই সক্রিয়'
                        : 'Auto-reply enabled'
                      : isBn
                      ? 'ম্যানুয়াল হ্যান্ডঅফ সক্রিয়'
                      : 'Human takeover active'}
                  </span>
                </div>

                {activeThread.messages.map((msg) => (
                  <MessageBubble
                    key={msg.id}
                    msg={msg}
                    customerName={activeThread.customerName}
                    isBn={isBn}
                  />
                ))}
                <div ref={messagesEndRef} />
              </div>

              <div className="border-t border-slate-200 bg-white shrink-0">
                <div className="flex items-center gap-1.5 px-3 pt-2.5 overflow-x-auto waflow-scroll">
                  {quickReplies.map((snippet) => (
                    <button
                      key={snippet}
                      type="button"
                      onClick={() => {
                        setReplyDraft(snippet);
                        replyInputRef.current?.focus();
                      }}
                      className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {snippet}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={handleSendReply}
                  className="flex items-center gap-2 p-2.5 sm:p-3"
                >
                  <input
                    ref={replyInputRef}
                    type="text"
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder={
                      isBn
                        ? 'সরাসরি WhatsApp-এ রিপ্লাই লিখুন...'
                        : 'Send a direct WhatsApp reply...'
                    }
                    className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600 transition-colors"
                  />
                  <button
                    type="submit"
                    disabled={!replyDraft.trim()}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 sm:px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Send className="h-4 w-4" />
                    <span className="hidden sm:inline">{isBn ? 'পাঠান' : 'Reply'}</span>
                  </button>
                </form>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
