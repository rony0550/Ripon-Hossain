import type { CatalogProduct, CatalogSourceEntry } from './types';
import {
  extractColumnHeaders,
  normalizeRowsToProducts,
  normalizeSheetUrlToCsv,
  parseCsvText,
} from './catalog';
import { WORKSPACE_ID } from './auth-access';
import { getAdminFirestore } from './whatsapp-credentials';

interface ServerCatalogStore {
  records: CatalogProduct[];
  sources: CatalogSourceEntry[];
  sheetUrl: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  lastAutoFetchMs: number;
}

const globalForCatalog = globalThis as unknown as {
  __waFlowCatalogStore?: ServerCatalogStore;
};

function getMemoryCatalogStore(): ServerCatalogStore {
  if (!globalForCatalog.__waFlowCatalogStore) {
    globalForCatalog.__waFlowCatalogStore = {
      records: [],
      sources: [],
      sheetUrl: '',
      autoSync: false,
      lastAutoFetchMs: 0,
    };
  }
  return globalForCatalog.__waFlowCatalogStore;
}

const AUTO_SYNC_TTL_MS = 60_000;

export async function fetchProductsFromSheetUrl(
  rawUrl: string,
  _forceRefresh = false,
  options?: { sourceId?: string; sourceName?: string }
): Promise<{
  products: CatalogProduct[];
  columns: string[];
  normalizedUrl: string;
  fetchedAt: string;
}> {
  const normalizedUrl = normalizeSheetUrlToCsv(rawUrl);
  const res = await fetch(normalizedUrl, {
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    headers: { Accept: 'text/csv, text/plain, */*' },
  });
  if (!res.ok) {
    throw new Error(
      `Could not fetch sheet (HTTP ${res.status}). Make sure the Google Sheet is shared as "Anyone with the link can view".`
    );
  }
  const body = await res.text();
  const rows = parseCsvText(body);
  const columns = extractColumnHeaders(rows);
  const sourceId = options?.sourceId || 'sheet_primary';
  const sourceName = options?.sourceName || 'Google Sheet / CSV Link';
  const products = normalizeRowsToProducts(rows, { sourceId, sourceName });
  const now = Date.now();
  return {
    products,
    columns,
    normalizedUrl,
    fetchedAt: new Date(now).toISOString(),
  };
}

function sanitizeDocId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
  return cleaned || `rec_${Date.now()}`;
}

function stripUndefined<T extends Record<string, unknown>>(
  obj: T
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

async function persistStoreToAdminFirestore(
  store: ServerCatalogStore,
  replacedSourceId?: string
): Promise<void> {
  try {
    const adminDb = getAdminFirestore();

    await adminDb
      .collection('catalogSources')
      .doc(WORKSPACE_ID)
      .set(
        stripUndefined({
          sheetUrl: store.sheetUrl,
          autoSync: store.autoSync,
          lastSyncedAt: store.lastSyncedAt || new Date().toISOString(),
          productCount: store.records.length,
          sources: store.sources,
        })
      );

    if (replacedSourceId) {
      const staleSnap = await adminDb
        .collection('catalogProducts')
        .where('sourceId', '==', replacedSourceId)
        .limit(500)
        .get();
      if (!staleSnap.empty) {
        const docs = staleSnap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const batch = adminDb.batch();
          docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
          await batch.commit();
        }
      }
    }

    const toWrite = replacedSourceId
      ? store.records.filter((r) => r.sourceId === replacedSourceId)
      : store.records;

    for (let i = 0; i < toWrite.length; i += 400) {
      const batch = adminDb.batch();
      for (const rec of toWrite.slice(i, i + 400)) {
        const docRef = adminDb
          .collection('catalogProducts')
          .doc(sanitizeDocId(rec.id));
        batch.set(docRef, stripUndefined({ ...rec }));
      }
      await batch.commit();
    }
  } catch {
    // Starter preview / no Admin SDK service account: memory + client Firestore mirror still work
  }
}

