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

function slugId(raw: string, index: number): string {
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return `cat_${base || 'item'}_${index + 1}`;
}

export function normalizeRowsToProducts(
  rows: Array<Record<string, unknown>>
): CatalogProduct[] {
  const today = new Date().toISOString().slice(0, 10);
  const products: CatalogProduct[] = [];

  rows.forEach((row, index) => {
    const name = pickField(row, [
      'name',
      'product name',
      'product',
      'title',
      'item',
      'নাম',
      'প্রোডাক্ট',
    ]);
    if (!name) return;

    const price = pickField(row, [
      'price',
      'rate',
      'cost',
      'amount',
      'tk',
      'bdt',
      'usd',
      'দাম',
      'মূল্য',
    ]);
    const description = pickField(row, [
      'description',
      'details',
      'info',
      'size',
      'color',
      'spec',
      'বিবরণ',
      'ডিটেইলস',
    ]);
    const category = pickField(row, [
      'category',
      'type',
      'group',
      'ক্যাটাগরি',
    ]);
    const stock = pickField(row, [
      'stock',
      'availability',
      'available',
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

    products.push({
      id: slugId(sku || name, index),
      name: name.slice(0, 160),
      price: price.slice(0, 60),
      description: description.slice(0, 1000),
      category: category ? category.slice(0, 80) : undefined,
      stock: stock ? stock.slice(0, 60) : undefined,
      sku: sku ? sku.slice(0, 60) : undefined,
      imageUrl: safeImageUrl(rawImage),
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
 * Search the catalog for matching products based on a customer message (and recent memory).
 * Returns match counts so the AI knows when a requested product is absent from inventory.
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
    'in', 'on', 'for', 'of', 'to', 'what', 'how', 'much', 'price', 'cost', 'available',
    'stock', 'order', 'buy', 'want', 'need', 'please', 'tell', 'me', 'show', 'give',
    'product', 'products', 'item', 'items', 'this', 'that', 'it', 'one', 'details',
    'color', 'size', 'photo', 'image', 'picture', 'delivery', 'charge',
    'কি', 'কী', 'আছে', 'দাম', 'কত', 'হ্যালো', 'হাই', 'ভাই', 'আপু', 'নিব', 'অর্ডার',
    'করব', 'চাই', 'দেখান', 'বলুন', 'পাওয়া', 'যায়', 'নাকি', 'একটা', 'একটি', 'এই', 'এটার',
    'প্রোডাক্ট', 'প্রোডাক্টটা', 'পণ্য', 'কালার', 'সাইজ', 'ছবি', 'ডিটেইলস', 'কোনটা', 'কোন',
    'কয়টা', 'ডেলিভারি', 'চার্জ',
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
      items: products.slice(0, Math.min(limit, 15)),
      exactMatchCount: 0,
      totalCatalogCount: products.length,
    };
  }

  const scored = products.map((product) => {
    const nameLower = product.name.toLowerCase();
    const catLower = (product.category ?? '').toLowerCase();
    const descLower = (product.description ?? '').toLowerCase();
    const skuLower = (product.sku ?? '').toLowerCase();
    let score = 0;

    if (q.length >= 3 && nameLower.includes(q)) score += 12;

    for (const token of tokens) {
      if (nameLower.includes(token)) score += 5;
      if (skuLower && skuLower.includes(token)) score += 6;
      if (catLower.includes(token)) score += 3;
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

  // No token matched any product: provide a small catalog summary only for context,
  // while signaling exactMatchCount = 0 so the AI clearly reports missing items.
  return {
    items: products.slice(0, Math.min(limit, 12)),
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
 * Converts matching CatalogProduct rows into KnowledgeItem objects so the
 * existing Gemini prompt builder and [PRODUCT_IDS: ...] image card extractor
 * work seamlessly with both Knowledge Base entries and Excel/Sheet catalog items.
 */
export function catalogProductsToKnowledgeItems(
  products: CatalogProduct[]
): KnowledgeItem[] {
  return products.map((p) => {
    const details = [
      p.category ? `Category: ${p.category}` : '',
      p.stock ? `Stock: ${p.stock}` : '',
      p.sku ? `SKU: ${p.sku}` : '',
      p.description || '',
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
      enabled: true,
      updatedAt: p.updatedAt || new Date().toISOString().slice(0, 10),
    };
  });
}
