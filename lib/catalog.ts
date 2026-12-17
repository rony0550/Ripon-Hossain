import type { CatalogProduct, KnowledgeItem } from './types';

function isPrivateOrUnsafeHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '0.0.0.0' ||
    lower === '::1' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

/**
 * Validates and normalizes a Google Sheets link or public CSV URL
 * into a direct downloadable CSV URL. Blocks internal/SSRF targets.
 */
export function normalizeSheetUrlToCsv(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please paste a valid Google Sheet or CSV URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid URL format. Please include https://');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only https:// URLs are supported.');
  }

  if (isPrivateOrUnsafeHostname(parsed.hostname)) {
    throw new Error('Private or internal network URLs are not allowed.');
  }

  // Convert standard Google Sheets share/edit URLs to direct CSV export
  if (parsed.hostname === 'docs.google.com') {
    const sheetMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
    if (sheetMatch && !parsed.pathname.includes('/export')) {
      const sheetId = sheetMatch[1];
      const gid =
        parsed.searchParams.get('gid') ||
        (parsed.hash.match(/gid=(\d+)/)?.[1] ?? null);
      const exportUrl = new URL(
        `https://docs.google.com/spreadsheets/d/${sheetId}/export`
      );
      exportUrl.searchParams.set('format', 'csv');
      if (gid) exportUrl.searchParams.set('gid', gid);
      return exportUrl.toString();
    }
  }

  return parsed.toString();
}

/**
 * Safe CSV parser handling quoted cells, commas, and newlines.
 */
export function parseCsvText(csvText: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const text = csvText.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.trim());
  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (cols[idx] ?? '').trim();
    });
    return obj;
  });
}

function pickField(
  row: Record<string, unknown>,
  aliases: string[]
): string {
  const entries = Object.entries(row);
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    for (const [key, value] of entries) {
      if (key.trim().toLowerCase() === target && value !== null && value !== undefined) {
        const str = String(value).trim();
        if (str) return str;
      }
    }
  }
  // Partial substring match as a fallback for headers like "Product Name" or "Price (BDT)"
  for (const alias of aliases) {
    const target = alias.toLowerCase();
    for (const [key, value] of entries) {
      if (
        key.trim().toLowerCase().includes(target) &&
        value !== null &&
        value !== undefined
      ) {
        const str = String(value).trim();
        if (str) return str;
      }
    }
  }
  return '';
}

function safeImageUrl(raw: string): string | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('/')) return trimmed.slice(0, 500);
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function slugId(raw: string, index: number, prefix = 'cat'): string {
  const safePrefix = prefix
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 16) || 'cat';
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 44);
  return `${safePrefix}_${base || 'item'}_${index + 1}`;
}

export function extractColumnHeaders(
  rows: Array<Record<string, unknown>>
): string[] {
  const seen = new Set<string>();
  const headers: string[] = [];
  for (const row of rows.slice(0, 50)) {
    for (const [rawKey, rawVal] of Object.entries(row)) {
      const key = rawKey.trim();
      if (!key || key.startsWith('__EMPTY')) continue;
      if (rawVal === null || rawVal === undefined || String(rawVal).trim() === '') {
        continue;
      }
      if (!seen.has(key)) {
        seen.add(key);
        headers.push(key.slice(0, 80));
      }
      if (headers.length >= 30) return headers;
    }
  }
  return headers;
}

export interface NormalizeRowsOptions {
  sourceId?: string;
  sourceName?: string;
}

