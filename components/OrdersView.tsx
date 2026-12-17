'use client';

import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  MessageSquare,
  Plus,
  Search,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import { exportOrdersToCsv } from '@/lib/orders';
import type { UiLang } from '@/lib/i18n';
import type {
  CapturedOrderDraft,
  DashboardTab,
  OrderRecord,
  OrderStatus,
} from '@/lib/types';

interface OrdersViewProps {
  orders: OrderRecord[];
  uiLang: UiLang;
  onUpdateStatus: (orderId: string, status: OrderStatus) => Promise<void> | void;
  onDeleteOrder: (orderId: string) => Promise<void> | void;
  onCreateManualOrder: (draft: CapturedOrderDraft) => Promise<void> | void;
  onNavigate: (tab: DashboardTab) => void;
  onOpenThread?: (threadId: string) => void;
}

type StatusFilter = 'all' | OrderStatus;
type SourceFilter = 'all' | 'whatsapp' | 'simulator' | 'manual';

const STATUS_OPTIONS: Array<{
  id: OrderStatus;
  en: string;
  bn: string;
  toneClass: string;
}> = [
  { id: 'pending', en: 'Pending', bn: 'পেন্ডিং', toneClass: 'text-amber-700' },
  { id: 'confirmed', en: 'Confirmed', bn: 'কনফার্মড', toneClass: 'text-emerald-700' },
  { id: 'shipped', en: 'Shipped', bn: 'শিপড', toneClass: 'text-sky-700' },
  { id: 'delivered', en: 'Delivered', bn: 'ডেলিভার্ড', toneClass: 'text-emerald-800' },
  { id: 'cancelled', en: 'Cancelled', bn: 'বাতিল', toneClass: 'text-red-700' },
];

