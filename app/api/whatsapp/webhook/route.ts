import crypto from 'crypto';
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
  appendOutgoingServerMessage,
  applyServerDeliveryStatus,
  getServerInboxThread,
  upsertIncomingServerThread,
} from '@/lib/inbox-server';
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

interface MetaIncomingMessage {
  from?: string;
  id?: string;
  timestamp?: string;
  type?: string;
  text?: { body?: string };
  button?: { text?: string; payload?: string };
  interactive?: {
    type?: string;
    button_reply?: { id?: string; title?: string };
    list_reply?: { id?: string; title?: string; description?: string };
  };
  image?: { caption?: string };
  video?: { caption?: string };
  document?: { filename?: string; caption?: string };
  audio?: { voice?: boolean };
  location?: { name?: string; address?: string; latitude?: number; longitude?: number };
  contacts?: Array<{ name?: { formatted_name?: string } }>;
  reaction?: { emoji?: string };
  order?: { product_items?: Array<{ product_retailer_id?: string; quantity?: number }> };
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        metadata?: {
          display_phone_number?: string;
          phone_number_id?: string;
        };
        contacts?: Array<{
          wa_id?: string;
          profile?: { name?: string };
        }>;
        messages?: MetaIncomingMessage[];
        statuses?: Array<{
          id?: string;
          status?: 'sent' | 'delivered' | 'read' | 'failed';
          timestamp?: string;
          recipient_id?: string;
        }>;
      };
    }>;
  }>;
}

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

function parseMetaTimestamp(unixSeconds?: string): {
  sentAt: string;
  timeLabel: string;
} {
  const num = unixSeconds ? Number(unixSeconds) : NaN;
  const date =
    Number.isFinite(num) && num > 0 ? new Date(num * 1000) : new Date();
  return {
    sentAt: date.toISOString(),
    timeLabel: date.toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  };
}

function formatPhoneDisplay(waId: string): string {
  return waId.startsWith('+') ? waId : `+${waId}`;
}

function extractIncomingText(message: MetaIncomingMessage): string {
  const type = message.type || 'text';
  if (type === 'text' && message.text?.body) {
    return message.text.body.trim();
  }
  if (type === 'interactive') {
    const reply =
      message.interactive?.button_reply?.title ||
      message.interactive?.list_reply?.title;
    if (reply) return reply.trim();
  }
  if (type === 'button' && message.button?.text) {
    return message.button.text.trim();
  }
  if (type === 'image') {
    return message.image?.caption
      ? `[Image] ${message.image.caption.trim()}`
      : '[Customer sent an image]';
  }
  if (type === 'video') {
    return message.video?.caption
      ? `[Video] ${message.video.caption.trim()}`
      : '[Customer sent a video]';
  }
  if (type === 'document') {
    const name = message.document?.filename || 'file';
    return message.document?.caption
      ? `[Document: ${name}] ${message.document.caption.trim()}`
      : `[Customer sent a document: ${name}]`;
  }
  if (type === 'audio') {
    return message.audio?.voice
      ? '[Customer sent a voice message]'
      : '[Customer sent an audio file]';
  }
  if (type === 'sticker') {
    return '[Customer sent a sticker]';
  }
  if (type === 'location') {
    const loc = message.location;
    if (loc?.name || loc?.address) {
      return `[Location] ${[loc.name, loc.address].filter(Boolean).join(' — ')}`;
    }
    if (typeof loc?.latitude === 'number' && typeof loc?.longitude === 'number') {
      return `[Location: ${loc.latitude.toFixed(5)}, ${loc.longitude.toFixed(5)}]`;
    }
    return '[Customer shared a location]';
  }
  if (type === 'contacts') {
    const name = message.contacts?.[0]?.name?.formatted_name;
    return name ? `[Shared Contact: ${name}]` : '[Customer shared a contact]';
  }
  if (type === 'reaction') {
    return `[Reacted ${message.reaction?.emoji || ''}]`.trim();
  }
  if (type === 'order') {
    const items = message.order?.product_items?.length || 0;
    return `[WhatsApp Catalog Order (${items} items)]`;
  }
  return `[Unsupported message type: ${type}]`;
}

function verifyMetaSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) {
    return false;
  }
  const provided = Buffer.from(signatureHeader.slice(7), 'hex');
  const expected = crypto
    .createHmac('sha256', appSecret)
    .update(rawBody)
    .digest();
  if (provided.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(provided, expected);
}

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
    const code =
      err && typeof err === 'object' && 'code' in err
        ? (err as { code?: unknown }).code
        : null;
    if (code === 6 || code === 'already-exists') {
      return false;
    }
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
 * Meta WhatsApp Cloud API Incoming Message & Status Handler (POST)
 */
export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const appSecret = process.env.WHATSAPP_APP_SECRET?.trim();
    if (appSecret) {
      const sig = req.headers.get('x-hub-signature-256');
      if (!verifyMetaSignature(rawBody, sig, appSecret)) {
        return NextResponse.json(
          { error: 'Invalid Meta webhook signature.' },
          { status: 403 }
        );
      }
    }

    const payload = JSON.parse(rawBody) as MetaWebhookPayload;
    const entries = Array.isArray(payload?.entry) ? payload.entry : [];

    let lastStatusResponse: Record<string, unknown> | null = null;
    let processedCount = 0;

    for (const entry of entries) {
      const changes = Array.isArray(entry.changes) ? entry.changes : [];
      for (const change of changes) {
        const value = change.value;
        if (!value) continue;

        // 1. Apply Meta delivery & read receipt updates
        const statuses = Array.isArray(value.statuses) ? value.statuses : [];
        for (const st of statuses) {
          if (st.id && st.status) {
            applyServerDeliveryStatus(st.id, st.status);
          }
        }

        // 2. Process real incoming customer messages
        const messages = Array.isArray(value.messages) ? value.messages : [];
        const businessPhoneDisplay = value.metadata?.display_phone_number
          ? formatPhoneDisplay(value.metadata.display_phone_number)
          : undefined;
        const metaPhoneNumberId = value.metadata?.phone_number_id;

        for (const message of messages) {
          if (!message.from) continue;

          const incomingText = extractIncomingText(message);
          const messageId =
            message.id || `${message.from}-${message.timestamp || Date.now()}`;
          const claimed = await claimMessageOnce(messageId);
          if (!claimed) {
            continue;
          }

          processedCount += 1;
          const sender = message.from.replace(/\D/g, '');
          const threadId = sanitizeDocId(sender);
          const matchedContact = value.contacts?.find(
            (c) => c.wa_id === message.from || c.wa_id === sender
          );
          const contactName =
            matchedContact?.profile?.name?.trim() ||
            value.contacts?.[0]?.profile?.name?.trim() ||
            formatPhoneDisplay(sender);

          const { sentAt, timeLabel } = parseMetaTimestamp(message.timestamp);

          const incomingMsg: ChatMessage = {
            id: sanitizeDocId(messageId),
            role: 'user',
            text: incomingText,
            timestamp: timeLabel,
            sentAt,
            metaMessageId: message.id,
            messageType: message.type || 'text',
            senderName: contactName,
          };

          const serverThread = upsertIncomingServerThread({
            threadId,
            customerName: contactName,
            phoneNumber: formatPhoneDisplay(sender),
            waId: sender,
            businessPhoneDisplay,
            phoneNumberId: metaPhoneNumberId,
            message: incomingMsg,
          });

          let threadAiEnabled = serverThread.aiEnabled;
          let recentHistory: ChatMessage[] = serverThread.messages.slice(-9, -1);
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
                waId: sender,
                source: 'meta_whatsapp',
                ...(businessPhoneDisplay ? { businessPhoneDisplay } : {}),
                ...(metaPhoneNumberId ? { phoneNumberId: metaPhoneNumberId } : {}),
                status: 'open',
                lastMessageAt: timeLabel,
                lastMessageIso: sentAt,
                lastCustomerMessageIso: sentAt,
                unreadCount:
                  (typeof existing.unreadCount === 'number'
                    ? existing.unreadCount
                    : 0) + 1,
                messages: updatedMessages,
                updatedAt: FieldValue.serverTimestamp(),
              });
            } else {
              await threadRef.set({
                customerName: contactName,
                phoneNumber: formatPhoneDisplay(sender),
                waId: sender,
                source: 'meta_whatsapp',
                ...(businessPhoneDisplay ? { businessPhoneDisplay } : {}),
                ...(metaPhoneNumberId ? { phoneNumberId: metaPhoneNumberId } : {}),
                aiEnabled: true,
                unreadCount: 1,
                status: 'open',
                lastMessageAt: timeLabel,
                lastMessageIso: sentAt,
                lastCustomerMessageIso: sentAt,
                messages: [incomingMsg],
                updatedAt: FieldValue.serverTimestamp(),
              });
            }
          } catch {
            // Admin Firestore unavailable on Starter Tier: live server inbox store already buffered this message
          }

          if (!threadAiEnabled) {
            lastStatusResponse = { status: 'human_mode_active', to: sender };
            continue;
          }

          const [liveConfig, catalogProducts] = await Promise.all([
            loadLiveAgentConfig(),
            loadLiveCatalogProducts(),
          ]);

          if (!liveConfig.autoReplyEnabled) {
            lastStatusResponse = { status: 'auto_reply_paused', to: sender };
            continue;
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
                    ? {
                        ruleName: trigger.ruleName,
                        contextHint: trigger.contextHint,
                      }
                    : null,
              }
            );

            const generated = await generateAgentReply({
              systemInstruction,
              history: recentHistory.map((m) => ({
                role: m.role,
                text: m.text,
              })),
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
                    customerName:
                      orderExtract.order.customerName || contactName,
                    phoneNumber:
                      orderExtract.order.phoneNumber ||
                      formatPhoneDisplay(sender),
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
              } catch {
                // Non-fatal order persist error
              }
            }
          }

          const latencyMs = Date.now() - startedAt;
          const creds = await resolveWhatsAppCredentials();
          const accessToken = creds.accessToken;
          const phoneNumberId = creds.phoneNumberId || metaPhoneNumberId || null;
          const apiVersion = creds.apiVersion || 'v21.0';

          if (!accessToken || !phoneNumberId) {
            lastStatusResponse = {
              status: 'generated_only',
              message:
                'Customer message logged in Inbox. Save WhatsApp credentials in Connect & Export to auto-dispatch replies via Meta Cloud API.',
              to: sender,
              reply: replyText,
            };
            continue;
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
                error:
                  errorDetail || 'Meta Graph API rejected the outgoing message.',
              },
              { status: 502 }
            );
          }

          let sentMetaMessageId: string | undefined;
          try {
            const graphJson = (await graphRes.json()) as {
              messages?: Array<{ id?: string }>;
            };
            sentMetaMessageId = graphJson.messages?.[0]?.id;
          } catch {
            // Optional Meta message ID parse
          }

          const replyIso = new Date().toISOString();
          const replyMsg: ChatMessage = {
            id: sentMetaMessageId
              ? sanitizeDocId(sentMetaMessageId)
              : `ai-${Date.now()}`,
            role: 'assistant',
            text: replyText,
            timestamp: new Date(replyIso).toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            sentAt: replyIso,
            metaMessageId: sentMetaMessageId,
            messageType: 'text',
            deliveryStatus: 'sent',
            latencyMs,
          };

          appendOutgoingServerMessage({
            threadId,
            customerName: contactName,
            phoneNumber: formatPhoneDisplay(sender),
            waId: sender,
            businessPhoneDisplay,
            phoneNumberId: phoneNumberId || undefined,
            message: replyMsg,
            handoffTriggered,
          });

          if (adminDb) {
            try {
              const latestServerThread = getServerInboxThread(threadId);
              const threadRef = adminDb.collection('conversations').doc(threadId);
              await threadRef.update({
                ...(handoffTriggered ? { aiEnabled: false } : {}),
                lastMessageAt: replyMsg.timestamp,
                lastMessageIso: replyIso,
                ...(latestServerThread
                  ? { messages: latestServerThread.messages.slice(-100) }
                  : { messages: FieldValue.arrayUnion(replyMsg) }),
                updatedAt: FieldValue.serverTimestamp(),
              });
            } catch {
              // Live server inbox already buffered AI reply
            }
          }

          lastStatusResponse = {
            status: 'sent',
            to: sender,
            reply: replyText,
            latencyMs,
            ...(capturedOrderId ? { capturedOrderId } : {}),
          };
        }
      }
    }

    if (processedCount === 0) {
      return NextResponse.json({ status: 'acknowledged' }, { status: 200 });
    }

    return NextResponse.json(lastStatusResponse || { status: 'processed' }, {
      status: 200,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to process WhatsApp webhook.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