export function normalizeRowsToProducts(
  rows: Array<Record<string, unknown>>,
  options?: NormalizeRowsOptions
): CatalogProduct[] {
  const today = new Date().toISOString().slice(0, 10);
  const products: CatalogProduct[] = [];
  const sourceId = options?.sourceId?.trim() || undefined;
  const sourceName = options?.sourceName?.trim() || undefined;

  rows.forEach((row, index) => {
    const cleanEntries: Array<[string, string]> = [];
    for (const [rawKey, rawValue] of Object.entries(row)) {
      if (rawValue === null || rawValue === undefined) continue;
      const val = String(rawValue).trim();
      if (!val) continue;
      const key = rawKey.trim().startsWith('__EMPTY')
        ? `Column ${cleanEntries.length + 1}`
        : rawKey.trim().slice(0, 80);
      if (!key) continue;
      cleanEntries.push([key, val.slice(0, 400)]);
      if (cleanEntries.length >= 25) break;
    }

    if (cleanEntries.length === 0) return;

    const matchedName = pickField(row, [
      'name',
      'product name',
      'product',
      'dish',
      'food',
      'menu',
      'menu item',
      'meal',
      'medicine',
      'medicine name',
      'drug',
      'brand name',
      'generic',
      'generic name',
      'doctor',
      'doctor name',
      'service',
      'treatment',
      'test',
      'test name',
      'package',
      'course',
      'property',
      'title',
      'item',
      'subject',
      'label',
      'নাম',
      'প্রোডাক্ট',
      'খাবার',
      'মেনু',
      'ওষুধ',
      'ডাক্তার',
      'সেবা',
    ]);

    const fallbackFirstVal =
      cleanEntries.find(([, val]) => !/^https?:\/\//i.test(val))?.[1] ||
      cleanEntries[0][1];
    const name = (matchedName || fallbackFirstVal).slice(0, 160);

    const price = pickField(row, [
      'price',
      'mrp',
      'rate',
      'fee',
      'consultation fee',
      'cost',
      'amount',
      'charge',
      'rent',
      'fare',
      'half price',
      'full price',
      'tk',
      'bdt',
      'usd',
      'দাম',
      'মূল্য',
      'ফি',
    ]);

    const category = pickField(row, [
      'category',
      'cuisine',
      'specialty',
      'department',
      'generic',
      'group',
      'type',
      'section',
      'ক্যাটাগরি',
      'ধরন',
    ]);

    const stock = pickField(row, [
      'stock',
      'availability',
      'available',
      'status',
      'qty',
      'quantity',
      'স্টক',
    ]);

    const sku = pickField(row, ['sku', 'code', 'id', 'কোড']);

    const rawImage = pickField(row, [
      'imageurl',
      'image_url',
      'image',
      'photo',
      'picture',
      'img',
      'thumbnail',
      'ছবি',
    ]);
    const imageUrl = safeImageUrl(rawImage);

    const fields: Record<string, string> = {};
    const detailPairs: string[] = [];
    for (const [k, v] of cleanEntries) {
      fields[k] = v;
      if (imageUrl && v === rawImage.trim()) continue;
      detailPairs.push(`${k}: ${v}`);
    }

    const description = detailPairs.join(' | ').slice(0, 1500);

    products.push({
      id: slugId(sku || name, index, sourceId || 'rec'),
      name,
      price: price.slice(0, 60),
      description,
      category: category ? category.slice(0, 80) : undefined,
      stock: stock ? stock.slice(0, 60) : undefined,
      sku: sku ? sku.slice(0, 60) : undefined,
      imageUrl,
      fields,
      ...(sourceId ? { sourceId } : {}),
      ...(sourceName ? { sourceName } : {}),
      updatedAt: today,
    });
  });

  return products.slice(0, 500);
}

export interface CatalogSearchResult {
  items: CatalogProduct[];
  exactMatchCount: number;
  totalCatalogCount: number;
}

/**
 * Search any uploaded/synced spreadsheet records across ALL dynamic columns & values
 * based on a customer message (and recent memory).
 */
export function searchCatalogWithContext(
  query: string,
  products: CatalogProduct[],
  limit = 25,
  historyContext = ''
): CatalogSearchResult {
  if (products.length === 0) {
    return { items: [], exactMatchCount: 0, totalCatalogCount: 0 };
  }

  const stopWords = new Set([
    'hi', 'hello', 'hey', 'do', 'you', 'have', 'any', 'is', 'are', 'the', 'a', 'an',
    'in', 'on', 'for', 'of', 'to', 'what', 'how', 'much', 'please', 'tell', 'me', 'show', 'give',
    'this', 'that', 'it', 'one', 'details', 'info', 'about', 'can', 'get',
    'কি', 'কী', 'আছে', 'কত', 'হ্যালো', 'হাই', 'ভাই', 'আপু', 'নিব', 'অর্ডার',
    'করব', 'চাই', 'দেখান', 'বলুন', 'পাওয়া', 'যায়', 'নাকি', 'একটা', 'একটি', 'এই', 'এটার',
    'ডিটেইলস', 'কোনটা', 'কোন', 'কয়টা', 'হবে', 'লাগবে',
  ]);

  const extractTokens = (text: string): string[] =>
    text
      .trim()
      .toLowerCase()
      .split(/[\s,?.!।;:'"()\[\]{}\/\\-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 2 && !stopWords.has(t));

  const q = query.trim().toLowerCase();
  const directTokens = extractTokens(q);
  const tokens =
    directTokens.length > 0
      ? directTokens
      : historyContext.trim()
      ? extractTokens(historyContext)
      : [];

  if (tokens.length === 0) {
    return {
      items: products.slice(0, Math.min(limit, 18)),
      exactMatchCount: 0,
      totalCatalogCount: products.length,
    };
  }

  const scored = products.map((product) => {
    const nameLower = product.name.toLowerCase();
    const catLower = (product.category ?? '').toLowerCase();
    const descLower = (product.description ?? '').toLowerCase();
    const skuLower = (product.sku ?? '').toLowerCase();
    const sourceLower = (product.sourceName ?? '').toLowerCase();
    const fieldValuesLower = product.fields
      ? Object.values(product.fields).join(' ').toLowerCase()
      : '';
    let score = 0;

    if (q.length >= 3 && nameLower.includes(q)) score += 12;

    for (const token of tokens) {
      if (nameLower.includes(token)) score += 6;
      if (skuLower && skuLower.includes(token)) score += 6;
      if (fieldValuesLower && fieldValuesLower.includes(token)) score += 4;
      if (catLower.includes(token)) score += 3;
      if (sourceLower.includes(token)) score += 2;
      if (descLower.includes(token)) score += 2;
    }

    return { product, score };
  });

  const matched = scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.product);

  if (matched.length > 0) {
    return {
      items: matched,
      exactMatchCount: matched.length,
      totalCatalogCount: products.length,
    };
  }

  return {
    items: products.slice(0, Math.min(limit, 15)),
    exactMatchCount: 0,
    totalCatalogCount: products.length,
  };
}

export function searchCatalogProducts(
  query: string,
  products: CatalogProduct[],
  limit = 25
): CatalogProduct[] {
  return searchCatalogWithContext(query, products, limit).items;
}

/**
 * Converts universal spreadsheet rows into KnowledgeItem objects so the AI prompt
 * builder sees EVERY column and source filename seamlessly.
 */
export function catalogProductsToKnowledgeItems(
  products: CatalogProduct[]
): KnowledgeItem[] {
  return products.map((p) => {
    const details =
      p.description ||
      [
        p.category ? `Category: ${p.category}` : '',
        p.stock ? `Status/Stock: ${p.stock}` : '',
        p.sku ? `Code: ${p.sku}` : '',
      ]
        .filter(Boolean)
        .join(' | ');

    return {
      id: p.id,
      title: p.name,
      category: 'Products',
      content: details || p.name,
      price: p.price || undefined,
      imageUrl: p.imageUrl,
      sourceFile: p.sourceName,
      enabled: true,
      updatedAt: p.updatedAt || new Date().toISOString().slice(0, 10),
    };
  });
}
