import { NextResponse } from 'next/server';
import { resolveRouterMeshCredentials } from '@/lib/router-credentials';
import { resolveWhatsAppCredentials } from '@/lib/whatsapp-credentials';
import type { ServerReadiness } from '@/lib/types';

export async function GET() {
  const [aiStatus, waCreds] = await Promise.all([
    resolveRouterMeshCredentials().catch(() => null),
    resolveWhatsAppCredentials().catch(() => null),
  ]);

  const aiReady = Boolean(
    process.env.GEMINI_API_KEY ||
      aiStatus?.geminiApiKey ||
      (aiStatus?.activeProvider === 'router-mesh' && aiStatus?.apiKey)
  );

  const readiness: ServerReadiness = {
    geminiConfigured: aiReady,
    whatsappTokenConfigured: Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN || waCreds?.accessToken
    ),
    phoneNumberIdConfigured: Boolean(
      process.env.WHATSAPP_PHONE_NUMBER_ID || waCreds?.phoneNumberId
    ),
    verifyTokenConfigured: Boolean(
      process.env.WHATSAPP_VERIFY_TOKEN || waCreds?.verifyToken
    ),
    apiVersion:
      waCreds?.apiVersion || process.env.WHATSAPP_API_VERSION || 'v21.0',
  };

  return NextResponse.json(readiness);
}
