import { NextRequest, NextResponse } from 'next/server';
import {
  clearCatalogOnServer,
  fetchProductsFromSheetUrl,
  getServerCatalogSummary,
  removeCatalogSourceOnServer,
  saveCatalogSourceRecords,
  updateCatalogAutoSyncSettings,
} from '@/lib/catalog-server';
import type { CatalogProduct, CatalogSourceEntry } from '@/lib/types';

export async function GET() {
  return NextResponse.json(getServerCatalogSummary());
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: 'sync-url' | 'save-file' | 'toggle-auto-sync' | 'remove-source' | 'clear';
      sheetUrl?: string;
      autoSync?: boolean;
      sourceId?: string;
      source?: CatalogSourceEntry;
      records?: CatalogProduct[];
    };

    const action = body.action || 'sync-url';

    if (action === 'clear') {
      await clearCatalogOnServer();
      return NextResponse.json({
        cleared: true,
        summary: getServerCatalogSummary(),
      });
    }

    if (action === 'remove-source') {
      const sourceId = typeof body.sourceId === 'string' ? body.sourceId.trim() : '';
      if (!sourceId) {
        return NextResponse.json(
          { error: 'Missing sourceId to remove.' },
          { status: 400 }
        );
      }
      const next = await removeCatalogSourceOnServer(sourceId);
      return NextResponse.json({
        removed: sourceId,
        products: next.records,
        sources: next.sources,
      });
    }

    if (action === 'toggle-auto-sync') {
      await updateCatalogAutoSyncSettings({
        sheetUrl: typeof body.sheetUrl === 'string' ? body.sheetUrl : '',
        autoSync: Boolean(body.autoSync),
      });
      return NextResponse.json({
        updated: true,
        summary: getServerCatalogSummary(),
      });
    }

    if (action === 'save-file') {
      if (!body.source || !Array.isArray(body.records)) {
        return NextResponse.json(
          { error: 'Missing uploaded file source metadata or records.' },
          { status: 400 }
        );
      }
      const saved = await saveCatalogSourceRecords({
        source: body.source,
        records: body.records,
      });
      return NextResponse.json({
        source: body.source,
        products: saved.records,
        sources: saved.sources,
        fetchedAt: saved.lastSyncedAt,
      });
    }

    const sheetUrl =
      typeof body.sheetUrl === 'string' ? body.sheetUrl.trim() : '';
    if (!sheetUrl) {
      return NextResponse.json(
        { error: 'Please paste a Google Sheet or public CSV link.' },
        { status: 400 }
      );
    }

    const sourceId =
      typeof body.sourceId === 'string' && body.sourceId.trim()
        ? body.sourceId.trim()
        : 'sheet_primary';
    const result = await fetchProductsFromSheetUrl(sheetUrl, true, {
      sourceId,
      sourceName: 'Google Sheet / CSV Link',
    });

    const sourceEntry: CatalogSourceEntry = {
      id: sourceId,
      name: 'Google Sheet / CSV Link',
      kind: 'sheet',
      url: sheetUrl,
      autoSync: body.autoSync !== false,
      columns: result.columns,
      rowCount: result.products.length,
      lastSyncedAt: result.fetchedAt,
    };

    const saved = await saveCatalogSourceRecords({
      source: sourceEntry,
      records: result.products,
    });

    return NextResponse.json({
      products: saved.records,
      sheetRecordsCount: result.products.length,
      columns: result.columns,
      source: sourceEntry,
      sources: saved.sources,
      normalizedUrl: result.normalizedUrl,
      fetchedAt: result.fetchedAt,
    });
  } catch (err) {
    const message =
      err instanceof Error && err.name === 'AbortError'
        ? 'Timed out while downloading the sheet. Please check the link and try again.'
        : err instanceof Error
        ? err.message
        : 'Unable to sync data from the provided source.';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
