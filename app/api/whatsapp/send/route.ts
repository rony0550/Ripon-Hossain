import { NextRequest, NextResponse } from 'next/server';
import { resolveWhatsAppCredentials } from '@/lib/whatsapp-credentials';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      to?: string;
      text?: string;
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

    return NextResponse.json({ status: 'sent', to: recipient });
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
