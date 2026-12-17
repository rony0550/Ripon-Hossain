import { NextRequest, NextResponse } from 'next/server';
import { fetchProductsFromSheetUrl } from '@/lib/catalog-server';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { sheetUrl?: string };
    const sheetUrl = typeof body.sheetUrl === 'string' ? body.sheetUrl.trim() : '';

    if (!sheetUrl) {
      return NextResponse.json(
        { error: 'Please paste a Google Sheet or public CSV link.' },
        { status: 400 }
      );
    }

    const result = await fetchProductsFromSheetUrl(sheetUrl, true);
    return NextResponse.json(result);
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out while downloading the sheet. Please check the link and try again.'
        : err instanceof Error
        ? err.message
        : 'Unable to sync products from the provided link.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
