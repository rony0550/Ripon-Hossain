import { NextRequest, NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import {
  buildAgentSystemInstruction,
  extractProductAttachments,
} from '@/lib/gemini';
import { generateAgentReply } from '@/lib/ai-router';
import {
  evaluateAutomationTriggers,
  mergeAutomationConfig,
} from '@/lib/automation';
import {
  getAdminFirestore,
  loadLiveAgentConfig,
  resolveWhatsAppCredentials,
} from '@/lib/whatsapp-credentials';
import {
  catalogProductsToKnowledgeItems,
  searchCatalogWithContext,
} from '@/lib/catalog';
import { loadLiveCatalogProducts } from '@/lib/catalog-server';
import { buildOrderRecord, extractOrderFromReply } from '@/lib/orders';
import type { ChatMessage } from '@/lib/types';

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        contacts?: Array<{
          wa_id?: string;
          profile?: { name?: string };
        }>;
        messages?: Array<{
          from?: string;
          id?: string;
          type?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

// Fast in-memory deduplication guard per server instance
const recentlyProcessedIds = new Set<string>();
const MAX_CACHE_SIZE = 500;

function rememberMessageId(id: string) {
  if (recentlyProcessedIds.size >= MAX_CACHE_SIZE) {
    const oldest = recentlyProcessedIds.values().next().value;
    if (oldest) recentlyProcessedIds.delete(oldest);
  }
  recentlyProcessedIds.add(id);
}

function sanitizeDocId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
}

function formatTimeLabel(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatPhoneDisplay(waId: string): string {
  return waId.startsWith('+') ? waId : `+${waId}`;
}

/**
 * Atomically claim an incoming WhatsApp message ID so Meta retries
 * never trigger duplicate AI replies.
 */
async function claimMessageOnce(messageId: string): Promise<boolean> {
  if (recentlyProcessedIds.has(messageId)) {
    return false;
  }
  rememberMessageId(messageId);

  try {
    const adminDb = getAdminFirestore();
    const safeId = sanitizeDocId(messageId);
    await adminDb
      .collection('processedMessages')
      .doc(safeId)
      .create({
        messageId,
        createdAt: FieldValue.serverTimestamp(),
      });
    return true;
  } catch (err: unknown) {
    // Firestore ALREADY_EXISTS error code (6) means another request already handled it
    const code =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code?: unknown }).code
        : null;
    if (code === 6 || code === 'already-exists') {
      return false;
    }
    // If Admin Firestore is unavailable in this environment, rely on in-memory guard
    console.warn(
      'Unable to persist message dedup lock in Firestore:',
      err instanceof Error ? err.message : err
    );
    return true;
  }
}

/**
 * Meta WhatsApp Cloud API Webhook Verification (GET)
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('hub.mode');
  const token = searchParams.get('hub.verify_token');
  const challenge = searchParams.get('hub.challenge');

  const creds = await resolveWhatsAppCredentials();
  const expectedToken = creds.verifyToken;

  if (!expectedToken) {
    return NextResponse.json(
      {
        error:
          'Verify Token is not configured yet. Save it in Connect & Export or set WHATSAPP_VERIFY_TOKEN on the server.',
      },
      { status: 503 }
    );
  }

  if (mode === 'subscribe' && token === expectedToken && challenge) {
    return new NextResponse(challenge, {
      status: 200,
      headers: { 'Content-Type': 'text/plain' },
    });
  }

  return NextResponse.json(
    { error: 'Webhook verification failed.' },
    { status: 403 }
  );
}

/**
 * Meta WhatsApp Cloud API Incoming Message Handler (POST)
 * - Deduplicates retries by Meta message ID (wamid...)
 * - Saves incoming customer messages and AI replies to Firestore `conversations`
 * - Respects per-thread `aiEnabled` (human takeover) and global `autoReplyEnabled`
 */
