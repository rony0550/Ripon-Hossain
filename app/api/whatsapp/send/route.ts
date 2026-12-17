import { NextRequest, NextResponse } from 'next/server';
import { verifyWorkspaceRequest } from '@/lib/auth-server';
import { appendOutgoingServerMessage } from '@/lib/inbox-server';
import { resolveWhatsAppCredentials } from '@/lib/whatsapp-credentials';
import type { ChatMessage } from '@/lib/types';

export async function POST(req: NextRequest) {
  const verified = await verifyWorkspaceRequest(req);
  if (!verified) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      to?: string;
      text?: string;
      threadId?: string;
    };

    const recipient =
      typeof body.to === 'string' ? body.to.replace(/\D/g, '') : '';
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!recipient || recipient.length < 7) {
      return NextResponse.json(
        { error: 'Invalid recipient phone number.' },
        { status: 400 }
      );
    }

    if (!text) {
      return NextResponse.json(
        { error: 'Reply message text cannot be empty.' },
        { status: 400 }
      );
    }

    const creds = await resolveWhatsAppCredentials();
    if (!creds.accessToken || !creds.phoneNumberId) {
      return NextResponse.json(
        {
          error:
            'WhatsApp credentials are not configured. Save them in Connect & Export first.',
        },
        { status: 503 }
      );
    }

    const apiVersion = creds.apiVersion || 'v21.0';
    const graphRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/${creds.phoneNumberId}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: recipient,
          type: 'text',
          text: { body: text },
        }),
      }
    );

    if (!graphRes.ok) {
      const errText = await graphRes.text();
      return NextResponse.json(
        { error: errText || 'Meta Graph API rejected the outgoing reply.' },
        { status: 502 }
      );
    }

    let metaMessageId: string | undefined;
    try {
      const graphJson = (await graphRes.json()) as {
        messages?: Array<{ id?: string }>;
      };
      metaMessageId = graphJson.messages?.[0]?.id;
    } catch {
      // Optional JSON parse
    }

    const sentAt = new Date().toISOString();
    const threadId =
      typeof body.threadId === 'string' && body.threadId.trim()
        ? body.threadId.trim()
        : recipient;
    const msg: ChatMessage = {
      id: metaMessageId ? metaMessageId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) : `human-${Date.now()}`,
      role: 'human',
      text,
      timestamp: new Date(sentAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
      sentAt,
      metaMessageId,
      messageType: 'text',
      deliveryStatus: 'sent',
      senderName: verified.email || 'Operator',
    };

    appendOutgoingServerMessage({
      threadId,
      waId: recipient,
      phoneNumber: `+${recipient}`,
      phoneNumberId: creds.phoneNumberId,
      message: msg,
      setAiDisabled: true,
    });

    return NextResponse.json({
      status: 'sent',
      to: recipient,
      metaMessageId,
      sentAt,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to send WhatsApp reply.',
      },
      { status: 500 }
    );
  }
}
