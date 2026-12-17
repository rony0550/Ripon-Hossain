import { NextResponse } from 'next/server';
import { resolveWhatsAppCredentials } from '@/lib/whatsapp-credentials';

export async function GET() {
  try {
    const creds = await resolveWhatsAppCredentials();

    if (!creds.accessToken || !creds.phoneNumberId) {
      return NextResponse.json({
        configured: false,
        displayPhoneNumber: null,
        verifiedName: null,
        phoneNumberId: creds.phoneNumberId,
      });
    }

    const apiVersion = creds.apiVersion || 'v21.0';
    const metaRes = await fetch(
      `https://graph.facebook.com/${apiVersion}/${creds.phoneNumberId}?fields=display_phone_number,verified_name`,
      {
        headers: {
          Authorization: `Bearer ${creds.accessToken}`,
        },
        cache: 'no-store',
      }
    );

    if (!metaRes.ok) {
      return NextResponse.json({
        configured: false,
        displayPhoneNumber: null,
        verifiedName: null,
        phoneNumberId: creds.phoneNumberId,
        error: `Meta API returned HTTP ${metaRes.status}`,
      });
    }

    const data = (await metaRes.json()) as {
      display_phone_number?: string;
      verified_name?: string;
    };

    return NextResponse.json({
      configured: true,
      displayPhoneNumber: data.display_phone_number || null,
      verifiedName: data.verified_name || null,
      phoneNumberId: creds.phoneNumberId,
    });
  } catch (err) {
    return NextResponse.json({
      configured: false,
      displayPhoneNumber: null,
      verifiedName: null,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to load WhatsApp phone profile.',
    });
  }
}