export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as MetaWebhookPayload;
    const value = payload?.entry?.[0]?.changes?.[0]?.value;
    const message = value?.messages?.[0];

    // Acknowledge non-message webhook events (read receipts, delivery statuses)
    if (
      !message ||
      message.type !== 'text' ||
      !message.from ||
      !message.text?.body
    ) {
      return NextResponse.json({ status: 'ignored' }, { status: 200 });
    }

    const messageId = message.id || `${message.from}-${message.text.body}`;
    const claimed = await claimMessageOnce(messageId);
    if (!claimed) {
      return NextResponse.json(
        { status: 'duplicate_ignored', messageId },
        { status: 200 }
      );
    }

    const sender = message.from.replace(/\D/g, '');
    const threadId = sanitizeDocId(sender);
    const contactName =
      value?.contacts?.find((c) => c.wa_id === message.from)?.profile?.name ||
      value?.contacts?.[0]?.profile?.name ||
      formatPhoneDisplay(sender);
    const incomingText = message.text.body.trim();
    const timeLabel = formatTimeLabel();

    const incomingMsg: ChatMessage = {
      id: sanitizeDocId(messageId),
      role: 'user',
      text: incomingText,
      timestamp: timeLabel,
    };

    // Load or create live conversation thread in Firestore
    let threadAiEnabled = true;
    let recentHistory: ChatMessage[] = [];
    let adminDb: ReturnType<typeof getAdminFirestore> | null = null;

    try {
      adminDb = getAdminFirestore();
      const threadRef = adminDb.collection('conversations').doc(threadId);
      const threadSnap = await threadRef.get();

      if (threadSnap.exists) {
        const existing = threadSnap.data() as {
          aiEnabled?: boolean;
          unreadCount?: number;
          messages?: ChatMessage[];
        };
        threadAiEnabled = existing.aiEnabled !== false;
        const prevMessages = Array.isArray(existing.messages)
          ? existing.messages
          : [];
        recentHistory = prevMessages.slice(-8);
        const updatedMessages = [...prevMessages, incomingMsg].slice(-100);

        await threadRef.update({
          customerName: contactName,
          phoneNumber: formatPhoneDisplay(sender),
          status: 'open',
          lastMessageAt: timeLabel,
          unreadCount: (typeof existing.unreadCount === 'number'
            ? existing.unreadCount
            : 0) + 1,
          messages: updatedMessages,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        await threadRef.set({
          customerName: contactName,
          phoneNumber: formatPhoneDisplay(sender),
          aiEnabled: true,
          unreadCount: 1,
          status: 'open',
          lastMessageAt: timeLabel,
          messages: [incomingMsg],
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn(
        'Unable to persist incoming WhatsApp conversation:',
        err instanceof Error ? err.message : err
      );
    }

    // If a human paused AI on this thread, stop here (message is already saved in Inbox)
    if (!threadAiEnabled) {
      return NextResponse.json(
        { status: 'human_mode_active', to: sender },
        { status: 200 }
      );
    }

    const [liveConfig, catalogProducts] = await Promise.all([
      loadLiveAgentConfig(),
      loadLiveCatalogProducts(),
    ]);
    if (!liveConfig.autoReplyEnabled) {
      return NextResponse.json(
        { status: 'auto_reply_paused', to: sender },
        { status: 200 }
      );
    }

    const historyContext = recentHistory
      .slice(-2)
      .map((m) => m.text.trim())
      .join(' ');
    const catalogResult = searchCatalogWithContext(
      incomingText,
      catalogProducts,
      25,
      historyContext
    );
    const matchedCatalogItems = catalogProductsToKnowledgeItems(
      catalogResult.items
    );
    const enrichedConfig = {
      ...liveConfig,
      knowledgeBase: [...liveConfig.knowledgeBase, ...matchedCatalogItems],
    };

    const automation = mergeAutomationConfig(liveConfig.automation);
    const trigger = evaluateAutomationTriggers(incomingText, automation);
    const startedAt = Date.now();
    let replyText = liveConfig.fallbackMessage;
    let handoffTriggered = false;
    let capturedOrderId: string | null = null;

    if (trigger.type === 'handoff') {
      replyText = trigger.replyText;
      handoffTriggered = true;
    } else if (trigger.type === 'instant_rule') {
      replyText = trigger.replyText;
    } else {
      const systemInstruction = buildAgentSystemInstruction(
        { ...enrichedConfig, automation },
        {
          totalCatalogCount: catalogResult.totalCatalogCount,
          exactCatalogMatchCount: catalogResult.exactMatchCount,
          guidedHint:
            trigger.type === 'guided_rule'
              ? { ruleName: trigger.ruleName, contextHint: trigger.contextHint }
              : null,
        }
      );

      const generated = await generateAgentReply({
        systemInstruction,
        history: recentHistory.map((m) => ({ role: m.role, text: m.text })),
        userMessage: incomingText,
        fallbackMessage: liveConfig.fallbackMessage,
      });

      const orderExtract = extractOrderFromReply(generated.rawText);
      const { cleanText } = extractProductAttachments(
        orderExtract.cleanText,
        enrichedConfig.knowledgeBase
      );
      replyText = cleanText || liveConfig.fallbackMessage;

      if (
        orderExtract.order &&
        automation.orderCaptureEnabled &&
        adminDb
      ) {
        try {
          const orderRecord = buildOrderRecord(
            {
              ...orderExtract.order,
              customerName: orderExtract.order.customerName || contactName,
              phoneNumber:
                orderExtract.order.phoneNumber || formatPhoneDisplay(sender),
            },
            {
              source: 'whatsapp',
              storeName: liveConfig.businessName,
              threadId,
              status: 'pending',
            }
          );
          await adminDb
            .collection('orders')
            .doc(orderRecord.id)
            .set(orderRecord);
          capturedOrderId = orderRecord.id;
        } catch (err) {
          console.warn(
            'Unable to persist captured WhatsApp order:',
            err instanceof Error ? err.message : err
          );
        }
      }
    }
    const latencyMs = Date.now() - startedAt;

    const creds = await resolveWhatsAppCredentials();
    const accessToken = creds.accessToken;
    const phoneNumberId = creds.phoneNumberId;
    const apiVersion = creds.apiVersion || 'v21.0';

    if (!accessToken || !phoneNumberId) {
      return NextResponse.json({
        status: 'generated_only',
        message:
          'Reply generated. Save your WhatsApp credentials in Connect & Export (or set env variables) to dispatch messages via Meta Cloud API.',
        to: sender,
        reply: replyText,
      });
    }

    const graphRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/${phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: sender,
          type: 'text',
          text: { body: replyText },
        }),
      }
    );

    if (!graphRes.ok) {
      const errorDetail = await graphRes.text();
      return NextResponse.json(
        {
          status: 'meta_send_failed',
          error: errorDetail || 'Meta Graph API rejected the outgoing message.',
        },
        { status: 502 }
      );
    }

    // Save the AI reply to the live Firestore conversation thread
    if (adminDb) {
      try {
        const replyMsg: ChatMessage = {
          id: `ai-${Date.now()}`,
          role: 'assistant',
          text: replyText,
          timestamp: formatTimeLabel(),
          latencyMs,
        };
        const threadRef = adminDb.collection('conversations').doc(threadId);
        await threadRef.update({
          ...(handoffTriggered ? { aiEnabled: false } : {}),
          lastMessageAt: replyMsg.timestamp,
          messages: FieldValue.arrayUnion(replyMsg),
          updatedAt: FieldValue.serverTimestamp(),
        });
      } catch (err) {
        console.warn(
          'Unable to append AI reply to conversation:',
          err instanceof Error ? err.message : err
        );
      }
    }

    return NextResponse.json({
      status: 'sent',
      to: sender,
      reply: replyText,
      latencyMs,
      ...(capturedOrderId ? { capturedOrderId } : {}),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to process WhatsApp webhook.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
