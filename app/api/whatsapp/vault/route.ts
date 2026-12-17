import { NextRequest, NextResponse } from 'next/server';
import { verifyWorkspaceRequest } from '@/lib/auth-server';
import { encryptSecret, maskSecret } from '@/lib/crypto-vault';
import {
  cacheLiveAgentConfigInMemory,
  cacheWhatsAppCredentialsInMemory,
  resolveWhatsAppCredentials,
  syncEncryptedWhatsAppVault,
} from '@/lib/whatsapp-credentials';
import type { AgentConfig } from '@/lib/types';

export async function GET(req: NextRequest) {
  const verified = await verifyWorkspaceRequest(req);
  if (!verified) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const creds = await resolveWhatsAppCredentials();
  return NextResponse.json({
    configured: Boolean(creds.accessToken && creds.phoneNumberId && creds.verifyToken),
    hasAccessToken: Boolean(creds.accessToken),
    phoneNumberId: creds.phoneNumberId,
    apiVersion: creds.apiVersion,
    source: creds.source,
  });
}

export async function POST(req: NextRequest) {
  const verified = await verifyWorkspaceRequest(req);
  if (!verified) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      action?: 'save' | 'sync' | 'sync-agent';
      accessToken?: string;
      phoneNumberId?: string;
      verifyToken?: string;
      apiVersion?: string;
      encryptedAccessToken?: unknown;
      encryptedVerifyToken?: unknown;
      agentConfig?: AgentConfig;
    };

    if (body.action === 'sync') {
      const synced = syncEncryptedWhatsAppVault({
        encryptedAccessToken: body.encryptedAccessToken,
        encryptedVerifyToken: body.encryptedVerifyToken,
        phoneNumberId: body.phoneNumberId,
        apiVersion: body.apiVersion,
      });
      return NextResponse.json({
        configured: Boolean(
          synced.accessToken && synced.phoneNumberId && synced.verifyToken
        ),
        phoneNumberId: synced.phoneNumberId,
        apiVersion: synced.apiVersion,
      });
    }

    if (body.action === 'sync-agent') {
      if (body.agentConfig && typeof body.agentConfig === 'object') {
        cacheLiveAgentConfigInMemory(body.agentConfig);
      }
      return NextResponse.json({ synced: true });
    }

    const normalizeText = (val: unknown) =>
      typeof val === 'string'
        ? val.replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '').trim()
        : '';

    const toAsciiDigits = (val: string) =>
      val.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d)));

    const accessToken = normalizeText(body.accessToken);
    const phoneNumberId = toAsciiDigits(normalizeText(body.phoneNumberId)).replace(
      /\D/g,
      ''
    );
    const verifyToken = normalizeText(body.verifyToken);
    const apiVersion = normalizeText(body.apiVersion) || 'v21.0';

    if (!accessToken || accessToken.length < 10 || accessToken.length > 2048) {
      return NextResponse.json(
        { error: 'Please provide a valid WhatsApp Access Token.' },
        { status: 400 }
      );
    }

    if (!/^[0-9]{5,30}$/.test(phoneNumberId)) {
      return NextResponse.json(
        {
          error:
            'Phone Number ID must contain 5 to 30 digits (numbers only, no + or spaces).',
        },
        { status: 400 }
      );
    }

    if (!verifyToken || verifyToken.length < 4 || verifyToken.length > 256) {
      return NextResponse.json(
        { error: 'Verify Token must be between 4 and 256 characters.' },
        { status: 400 }
      );
    }

    if (!/^v[0-9]{1,2}\.[0-9]{1,2}$/.test(apiVersion)) {
      return NextResponse.json(
        { error: 'Graph API version must look like v21.0.' },
        { status: 400 }
      );
    }

    const encryptedAccessToken = encryptSecret(accessToken);
    const encryptedVerifyToken = encryptSecret(verifyToken);

    cacheWhatsAppCredentialsInMemory({
      accessToken,
      phoneNumberId,
      verifyToken,
      apiVersion,
    });

    return NextResponse.json({
      encryptedAccessToken,
      encryptedVerifyToken,
      accessTokenMasked: maskSecret(accessToken),
      verifyTokenMasked: maskSecret(verifyToken),
      phoneNumberId,
      apiVersion,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to encrypt credentials.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
