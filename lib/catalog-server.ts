import { CatalogProduct } from './types';
import { normalizeRowsToProducts, normalizeSheetUrlToCsv, parseCsvText } from './catalog';
import { getAdminFirestore } from './whatsapp-credentials';

export async function fetchProductsFromSheetUrl(
  rawUrl: string,
  _forceRefresh = false
): Promise<{
  products: CatalogProduct[];
  normalizedUrl: string;
  fetchedAt: string;
}> {
  const normalizedUrl = normalizeSheetUrlToCsv(rawUrl);
  const res = await fetch(normalizedUrl, {
    cache: 'no-store',
    headers: { Accept: 'text/csv, text/plain, */*' },
  });
  if (!res.ok) {
    throw new Error(`Could not fetch sheet (HTTP ${res.status}). Make sure the Google Sheet is shared as "Anyone with the link can view".`);
  }
  const body = await res.text();
  const rows = parseCsvText(body);
  const products = normalizeRowsToProducts(rows);
  const now = Date.now();
  return {
    products,
    normalizedUrl,
    fetchedAt: new Date(now).toISOString(),
  };
}

export async function loadLiveCatalogProducts(): Promise<CatalogProduct[]> {
  try {
    const adminDb = getAdminFirestore();
    const itemsSnap = await adminDb.collection('catalogProducts').limit(500).get();
    if (itemsSnap.empty) return [];
    return itemsSnap.docs.map((d) => {
      const raw = d.data() as Record<string, unknown>;
      return {
        id: d.id,
        name: String(raw.name ?? ''),
        price: String(raw.price ?? ''),
        description: String(raw.description ?? ''),
        category: typeof raw.category === 'string' && raw.category ? raw.category : undefined,
        stock: typeof raw.stock === 'string' && raw.stock ? raw.stock : undefined,
        sku: typeof raw.sku === 'string' && raw.sku ? raw.sku : undefined,
        imageUrl: typeof raw.imageUrl === 'string' && raw.imageUrl ? raw.imageUrl : undefined,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
      };
    });
  } catch {
    return [];
  }
}