export async function saveCatalogSourceRecords(params: {
  source: CatalogSourceEntry;
  records: CatalogProduct[];
}): Promise<{
  records: CatalogProduct[];
  sources: CatalogSourceEntry[];
  lastSyncedAt: string;
}> {
  const store = getMemoryCatalogStore();
  const taggedRecords = params.records.slice(0, 500).map((r) => ({
    ...r,
    sourceId: params.source.id,
    sourceName: params.source.name,
  }));

  const otherRecords = store.records.filter(
    (r) => r.sourceId !== params.source.id
  );
  store.records = [...taggedRecords, ...otherRecords].slice(0, 500);

  const otherSources = store.sources.filter((s) => s.id !== params.source.id);
  store.sources = [params.source, ...otherSources];
  store.lastSyncedAt = params.source.lastSyncedAt || new Date().toISOString();

  if (params.source.kind === 'sheet' && params.source.url) {
    store.sheetUrl = params.source.url;
    store.autoSync = Boolean(params.source.autoSync);
    store.lastAutoFetchMs = Date.now();
  }

  await persistStoreToAdminFirestore(store, params.source.id);

  return {
    records: store.records,
    sources: store.sources,
    lastSyncedAt: store.lastSyncedAt,
  };
}

export async function updateCatalogAutoSyncSettings(params: {
  sheetUrl: string;
  autoSync: boolean;
}): Promise<void> {
  const store = getMemoryCatalogStore();
  store.sheetUrl = params.sheetUrl.trim();
  store.autoSync = params.autoSync;
  store.sources = store.sources.map((s) =>
    s.kind === 'sheet'
      ? { ...s, url: store.sheetUrl || s.url, autoSync: params.autoSync }
      : s
  );

  try {
    const adminDb = getAdminFirestore();
    await adminDb
      .collection('catalogSources')
      .doc(WORKSPACE_ID)
      .set(
        stripUndefined({
          sheetUrl: store.sheetUrl,
          autoSync: store.autoSync,
          lastSyncedAt: store.lastSyncedAt || new Date().toISOString(),
          productCount: store.records.length,
          sources: store.sources,
        }),
        { merge: true }
      );
  } catch {
    // Ignore when Admin Firestore is unavailable
  }
}

export async function removeCatalogSourceOnServer(sourceId: string): Promise<{
  records: CatalogProduct[];
  sources: CatalogSourceEntry[];
}> {
  const store = getMemoryCatalogStore();
  const removed = store.sources.find((s) => s.id === sourceId);
  store.sources = store.sources.filter((s) => s.id !== sourceId);
  store.records = store.records.filter((r) => r.sourceId !== sourceId);
  if (removed?.kind === 'sheet') {
    store.sheetUrl = '';
    store.autoSync = false;
  }

  await persistStoreToAdminFirestore(store, sourceId);
  return { records: store.records, sources: store.sources };
}

export async function clearCatalogOnServer(): Promise<void> {
  const store = getMemoryCatalogStore();
  store.records = [];
  store.sources = [];
  store.sheetUrl = '';
  store.autoSync = false;
  store.lastAutoFetchMs = 0;

  try {
    const adminDb = getAdminFirestore();
    await adminDb
      .collection('catalogSources')
      .doc(WORKSPACE_ID)
      .set({
        sheetUrl: '',
        autoSync: false,
        lastSyncedAt: new Date().toISOString(),
        productCount: 0,
        sources: [],
      });

    const snap = await adminDb.collection('catalogProducts').limit(500).get();
    if (!snap.empty) {
      for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = adminDb.batch();
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }
  } catch {
    // Ignore when Admin Firestore is unavailable
  }
}

export function getServerCatalogSummary() {
  const store = getMemoryCatalogStore();
  return {
    sources: store.sources,
    sheetUrl: store.sheetUrl,
    autoSync: store.autoSync,
    lastSyncedAt: store.lastSyncedAt,
    productCount: store.records.length,
  };
}