function formatDateLabel(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

function formatSourceLabel(source: OrderRecord['source'], isBn: boolean): string {
  if (source === 'whatsapp') return isBn ? 'WhatsApp বট' : 'WhatsApp Bot';
  if (source === 'simulator') return isBn ? 'সিমুলেটর টেস্ট' : 'Simulator';
  return isBn ? 'ম্যানুয়াল' : 'Manual';
}

export default function OrdersView({
  orders,
  uiLang,
  onUpdateStatus,
  onDeleteOrder,
  onCreateManualOrder,
  onNavigate,
  onOpenThread,
}: OrdersViewProps) {
  const isBn = uiLang === 'bn';
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [queryText, setQueryText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Manual order modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [address, setAddress] = useState('');
  const [productName, setProductName] = useState('');
  const [variant, setVariant] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [savingManual, setSavingManual] = useState(false);

  const pendingCount = orders.filter((o) => o.status === 'pending').length;
  const activeCount = orders.filter(
    (o) => o.status === 'confirmed' || o.status === 'shipped'
  ).length;
  const deliveredCount = orders.filter((o) => o.status === 'delivered').length;

  const filteredOrders = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (sourceFilter !== 'all' && o.source !== sourceFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.phoneNumber.toLowerCase().includes(q) ||
        o.productName.toLowerCase().includes(q) ||
        o.address.toLowerCase().includes(q)
      );
    });
  }, [orders, statusFilter, sourceFilter, queryText]);

  function handleCopyOrderSummary(order: OrderRecord) {
    const summary = [
      `Order: ${order.orderNumber}`,
      `Customer: ${order.customerName} (${order.phoneNumber})`,
      `Product: ${order.productName}${order.variant ? ` - ${order.variant}` : ''} x${order.quantity}${order.price ? ` (${order.price})` : ''}`,
      `Address: ${order.address}`,
      `Status: ${order.status}`,
    ].join('\n');
    void navigator.clipboard?.writeText(summary).then(() => {
      setCopiedId(order.id);
      setTimeout(() => setCopiedId((prev) => (prev === order.id ? null : prev)), 2000);
    });
  }

  async function handleManualSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!customerName.trim() || !phoneNumber.trim() || !productName.trim() || !address.trim()) {
      setFormError(
        isBn
          ? 'কাস্টমারের নাম, ফোন, ঠিকানা ও প্রোডাক্টের নাম দিন।'
          : 'Please enter customer name, phone number, address, and product.'
      );
      return;
    }

    setSavingManual(true);
    setFormError(null);
    try {
      await onCreateManualOrder({
        customerName: customerName.trim(),
        phoneNumber: phoneNumber.trim(),
        address: address.trim(),
        productName: productName.trim(),
        variant: variant.trim() || undefined,
        quantity: Math.max(1, Number.parseInt(quantity, 10) || 1),
        price: price.trim() || undefined,
        notes: notes.trim() || undefined,
      });
      setModalOpen(false);
      setCustomerName('');
      setPhoneNumber('');
      setAddress('');
      setProductName('');
      setVariant('');
      setQuantity('1');
      setPrice('');
      setNotes('');
    } finally {
      setSavingManual(false);
    }
  }

  return (
    <>
      <div className="space-y-5 sm:space-y-6 max-w-6xl">
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1
              className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn ? 'অর্ডারসমূহ' : 'Captured Orders'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              {isBn
                ? 'WhatsApp বট ও সিমুলেটর থেকে আসা কনফার্মড অর্ডারগুলো স্বয়ংক্রিয়ভাবে এখানে সেভ হয়।'
                : 'Confirmed orders collected by your WhatsApp agent and simulator appear here automatically.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={filteredOrders.length === 0}
              onClick={() => exportOrdersToCsv(filteredOrders)}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" />
              {isBn ? 'Excel / CSV ডাউনলোড' : 'Export CSV / Excel'}
            </button>
            <button
              type="button"
              onClick={() => {
                setFormError(null);
                setModalOpen(true);
              }}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              {isBn ? 'নতুন অর্ডার যোগ করুন' : 'Add manual order'}
            </button>
          </div>
        </div>

        {/* 4-Column Hairline KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-xl bg-white overflow-hidden">
          <div className="p-4 sm:p-5 border-b lg:border-b-0 border-r border-slate-200">
            <p className="text-xs text-slate-500">{isBn ? 'মোট অর্ডার' : 'Total orders'}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {orders.length}
            </p>
          </div>
          <div className="p-4 sm:p-5 border-b lg:border-b-0 lg:border-r border-slate-200">
            <p className="text-xs text-slate-500">{isBn ? 'পেন্ডিং' : 'Pending'}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold text-amber-700 font-mono tabular-nums">
              {pendingCount}
            </p>
          </div>
          <div className="p-4 sm:p-5 border-r border-slate-200">
            <p className="text-xs text-slate-500">
              {isBn ? 'কনফার্মড / শিপড' : 'Confirmed / shipped'}
            </p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold text-emerald-700 font-mono tabular-nums">
              {activeCount}
            </p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-slate-500">{isBn ? 'ডেলিভার্ড' : 'Delivered'}</p>
            <p className="mt-1.5 text-xl sm:text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {deliveredCount}
            </p>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={
                  isBn
                    ? 'নাম, ফোন, প্রোডাক্ট বা অর্ডার আইডি দিয়ে খুঁজুন...'
                    : 'Search by customer, phone, product, address, or order #...'
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-200 pl-10 pr-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <select
              value={sourceFilter}
              onChange={(e) => setSourceFilter(e.target.value as SourceFilter)}
              className="min-h-[42px] rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-base sm:text-sm text-slate-800 focus:outline-none focus:border-emerald-600"
            >
              <option value="all">{isBn ? 'সব সোর্স' : 'All sources'}</option>
              <option value="whatsapp">{isBn ? 'WhatsApp বট' : 'WhatsApp Bot'}</option>
              <option value="simulator">{isBn ? 'সিমুলেটর টেস্ট' : 'Simulator Test'}</option>
              <option value="manual">{isBn ? 'ম্যানুয়াল' : 'Manual Entry'}</option>
            </select>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 overflow-x-auto">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                statusFilter === 'all'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isBn ? 'সব' : 'All'} ({orders.length})
            </button>
            {STATUS_OPTIONS.map((opt) => {
              const count = orders.filter((o) => o.status === opt.id).length;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStatusFilter(opt.id)}
                  className={`min-h-[36px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                    statusFilter === opt.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {isBn ? opt.bn : opt.en} ({count})
                </button>
              );
            })}
          </div>
        </div>

        {/* Orders List / Empty State */}
        {filteredOrders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 sm:p-10 text-center space-y-3">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-semibold text-slate-900">
                {orders.length === 0
                  ? isBn
                    ? 'এখনো কোনো অর্ডার জমা হয়নি'
                    : 'No captured orders yet'
                  : isBn
                  ? 'এই ফিল্টারে কোনো অর্ডার পাওয়া যায়নি'
                  : 'No orders match your current filter'}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                {orders.length === 0
                  ? isBn
                    ? 'লাইভ সিমুলেটর বা হোয়াটসঅ্যাপে কোনো কাস্টমার নাম, ফোন ও ঠিকানা দিয়ে অর্ডার কনফার্ম করলেই তা স্বয়ংক্রিয়ভাবে এখানে সেভ হবে।'
                    : 'When a customer confirms a product with their name, phone, and address in WhatsApp or Live Simulator, it appears here automatically.'
                  : isBn
                  ? 'সার্চ বা স্ট্যাটাস ফিল্টার পরিবর্তন করে আবার দেখুন।'
                  : 'Try clearing your search or choosing a different status filter.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {orders.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilter('all');
                    setSourceFilter('all');
                    setQueryText('');
                  }}
                  className="min-h-[40px] rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'ফিল্টার রিসেট করুন' : 'Reset filters'}
                </button>
              )}
              <button
                type="button"
                onClick={() => onNavigate('simulator')}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {isBn ? 'সিমুলেটরে অর্ডার টেস্ট করুন' : 'Test order in Simulator'}
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {/* Mobile Order Cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredOrders.map((order) => (
                <div key={order.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-mono text-slate-500 tabular-nums">
                        {order.orderNumber} · {formatSourceLabel(order.source, isBn)} ·{' '}
                        {formatDateLabel(order.createdAt)}
                      </p>
                      <p className="mt-1 text-sm font-semibold text-slate-900 truncate">
                        {order.customerName}
                      </p>
                      <p className="text-xs font-mono text-slate-600 tabular-nums">
                        {order.phoneNumber}
                      </p>
                    </div>
                  </div>

                  <div className="text-xs text-slate-700 space-y-1">
                    <p className="font-medium text-slate-900">
                      {order.productName} × {order.quantity}
                      {order.variant ? ` (${order.variant})` : ''}
                      {order.price ? ` · ${order.price}` : ''}
                    </p>
                    <p className="text-slate-600 break-words">{order.address}</p>
                    {order.notes && (
                      <p className="text-slate-500">
                        {isBn ? 'নোট:' : 'Note:'} {order.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <select
                      value={order.status}
                      onChange={(e) =>
                        void onUpdateStatus(order.id, e.target.value as OrderStatus)
                      }
                      aria-label="Order status"
                      className="flex-1 min-h-[42px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-base sm:text-xs font-medium text-slate-900 focus:outline-none focus:border-emerald-600"
                    >
                      {STATUS_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {isBn ? opt.bn : opt.en}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleCopyOrderSummary(order)}
                      aria-label="Copy order"
                      className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedId === order.id ? (
                        <Check className="h-4 w-4 text-emerald-600" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                    {confirmDeleteId === order.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteId(null);
                          void onDeleteOrder(order.id);
                        }}
                        className="min-h-[42px] rounded-lg bg-red-600 px-3 text-xs font-medium text-white cursor-pointer"
                      >
                        {isBn ? 'মুছুন' : 'Confirm'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(order.id)}
                        aria-label="Delete order"
                        className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:text-red-700 hover:border-red-200 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Orders Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-500">
                    <th className="py-3 px-4">{isBn ? 'অর্ডার আইডি' : 'Order'}</th>
                    <th className="py-3 px-4">{isBn ? 'কাস্টমার' : 'Customer'}</th>
                    <th className="py-3 px-4">{isBn ? 'প্রোডাক্ট' : 'Item & qty'}</th>
                    <th className="py-3 px-4">{isBn ? 'ঠিকানা' : 'Address'}</th>
                    <th className="py-3 px-4">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                    <th className="py-3 px-4 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.map((order) => {
                    const statusObj = STATUS_OPTIONS.find(
                      (s) => s.id === order.status
                    );
                    return (
                      <tr key={order.id} className="hover:bg-slate-50/60 align-top">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-mono text-xs font-semibold text-slate-900 tabular-nums">
                            {order.orderNumber}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500">
                            {formatSourceLabel(order.source, isBn)} ·{' '}
                            <span className="tabular-nums">
                              {formatDateLabel(order.createdAt)}
                            </span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">
                            {order.customerName}
                          </div>
                          <div className="mt-0.5 text-xs font-mono text-slate-600 tabular-nums">
                            {order.phoneNumber}
                          </div>
                        </td>

                        <td className="py-3.5 px-4 min-w-[180px]">
                          <div className="font-medium text-slate-900">
                            {order.productName}{' '}
                            <span className="font-mono text-xs text-slate-600 tabular-nums">
                              × {order.quantity}
                            </span>
                          </div>
                          {(order.variant || order.price) && (
                            <div className="mt-0.5 text-xs text-slate-500">
                              {[order.variant, order.price]
                                .filter(Boolean)
                                .join(' · ')}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-4 max-w-xs">
                          <p className="text-xs text-slate-700 leading-relaxed break-words">
                            {order.address}
                          </p>
                          {order.notes && (
                            <p className="mt-0.5 text-[11px] text-slate-500">
                              {order.notes}
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <select
                            value={order.status}
                            onChange={(e) =>
                              void onUpdateStatus(
                                order.id,
                                e.target.value as OrderStatus
                              )
                            }
                            className={`rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold focus:outline-none focus:border-emerald-600 cursor-pointer ${
                              statusObj?.toneClass || 'text-slate-800'
                            }`}
                          >
                            {STATUS_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {isBn ? opt.bn : opt.en}
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="py-3.5 px-4 whitespace-nowrap text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {order.threadId && onOpenThread && (
                              <button
                                type="button"
                                onClick={() => onOpenThread(order.threadId as string)}
                                title={isBn ? 'চ্যাট দেখুন' : 'Open thread'}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <MessageSquare className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleCopyOrderSummary(order)}
                              title={isBn ? 'অর্ডার কপি করুন' : 'Copy order details'}
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              {copiedId === order.id ? (
                                <Check className="h-4 w-4 text-emerald-600" />
                              ) : (
                                <Copy className="h-4 w-4" />
                              )}
                            </button>
                            {confirmDeleteId === order.id ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteId(null);
                                  void onDeleteOrder(order.id);
                                }}
                                className="text-xs font-semibold text-red-700 hover:underline px-1.5 cursor-pointer"
                              >
                                {isBn ? 'নিশ্চিত' : 'Confirm'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(order.id)}
                                title={isBn ? 'মুছুন' : 'Delete order'}
                                className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Add Manual Order Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white shadow-xl max-h-[90dvh] overflow-y-auto waflow-scroll pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'ম্যানুয়াল অর্ডার যোগ করুন' : 'Add manual order'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleManualSubmit} className="p-5 space-y-3.5">
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'কাস্টমারের নাম *' : 'Customer name *'}
                  </span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'মোবাইল নম্বর *' : 'Phone number *'}
                  </span>
                  <input
                    type="text"
                    required
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+880 17..."
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'প্রোডাক্টের নাম *' : 'Product name *'}
                </span>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <div className="grid grid-cols-3 gap-2.5">
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'পরিমাণ' : 'Qty'}
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'সাইজ/কালার' : 'Variant'}
                  </span>
                  <input
                    type="text"
                    value={variant}
                    onChange={(e) => setVariant(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'দাম' : 'Price'}
                  </span>
                  <input
                    type="text"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="৳1,250"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'ডেলিভারি ঠিকানা *' : 'Delivery address *'}
                </span>
                <textarea
                  rows={2}
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'নোট (ঐচ্ছিক)' : 'Notes (optional)'}
                </span>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={savingManual}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {savingManual
                    ? isBn
                      ? 'সেভ হচ্ছে...'
                      : 'Saving...'
                    : isBn
                    ? 'অর্ডার সেভ করুন'
                    : 'Save order'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
