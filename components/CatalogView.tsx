'use client';

import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Download,
  FileSpreadsheet,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  ShoppingBag,
  Trash2,
  Upload,
} from 'lucide-react';
import { normalizeRowsToProducts } from '@/lib/catalog';
import type { UiLang } from '@/lib/i18n';
import type { CatalogProduct, CatalogSourceConfig } from '@/lib/types';

interface CatalogViewProps {
  products: CatalogProduct[];
  source: CatalogSourceConfig;
  uiLang: UiLang;
  canManage: boolean;
  embedded?: boolean;
  onSaveSource: (next: CatalogSourceConfig) => Promise<void>;
  onReplaceProducts: (
    nextProducts: CatalogProduct[],
    toastMsg?: string
  ) => Promise<void>;
  onDeleteProduct: (productId: string) => Promise<void>;
  onClearCatalog: () => Promise<void>;
}

function ProductThumb({ imageUrl, name }: { imageUrl?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="h-10 w-10 rounded-lg object-cover border border-slate-200 bg-slate-100 shrink-0"
      />
    );
  }
  return (
    <div className="h-10 w-10 rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
      <ShoppingBag className="h-4 w-4" />
    </div>
  );
}

export default function CatalogView({
  products,
  source,
  uiLang,
  canManage,
  embedded = false,
  onSaveSource,
  onReplaceProducts,
  onDeleteProduct,
  onClearCatalog,
}: CatalogViewProps) {
  const [sheetUrl, setSheetUrl] = useState(source.sheetUrl || '');
  const [autoSync, setAutoSync] = useState(source.autoSync);
  const [syncing, setSyncing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isBn = uiLang === 'bn';

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.category ?? '').toLowerCase().includes(q) ||
        (p.sku ?? '').toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        (p.price ?? '').toLowerCase().includes(q)
    );
  }, [products, search]);

  async function handleSyncSheet(e: React.FormEvent) {
    e.preventDefault();
    if (!canManage) return;
    setErrorMsg(null);
    setSyncing(true);
    try {
      const res = await fetch('/api/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sheetUrl }),
      });
      const data = (await res.json()) as {
        products?: CatalogProduct[];
        fetchedAt?: string;
        error?: string;
      };
      if (!res.ok || !Array.isArray(data.products)) {
        throw new Error(data.error || 'Failed to sync products from sheet.');
      }

      await onReplaceProducts(
        data.products,
        isBn
          ? `শিট থেকে ${data.products.length}টি প্রোডাক্ট সিঙ্ক হয়েছে।`
          : `Synced ${data.products.length} products from sheet.`
      );
      await onSaveSource({
        sheetUrl: sheetUrl.trim(),
        autoSync,
        lastSyncedAt: data.fetchedAt || new Date().toISOString(),
        productCount: data.products.length,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to sync from sheet.'
      );
    } finally {
      setSyncing(false);
    }
  }

  async function handleToggleAutoSync() {
    const next = !autoSync;
    setAutoSync(next);
    await onSaveSource({
      ...source,
      sheetUrl: sheetUrl.trim(),
      autoSync: next,
    });
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    setErrorMsg(null);
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        throw new Error('The uploaded Excel file has no sheets.');
      }
      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: '',
      });
      const parsed = normalizeRowsToProducts(rows);
      if (parsed.length === 0) {
        throw new Error(
          isBn
            ? 'ফাইলে কোনো প্রোডাক্ট পাওয়া যায়নি। প্রথম সারিতে Name, Price, Description হেডার রাখুন।'
            : 'No products found. Make sure the first row has headers like Name, Price, Description, Stock, Image URL.'
        );
      }

      await onReplaceProducts(
        parsed,
        isBn
          ? `ফাইল থেকে ${parsed.length}টি প্রোডাক্ট আপলোড হয়েছে।`
          : `Imported ${parsed.length} products from ${file.name}.`
      );
      await onSaveSource({
        ...source,
        sheetUrl: sheetUrl.trim(),
        autoSync,
        lastSyncedAt: new Date().toISOString(),
        productCount: parsed.length,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Failed to read Excel/CSV file.'
      );
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  }

  function handleDownloadTemplate() {
    const sampleRows = [
      {
        Name: 'Classic Red Polo T-Shirt',
        Price: '৳950',
        Category: 'T-Shirts',
        Stock: 'In Stock (M, L, XL)',
        SKU: 'POLO-RED-01',
        Description: '100% cotton breathable polo t-shirt in crimson red.',
        ImageURL: 'https://example.com/red-polo.jpg',
      },
      {
        Name: 'Minimal Leather Wallet',
        Price: '৳1,250',
        Category: 'Accessories',
        Stock: '12 pcs left',
        SKU: 'WAL-02',
        Description: 'Slim genuine leather bi-fold wallet in dark brown.',
        ImageURL: '/images/leather-wallet.jpg',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(sampleRows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    XLSX.writeFile(wb, 'waflow-product-catalog-template.xlsx');
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          {!embedded && (
            <h1
              className="text-2xl font-semibold tracking-tight text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn ? 'প্রোডাক্ট ক্যাটালগ (Excel / Google Sheet)' : 'Product Catalog'}
            </h1>
          )}
          <p className={embedded ? 'text-xs sm:text-sm text-slate-600' : 'mt-1 text-sm text-slate-600'}>
            {isBn
              ? 'এক্সেল (.xlsx / .csv) বা Google Sheet-এ প্রোডাক্ট লিস্ট আপলোড করুন—কোনো প্রোডাক্ট না থাকলে AI স্পষ্ট জানাবে যে সেটি এভেলেবল নয়।'
              : 'Upload an Excel/CSV file or link a Google Sheet—the AI checks prices and stock strictly here and tells customers when an item is unavailable.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadTemplate}
          className="w-full sm:w-auto min-h-[42px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="h-3.5 w-3.5" />
          {isBn ? 'স্যাম্পল Excel ডাউনলোড' : 'Sample Excel template'}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Google Sheet / CSV Auto-Sync Link */}
        <section className="lg:col-span-7 rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                <Link2 className="h-4.5 w-4.5" />
              </div>
              <div>
                <h2
                  className="text-sm font-semibold text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {isBn
                    ? 'Google Sheet বা CSV লিংক সিঙ্ক'
                    : 'Google Sheet / CSV link'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'শিটটি "Anyone with the link can view" অথবা Publish to web (CSV) করে লিংকটি পেস্ট করুন।'
                    : 'Share your Google Sheet as "Anyone with the link can view" or paste a published CSV URL.'}
                </p>
              </div>
            </div>
          </div>

          <form onSubmit={handleSyncSheet} className="space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={sheetUrl}
                onChange={(e) => setSheetUrl(e.target.value)}
                disabled={!canManage || syncing}
                placeholder="https://docs.google.com/spreadsheets/d/..."
                className="flex-1 min-w-0 min-h-[44px] rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600 disabled:bg-slate-50"
              />
              <button
                type="submit"
                disabled={!canManage || syncing || !sheetUrl.trim()}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
              >
                {syncing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {isBn ? 'সিঙ্ক হচ্ছে...' : 'Syncing...'}
                  </>
                ) : (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" />
                    {isBn ? 'সিঙ্ক করুন' : 'Sync from sheet'}
                  </>
                )}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSync}
                  disabled={!canManage}
                  onChange={() => void handleToggleAutoSync()}
                  className="h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-600"
                />
                <span>
                  {isBn
                    ? 'WhatsApp প্রশ্নের সময় শিট থেকে অটো-সিঙ্ক চালু রাখুন'
                    : 'Auto-fetch fresh data from sheet on WhatsApp questions'}
                </span>
              </label>

              {source.lastSyncedAt && (
                <span className="text-[11px] text-slate-500 font-mono">
                  {isBn ? 'শেষ সিঙ্ক:' : 'Last synced:'}{' '}
                  {new Date(source.lastSyncedAt).toLocaleString()}
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Direct Excel / CSV Upload */}
        <section className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-5 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-700 shrink-0">
              <FileSpreadsheet className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2
                className="text-sm font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'Excel / CSV ফাইল আপলোড' : 'Upload Excel / CSV file'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isBn
                  ? '.xlsx, .xls বা .csv ফাইল আপলোড করে একসাথে ৫০০টি পর্যন্ত প্রোডাক্ট যোগ করুন।'
                  : 'Upload .xlsx, .xls, or .csv files to bulk-import up to 500 products.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canManage || uploading}
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {isBn ? 'আপলোড হচ্ছে...' : 'Importing...'}
                </>
              ) : (
                <>
                  <Upload className="h-3.5 w-3.5" />
                  {isBn ? 'ফাইল সিলেক্ট করুন' : 'Choose Excel / CSV'}
                </>
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>
        </section>
      </div>

      {/* Product Table */}
      <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-4 border-b border-slate-200">
          <div className="relative flex-1 max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isBn
                  ? 'প্রোডাক্ট, ক্যাটাগরি বা SKU খুঁজুন...'
                  : 'Search products, category, SKU...'
              }
              className="w-full min-h-[40px] rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-3 py-2 text-base sm:text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-emerald-600"
            />
          </div>
          <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-500">
            <span className="font-mono tabular-nums">
              {filteredProducts.length} / {products.length}{' '}
              {isBn ? 'প্রোডাক্ট' : 'products'}
            </span>
            {canManage && products.length > 0 && (
              <button
                type="button"
                onClick={() => void onClearCatalog()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {isBn ? 'সব মুছুন' : 'Clear all'}
              </button>
            )}
          </div>
        </div>

        {filteredProducts.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ShoppingBag className="h-8 w-8 text-slate-300 mx-auto" />
            <p className="text-sm font-medium text-slate-700">
              {products.length === 0
                ? isBn
                  ? 'এখনো কোনো প্রোডাক্ট যুক্ত করা হয়নি'
                  : 'No catalog products yet'
                : isBn
                ? 'কোনো প্রোডাক্ট খুঁজে পাওয়া যায়নি'
                : 'No products match your search'}
            </p>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'উপর থেকে Google Sheet লিংক সিঙ্ক করুন অথবা একটি Excel/CSV ফাইল আপলোড করুন।'
                : 'Sync a Google Sheet URL or upload an Excel/CSV file above to get started.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Product Cards */}
            <div className="sm:hidden divide-y divide-slate-100">
              {filteredProducts.map((product) => (
                <div key={product.id} className="p-4 flex items-start gap-3">
                  <ProductThumb
                    imageUrl={product.imageUrl}
                    name={product.name}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900 truncate">
                        {product.name}
                      </p>
                      <span className="text-xs font-mono font-semibold text-emerald-700 shrink-0">
                        {product.price || '—'}
                      </span>
                    </div>
                    {product.description && (
                      <p className="text-xs text-slate-500 line-clamp-2">
                        {product.description}
                      </p>
                    )}
                    <p className="text-[11px] text-slate-500 font-mono">
                      {[product.category, product.stock, product.sku]
                        .filter(Boolean)
                        .join(' · ') || '—'}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => void onDeleteProduct(product.id)}
                      aria-label={`Delete ${product.name}`}
                      className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden sm:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    <th className="px-5 py-3">{isBn ? 'প্রোডাক্ট' : 'Product'}</th>
                    <th className="px-4 py-3">{isBn ? 'দাম' : 'Price'}</th>
                    <th className="px-4 py-3 hidden md:table-cell">
                      {isBn ? 'ক্যাটাগরি' : 'Category'}
                    </th>
                    <th className="px-4 py-3 hidden sm:table-cell">
                      {isBn ? 'স্টক' : 'Stock'}
                    </th>
                    {canManage && <th className="px-4 py-3 text-right"></th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredProducts.map((product) => (
                    <tr key={product.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-3">
                        <div className="flex items-center gap-3 min-w-[200px]">
                          <ProductThumb
                            imageUrl={product.imageUrl}
                            name={product.name}
                          />
                          <div className="min-w-0">
                            <p className="font-medium text-slate-900 truncate max-w-[260px]">
                              {product.name}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate max-w-[260px]">
                              {product.sku ? `${product.sku} · ` : ''}
                              {product.description || '—'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono font-medium text-emerald-700 whitespace-nowrap">
                        {product.price || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 hidden md:table-cell whitespace-nowrap">
                        {product.category || '—'}
                      </td>
                      <td className="px-4 py-3 text-slate-600 hidden sm:table-cell whitespace-nowrap">
                        {product.stock || '—'}
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => void onDeleteProduct(product.id)}
                            aria-label={`Delete ${product.name}`}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