export async function loadLiveCatalogProducts(options?: {
  sheetUrlOverride?: string;
  autoSyncOverride?: boolean;
  clientRecords?: CatalogProduct[];
}): Promise<CatalogProduct[]> {
  const store = getMemoryCatalogStore();
  let records: CatalogProduct[] =
    store.records.length > 0
      ? store.records
      : Array.isArray(options?.clientRecords) && options.clientRecords.length > 0
      ? options.clientRecords
      : [];

  let activeSheetUrl = options?.sheetUrlOverride?.trim() || store.sheetUrl;
  let activeAutoSync =
    typeof options?.autoSyncOverride === 'boolean'
      ? options.autoSyncOverride
      : store.autoSync;

  if (records.length === 0 || !activeSheetUrl) {
    try {
      const adminDb = getAdminFirestore();
      const [srcSnap, itemsSnap] = await Promise.all([
        adminDb.collection('catalogSources').doc(WORKSPACE_ID).get(),
        adminDb.collection('catalogProducts').limit(500).get(),
      ]);

      if (srcSnap.exists) {
        const srcData = srcSnap.data() as Record<string, unknown>;
        if (!activeSheetUrl && typeof srcData.sheetUrl === 'string') {
          activeSheetUrl = srcData.sheetUrl.trim();
          store.sheetUrl = activeSheetUrl;
        }
        if (typeof options?.autoSyncOverride !== 'boolean') {
          activeAutoSync = Boolean(srcData.autoSync);
          store.autoSync = activeAutoSync;
        }
        if (Array.isArray(srcData.sources) && store.sources.length === 0) {
          store.sources = srcData.sources as CatalogSourceEntry[];
        }
      }

      if (!itemsSnap.empty && records.length === 0) {
        records = itemsSnap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            name: String(raw.name ?? ''),
            price: String(raw.price ?? ''),
            description: String(raw.description ?? ''),
            category:
              typeof raw.category === 'string' && raw.category
                ? raw.category
                : undefined,
            stock:
              typeof raw.stock === 'string' && raw.stock ? raw.stock : undefined,
            sku: typeof raw.sku === 'string' && raw.sku ? raw.sku : undefined,
            imageUrl:
              typeof raw.imageUrl === 'string' && raw.imageUrl
                ? raw.imageUrl
                : undefined,
            fields:
              raw.fields && typeof raw.fields === 'object'
                ? (raw.fields as Record<string, string>)
                : undefined,
            sourceId:
              typeof raw.sourceId === 'string' ? raw.sourceId : undefined,
            sourceName:
              typeof raw.sourceName === 'string' ? raw.sourceName : undefined,
            updatedAt:
              typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
          };
        });
        store.records = records;
      }
    } catch {
      // Admin Firestore not available
    }
  }

  if (
    activeSheetUrl &&
    activeAutoSync &&
    Date.now() - store.lastAutoFetchMs > AUTO_SYNC_TTL_MS
  ) {
    try {
      const sheetSourceId =
        store.sources.find((s) => s.kind === 'sheet')?.id || 'sheet_primary';
      const fetched = await fetchProductsFromSheetUrl(activeSheetUrl, true, {
        sourceId: sheetSourceId,
        sourceName: 'Google Sheet (Auto-Sync)',
      });
      if (fetched.products.length > 0) {
        const saved = await saveCatalogSourceRecords({
          source: {
            id: sheetSourceId,
            name: 'Google Sheet (Auto-Sync)',
            kind: 'sheet',
            url: activeSheetUrl,
            autoSync: true,
            columns: fetched.columns,
            rowCount: fetched.products.length,
            lastSyncedAt: fetched.fetchedAt,
          },
          records: fetched.products,
        });
        records = saved.records;
      } else {
        store.lastAutoFetchMs = Date.now();
      }
    } catch (err) {
      console.warn(
        'Auto-sync sheet fetch failed, using cached records:',
        err instanceof Error ? err.message : err
      );
      store.lastAutoFetchMs = Date.now();
    }
  }

  if (
    records.length === 0 &&
    Array.isArray(options?.clientRecords) &&
    options.clientRecords.length > 0
  ) {
    records = options.clientRecords;
    store.records = records;
  }

  return records;
}
