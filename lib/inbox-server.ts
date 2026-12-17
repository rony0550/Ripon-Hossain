import type { ChatMessage, ConversationThread } from '@/lib/types';

declare global {
  var __waFlowLiveInbox: Map<string, ConversationThread> | undefined;
}

function getInboxStore(): Map<string, ConversationThread> {
  if (!globalThis.__waFlowLiveInbox) {
    globalThis.__waFlowLiveInbox = new Map<string, ConversationThread>();
  }
  return globalThis.__waFlowLiveInbox;
}

function getThreadSortMs(thread: ConversationThread): number {
  if (thread.lastMessageIso) {
    const parsed = Date.parse(thread.lastMessageIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const last = thread.messages[thread.messages.length - 1];
  if (last?.sentAt) {
    const parsed = Date.parse(last.sentAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

export function sortThreadsNewestFirst(
  threads: ConversationThread[]
): ConversationThread[] {
  return [...threads].sort((a, b) => getThreadSortMs(b) - getThreadSortMs(a));
}

export function getServerInboxThread(
  threadId: string
): ConversationThread | undefined {
  return getInboxStore().get(threadId);
}

export function listServerInboxThreads(): ConversationThread[] {
  return sortThreadsNewestFirst(Array.from(getInboxStore().values()));
}

export function upsertIncomingServerThread(params: {
  threadId: string;
  customerName: string;
  phoneNumber: string;
  waId: string;
  businessPhoneDisplay?: string;
  phoneNumberId?: string;
  message: ChatMessage;
}): ConversationThread {
  const store = getInboxStore();
  const existing = store.get(params.threadId);
  const existingMsgs = existing?.messages || [];
  const alreadyHas = existingMsgs.some(
    (m) =>
      m.id === params.message.id ||
      (params.message.metaMessageId &&
        m.metaMessageId === params.message.metaMessageId)
  );
  const nextMessages = alreadyHas
    ? existingMsgs
    : [...existingMsgs, params.message].slice(-100);

  const nextThread: ConversationThread = {
    id: params.threadId,
    customerName: params.customerName || existing?.customerName || params.phoneNumber,
    phoneNumber: params.phoneNumber || existing?.phoneNumber || `+${params.waId}`,
    waId: params.waId || existing?.waId || params.threadId,
    source: 'meta_whatsapp',
    businessPhoneDisplay:
      params.businessPhoneDisplay || existing?.businessPhoneDisplay,
    phoneNumberId: params.phoneNumberId || existing?.phoneNumberId,
    aiEnabled: existing ? existing.aiEnabled : true,
    unreadCount: alreadyHas
      ? existing?.unreadCount ?? 0
      : (existing?.unreadCount ?? 0) + 1,
    status: 'open',
    lastMessageAt: params.message.timestamp,
    lastMessageIso: params.message.sentAt || existing?.lastMessageIso,
    lastCustomerMessageIso:
      params.message.sentAt || existing?.lastCustomerMessageIso,
    messages: nextMessages,
  };

  store.set(params.threadId, nextThread);
  return nextThread;
}

export function appendOutgoingServerMessage(params: {
  threadId: string;
  customerName?: string;
  phoneNumber?: string;
  waId?: string;
  businessPhoneDisplay?: string;
  phoneNumberId?: string;
  message: ChatMessage;
  handoffTriggered?: boolean;
  setAiDisabled?: boolean;
}): ConversationThread {
  const store = getInboxStore();
  const existing = store.get(params.threadId);
  const existingMsgs = existing?.messages || [];
  const nextMessages = [...existingMsgs, params.message].slice(-100);

  const nextThread: ConversationThread = {
    id: params.threadId,
    customerName:
      existing?.customerName ||
      params.customerName ||
      params.phoneNumber ||
      `+${params.threadId}`,
    phoneNumber:
      existing?.phoneNumber || params.phoneNumber || `+${params.threadId}`,
    waId: existing?.waId || params.waId || params.threadId,
    source: existing?.source || 'meta_whatsapp',
    businessPhoneDisplay:
      params.businessPhoneDisplay || existing?.businessPhoneDisplay,
    phoneNumberId: params.phoneNumberId || existing?.phoneNumberId,
    aiEnabled:
      params.setAiDisabled || params.handoffTriggered
        ? false
        : existing
        ? existing.aiEnabled
        : true,
    unreadCount:
      params.message.role === 'human' ? 0 : existing?.unreadCount ?? 0,
    status: existing?.status || 'open',
    lastMessageAt: params.message.timestamp,
    lastMessageIso: params.message.sentAt || existing?.lastMessageIso,
    lastCustomerMessageIso: existing?.lastCustomerMessageIso,
    messages: nextMessages,
  };

  store.set(params.threadId, nextThread);
  return nextThread;
}

export function applyServerDeliveryStatus(
  metaMessageId: string,
  status: 'sent' | 'delivered' | 'read' | 'failed'
): void {
  if (!metaMessageId) return;
  const store = getInboxStore();
  for (const [threadId, thread] of store.entries()) {
    let changed = false;
    const nextMessages = thread.messages.map((msg) => {
      if (msg.metaMessageId === metaMessageId || msg.id === metaMessageId) {
        changed = true;
        return { ...msg, deliveryStatus: status };
      }
      return msg;
    });
    if (changed) {
      store.set(threadId, { ...thread, messages: nextMessages });
    }
  }
}

export function patchServerInboxThread(
  threadId: string,
  patch: {
    aiEnabled?: boolean;
    unreadCount?: number;
    status?: 'open' | 'resolved';
  }
): ConversationThread | null {
  const store = getInboxStore();
  const existing = store.get(threadId);
  if (!existing) return null;
  const updated: ConversationThread = {
    ...existing,
    ...(typeof patch.aiEnabled === 'boolean'
      ? { aiEnabled: patch.aiEnabled }
      : {}),
    ...(typeof patch.unreadCount === 'number'
      ? { unreadCount: Math.max(0, patch.unreadCount) }
      : {}),
    ...(patch.status === 'open' || patch.status === 'resolved'
      ? { status: patch.status }
      : {}),
  };
  store.set(threadId, updated);
  return updated;
}
