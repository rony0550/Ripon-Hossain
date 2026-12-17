import { NextResponse } from 'next/server';
import type { ServerReadiness } from '@/lib/types';

export async function GET() {
  const readiness: ServerReadiness = {
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    whatsappTokenConfigured: Boolean(process.env.WHATSAPP_ACCESS_TOKEN),
    phoneNumberIdConfigured: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID),
    verifyTokenConfigured: Boolean(process.env.WHATSAPP_VERIFY_TOKEN),
    apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  };

  return NextResponse.json(readiness);
}
