import type { CapturedOrderDraft, OrderRecord, OrderStatus } from '@/lib/types';

const ORDER_TAG_REGEX = /\[ORDER_DATA:\s*(\{[\s\S]*?\})\s*\]/gi;

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function sanitizeQuantity(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 1) return 1;
  return Math.min(999, Math.round(num));
}

/**
 * Extract structured [ORDER_DATA: {...}] block from an AI reply
 * and always strip any raw [ORDER_DATA: ...] tags from customer-facing text.
 */
export function extractOrderFromReply(rawReply: string): {
  cleanText: string;
  order: CapturedOrderDraft | null;
} {
  let captured: CapturedOrderDraft | null = null;

  const matches = Array.from(rawReply.matchAll(ORDER_TAG_REGEX));
  for (const match of matches) {
    const jsonBlock = match[1];
    if (!jsonBlock) continue;
    try {
      const parsed = JSON.parse(jsonBlock) as Record<string, unknown>;
      const customerName = sanitizeString(parsed.customerName, 120);
      const phoneNumber = sanitizeString(parsed.phoneNumber, 40);
      const address = sanitizeString(parsed.address, 300);
      const productName = sanitizeString(parsed.productName, 160);
      const variant = sanitizeString(parsed.variant, 100);
      const price = sanitizeString(parsed.price, 60);
      const notes = sanitizeString(parsed.notes, 300);
      const quantity = sanitizeQuantity(parsed.quantity);

      // Require at least a product or a meaningful customer contact/address to avoid accidental empty captures
      if (productName && (customerName || phoneNumber || address)) {
        captured = {
          customerName,
          phoneNumber,
          address,
          productName,
          variant: variant || undefined,
          quantity,
          price: price || undefined,
          notes: notes || undefined,
        };
      }
    } catch {
      // Ignore malformed JSON inside tag
    }
  }

  const cleanText = rawReply
    .replace(/\[ORDER_DATA:[\s\S]*?\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { cleanText, order: captured };
}

export function generateOrderId(): string {
  return `ord_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function generateOrderNumber(): string {
  const tail = Date.now().toString().slice(-6);
  const rand = Math.floor(10 + Math.random() * 90);
  return `WF-${tail}${rand}`;
}

export function buildOrderRecord(
  draft: CapturedOrderDraft,
  options: {
    id?: string;
    orderNumber?: string;
    source: 'whatsapp' | 'simulator' | 'manual';
    storeName?: string;
    threadId?: string;
    status?: OrderStatus;
  }
): OrderRecord {
  const now = new Date().toISOString();
  return {
    id: options.id || generateOrderId(),
    orderNumber: options.orderNumber || generateOrderNumber(),
    customerName: sanitizeString(draft.customerName, 120) || 'WhatsApp Customer',
    phoneNumber: sanitizeString(draft.phoneNumber, 40) || 'Not provided',
    address: sanitizeString(draft.address, 300) || 'Pending address',
    productName: sanitizeString(draft.productName, 160) || 'Order item',
    variant: sanitizeString(draft.variant, 100) || '',
    quantity: sanitizeQuantity(draft.quantity),
    price: sanitizeString(draft.price, 60) || '',
    notes: sanitizeString(draft.notes, 300) || '',
    status: options.status || 'pending',
    source: options.source,
    storeName: sanitizeString(options.storeName, 150) || 'WaFlow Store',
    threadId: sanitizeString(options.threadId, 120) || '',
    createdAt: now,
    updatedAt: now,
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportOrdersToCsv(orders: OrderRecord[]): void {
  const headers = [
    'Order Number',
    'Date',
    'Status',
    'Source',
    'Store',
    'Customer Name',
    'Phone Number',
    'Address',
    'Product Name',
    'Variant',
    'Quantity',
    'Price',
    'Notes',
  ];

  const rows = orders.map((o) =>
    [
      o.orderNumber,
      o.createdAt,
      o.status,
      o.source,
      o.storeName || '',
      o.customerName,
      o.phoneNumber,
      o.address,
      o.productName,
      o.variant || '',
      o.quantity,
      o.price || '',
      o.notes || '',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  // UTF-8 BOM guarantees clean Bengali/Unicode rendering in Microsoft Excel
  const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `waflow-orders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
