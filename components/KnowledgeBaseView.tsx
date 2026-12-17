'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertCircle,
  BookOpen,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import CatalogView, { type PdfSourceSummary } from '@/components/CatalogView';
import { extractColumnHeaders, normalizeRowsToProducts } from '@/lib/catalog';
import type { UiLang } from '@/lib/i18n';
import type {
  CatalogProduct,
  CatalogSourceConfig,
  CatalogSourceEntry,
  KnowledgeCategory,
  KnowledgeItem,
} from '@/lib/types';

interface KnowledgeBaseViewProps {
  items: KnowledgeItem[];
  catalogProducts: CatalogProduct[];
  catalogSource: CatalogSourceConfig;
  uiLang?: UiLang;
  onChangeItems: (next: KnowledgeItem[], toastMessage?: string) => void;
  onSaveCatalogSource: (next: CatalogSourceConfig) => Promise<void>;
  onUpsertSourceRecords: (
    entry: CatalogSourceEntry,
    records: CatalogProduct[],
    toastMsg?: string
  ) => Promise<void>;
  onRemoveCatalogSource: (sourceId: string) => Promise<void>;
  onClearCatalog: () => Promise<void>;
}

const CATEGORIES: KnowledgeCategory[] = [
  'FAQ',
  'Policies',
  'Pricing',
  'Products',
  'Hours & Contact',
];

function isSafeImageSrc(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  return (
    trimmed.startsWith('/') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://')
  );
}

function buildFileSourceId(fileName: string): string {
  const base = fileName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `file_${base || Date.now()}`;
}

export default function KnowledgeBaseView({
  items,
  catalogProducts,
  catalogSource,
  uiLang = 'en',
  onChangeItems,
  onSaveCatalogSource: _onSaveCatalogSource,
  onUpsertSourceRecords,
  onRemoveCatalogSource,
  onClearCatalog,
}: KnowledgeBaseViewProps) {
  void _onSaveCatalogSource;
  const isBn = uiLang === 'bn';

  // FAQ & PDF state
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [editing, setEditing] = useState<KnowledgeItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<KnowledgeCategory>('FAQ');
  const [price, setPrice] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [content, setContent] = useState('');

  // Unified file upload state (PDF, Excel, CSV)
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileUploading, setFileUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const uploadedPdfFiles = useMemo<PdfSourceSummary[]>(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (item.sourceFile) {
        counts.set(item.sourceFile, (counts.get(item.sourceFile) ?? 0) + 1);
      }
    }
    return Array.from(counts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'All' && item.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.sourceFile ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, search, categoryFilter]);

  function openNewModal() {
    setEditing(null);
    setTitle('');
    setCategory('FAQ');
    setPrice('');
    setImageUrl('');
    setContent('');
    setModalOpen(true);
  }

  function openEditModal(item: KnowledgeItem) {
    setEditing(item);
    setTitle(item.title);
    setCategory(item.category);
    setPrice(item.price || '');
    setImageUrl(item.imageUrl || '');
    setContent(item.content);
    setModalOpen(true);
  }

  function handleSaveEntry(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const today = new Date().toISOString().slice(0, 10);
    const cleanedImage = isSafeImageSrc(imageUrl) ? imageUrl.trim() : undefined;
    const cleanedPrice = price.trim() || undefined;

    if (editing) {
      const next = items.map((item) =>
        item.id === editing.id
          ? {
              ...item,
              title: title.trim(),
              category,
              price: cleanedPrice,
              imageUrl: cleanedImage,
              content: content.trim(),
              updatedAt: today,
            }
          : item
      );
      onChangeItems(
        next,
        isBn ? 'নলেজ এন্ট্রি আপডেট হয়েছে।' : 'Knowledge entry updated.'
      );
    } else {
      const created: KnowledgeItem = {
        id: `kb-${Date.now()}`,
        title: title.trim(),
        category,
        price: cleanedPrice,
        imageUrl: cleanedImage,
        content: content.trim(),
        enabled: true,
        updatedAt: today,
      };
      onChangeItems(
        [created, ...items],
        isBn ? 'নতুন নলেজ এন্ট্রি যোগ হয়েছে।' : 'Knowledge entry added.'
      );
    }
    setModalOpen(false);
  }

  function handleToggle(id: string) {
    const next = items.map((item) =>
      item.id === id ? { ...item, enabled: !item.enabled } : item
    );
    onChangeItems(next);
  }

  function handleDelete(id: string) {
    const next = items.filter((item) => item.id !== id);
    onChangeItems(
      next,
      isBn ? 'নলেজ এন্ট্রি মুছে ফেলা হয়েছে।' : 'Knowledge entry removed.'
    );
  }

  function handleDeletePdfSource(fileName: string) {
    const next = items.filter((item) => item.sourceFile !== fileName);
    onChangeItems(
      next,
      isBn
        ? `"${fileName}" থেকে আসা সব FAQ মুছে ফেলা হয়েছে।`
        : `Removed all entries from ${fileName}.`
    );
  }

  async function processPdfFile(file: File) {
    const formData = new FormData();
    formData.append('file', file);

    const res = await fetch('/api/knowledge/parse-pdf', {
      method: 'POST',
      body: formData,
    });

    const payload = (await res.json()) as {
      fileName?: string;
      entries?: Array<{
        title: string;
        category: KnowledgeCategory;
        price?: string;
        content: string;
      }>;
      error?: string;
    };

    if (!res.ok || !Array.isArray(payload.entries)) {
      throw new Error(
        payload.error ||
          (isBn
            ? 'PDF ফাইল থেকে তথ্য বের করা যায়নি।'
            : 'Could not extract FAQs from PDF.')
      );
    }

    const today = new Date().toISOString().slice(0, 10);
    const sourceName = payload.fileName || file.name;
    const baseTs = Date.now();

    const extractedItems: KnowledgeItem[] = payload.entries.map(
      (entry, idx) => ({
        id: `pdf-${baseTs}-${idx}`,
        title: entry.title,
        category: entry.category || 'FAQ',
        price: entry.price,
        content: entry.content,
        sourceFile: sourceName,
        enabled: true,
        updatedAt: today,
      })
    );

    const withoutSameFile = items.filter(
      (item) => item.sourceFile !== sourceName
    );
    onChangeItems(
      [...extractedItems, ...withoutSameFile],
      isBn
        ? `"${sourceName}" PDF থেকে ${extractedItems.length}টি তথ্য যোগ হয়েছে।`
        : `Imported ${extractedItems.length} entries from ${sourceName}.`
    );
  }

  async function processSpreadsheetFile(file: File) {
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    if (workbook.SheetNames.length === 0) {
      throw new Error(
        isBn
          ? 'আপলোড করা এক্সেল ফাইলে কোনো শিট পাওয়া যায়নি।'
          : 'The uploaded Excel file has no sheets.'
      );
    }

    const allRows: Array<Record<string, unknown>> = [];
    for (const sheetName of workbook.SheetNames) {
      const worksheet = workbook.Sheets[sheetName];
      if (!worksheet) continue;
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet, {
        defval: '',
      });
      if (rows.length > 0) {
        allRows.push(...rows);
      }
    }

    const sourceId = buildFileSourceId(file.name);
    const columns = extractColumnHeaders(allRows);
    const parsed = normalizeRowsToProducts(allRows, {
      sourceId,
      sourceName: file.name,
    });

    if (parsed.length === 0) {
      throw new Error(
        isBn
          ? 'ফাইলে কোনো ডাটা সারি পাওয়া যায়নি। ফাইলের প্রথম সারিতে কলামের নাম (হেডার) রাখুন।'
          : 'No data rows found in this file. Make sure the first row contains column headers.'
      );
    }

    const entry: CatalogSourceEntry = {
      id: sourceId,
      name: file.name,
      kind: 'file',
      columns,
      rowCount: parsed.length,
      lastSyncedAt: new Date().toISOString(),
    };

    try {
      await fetch('/api/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save-file',
          source: entry,
          records: parsed,
        }),
      });
    } catch {
      // Server memory sync best-effort; Firebase + localStorage remain primary
    }

    await onUpsertSourceRecords(
      entry,
      parsed,
      isBn
        ? `"${file.name}" ডাটাবেজে সেভ হয়েছে।`
        : `Saved "${file.name}" to database.`
    );
  }

  async function handleUnifiedFileUpload(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setFileUploading(true);

    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.pdf')) {
        await processPdfFile(file);
      } else if (
        lower.endsWith('.xlsx') ||
        lower.endsWith('.xls') ||
        lower.endsWith('.csv')
      ) {
        await processSpreadsheetFile(file);
      } else {
        throw new Error(
          isBn
            ? 'শুধুমাত্র .pdf, .xlsx, .xls অথবা .csv ফাইল আপলোড করুন।'
            : 'Please upload a valid .pdf, .xlsx, .xls, or .csv file.'
        );
      }
    } catch (err) {
      setUploadError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'ফাইল আপলোড ব্যর্থ হয়েছে।'
          : 'File upload failed.'
      );
    } finally {
      setFileUploading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Header + Upload File & Add FAQ Entry */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)', textWrap: 'balance' }}
          >
            {isBn ? 'নলেজ বেস ও ডাটা হাব' : 'Knowledge & Data Hub'}
          </h1>
          <p className="mt-1.5 text-sm text-slate-600 max-w-2xl leading-relaxed">
            {isBn
              ? 'PDF বা Excel/CSV ফাইল আপলোড করে এবং ম্যানুয়াল FAQ যুক্ত করে আপনার AI-এর নলেজ ও ডাটা পরিচালনা করুন।'
              : 'Upload PDF or Excel/CSV files and manage FAQs to power your AI responses.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.xlsx,.xls,.csv,application/pdf"
            onChange={handleUnifiedFileUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={fileUploading}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {fileUploading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                {isBn ? 'আপলোড হচ্ছে...' : 'Uploading...'}
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 text-emerald-700" />
                {isBn ? 'ফাইল আপলোড' : 'Upload file'}
              </>
            )}
          </button>

          <button
            type="button"
            onClick={openNewModal}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            {isBn ? 'নতুন FAQ যোগ করুন' : 'Add FAQ entry'}
          </button>
        </div>
      </div>

      <div className="space-y-6">
        {uploadError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs sm:text-sm text-red-800"
          >
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}

        <CatalogView
          key={catalogSource.lastSyncedAt || catalogSource.sheetUrl || 'catalog'}
          products={catalogProducts}
          source={catalogSource}
          pdfFiles={uploadedPdfFiles}
          uiLang={uiLang}
          canManage={true}
          onRemoveSource={onRemoveCatalogSource}
          onClearCatalog={onClearCatalog}
          onTriggerUpload={() => fileInputRef.current?.click()}
          onRemovePdfFile={handleDeletePdfSource}
        />

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isBn
                    ? 'FAQ, PDF বা নীতিমালা খুঁজুন...'
                    : 'Search FAQs, PDFs, policies...'
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/70 overflow-x-auto waflow-scroll">
              {['All', ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`min-h-[34px] rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    categoryFilter === cat
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <BookOpen className="h-9 w-9 text-slate-300 mx-auto" />
                <div className="space-y-1">
                  <p className="text-sm font-medium text-slate-900">
                    {isBn
                      ? 'কোনো FAQ বা নলেজ এন্ট্রি পাওয়া যায়নি'
                      : 'No FAQ entries found'}
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {isBn
                      ? 'উপরে "ফাইল আপলোড" বাটন থেকে PDF/Excel দিন অথবা ম্যানুয়ালি প্রশ্নোত্তর যোগ করুন।'
                      : 'Upload a PDF/Excel file above or add your first FAQ, fee, or policy entry.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openNewModal}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isBn ? 'প্রথম FAQ যোগ করুন' : 'Add first entry'}
                </button>
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-slate-100">
                  {filtered.map((item) => (
                    <div key={item.id} className="p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        {item.imageUrl && isSafeImageSrc(item.imageUrl) ? (
                          <img
                            src={item.imageUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="h-12 w-12 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                          />
                        ) : item.category === 'Products' ? (
                          <div className="h-12 w-12 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                            <ImageIcon className="h-4 w-4" />
                          </div>
                        ) : null}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="font-medium text-sm text-slate-900 truncate">
                              {item.title}
                            </p>
                            {item.price && (
                              <span className="text-xs font-mono font-medium text-emerald-700 tabular-nums shrink-0">
                                {item.price}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {item.content}
                          </p>
                          <p className="mt-1.5 text-[11px] text-slate-500 truncate">
                            {[item.category, item.sourceFile, item.updatedAt]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={item.enabled}
                            aria-label={`Toggle ${item.title}`}
                            onClick={() => handleToggle(item.id)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                              item.enabled ? 'bg-emerald-600' : 'bg-slate-300'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                item.enabled
                                  ? 'translate-x-4.5'
                                  : 'translate-x-1'
                              }`}
                            />
                          </button>
                          <span className="text-xs text-slate-600">
                            {item.enabled
                              ? isBn
                                ? 'সক্রিয়'
                                : 'Active'
                              : isBn
                              ? 'বন্ধ'
                              : 'Paused'}
                          </span>
                        </div>
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(item)}
                            aria-label={`Edit ${item.title}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            aria-label={`Delete ${item.title}`}
                            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-3 px-5">
                          {isBn ? 'প্রশ্ন / বিষয় ও উত্তর' : 'Title & answer'}
                        </th>
                        <th className="py-3 px-5">
                          {isBn ? 'বিভাগ ও উৎস' : 'Category & source'}
                        </th>
                        <th className="py-3 px-5">
                          {isBn ? 'সক্রিয়' : 'Active'}
                        </th>
                        <th className="py-3 px-5 text-right">
                          {isBn ? 'অ্যাকশন' : 'Actions'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map((item) => (
                        <tr
                          key={item.id}
                          className="hover:bg-slate-50/60 transition-colors"
                        >
                          <td className="py-3.5 px-5 max-w-xl">
                            <div className="flex items-start gap-3">
                              {item.imageUrl && isSafeImageSrc(item.imageUrl) ? (
                                <img
                                  src={item.imageUrl}
                                  alt={item.title}
                                  referrerPolicy="no-referrer"
                                  className="h-11 w-11 rounded-lg object-cover border border-slate-200 shrink-0 bg-slate-100"
                                />
                              ) : item.category === 'Products' ? (
                                <div className="h-11 w-11 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-slate-400 shrink-0">
                                  <ImageIcon className="h-4 w-4" />
                                </div>
                              ) : null}
                              <div className="min-w-0">
                                <p className="font-medium text-slate-900">
                                  {item.title}
                                  {item.price ? (
                                    <span className="ml-2 text-xs font-mono tabular-nums text-emerald-700">
                                      {item.price}
                                    </span>
                                  ) : null}
                                </p>
                                <p className="mt-0.5 text-xs text-slate-600 line-clamp-2">
                                  {item.content}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-xs text-slate-600">
                            <span>{item.category}</span>
                            {item.sourceFile ? (
                              <span className="block text-[11px] text-emerald-700 font-mono truncate max-w-[180px] mt-0.5">
                                {item.sourceFile}
                              </span>
                            ) : (
                              <span className="block text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                                {item.updatedAt}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                role="switch"
                                aria-checked={item.enabled}
                                aria-label={`Toggle ${item.title}`}
                                onClick={() => handleToggle(item.id)}
                                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                                  item.enabled
                                    ? 'bg-emerald-600'
                                    : 'bg-slate-300'
                                }`}
                              >
                                <span
                                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                                    item.enabled
                                      ? 'translate-x-4.5'
                                      : 'translate-x-1'
                                  }`}
                                />
                              </button>
                              <span className="text-xs text-slate-600">
                                {item.enabled
                                  ? isBn
                                    ? 'চালু'
                                    : 'On'
                                  : isBn
                                  ? 'বন্ধ'
                                  : 'Off'}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit ${item.title}`}
                                className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                aria-label={`Delete ${item.title}`}
                                className="rounded-md p-2 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[1px]"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white shadow-xl max-h-[90dvh] overflow-y-auto waflow-scroll pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {editing
                  ? isBn
                    ? 'এন্ট্রি এডিট করুন'
                    : 'Edit knowledge entry'
                  : isBn
                  ? 'নতুন নলেজ এন্ট্রি'
                  : 'Add knowledge entry'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-md p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleSaveEntry} className="p-5 space-y-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'প্রশ্ন বা শিরোনাম' : 'Title / Question'}
                </span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., ডেলিভারি চার্জ কত?"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'ক্যাটাগরি' : 'Category'}
                  </span>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as KnowledgeCategory)}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  >
                    {CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn ? 'দাম / ফি (ঐচ্ছিক)' : 'Price / Fee (optional)'}
                  </span>
                  <input
                    type="text"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="e.g., ৳950"
                    className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'ছবির লিংক (ঐচ্ছিক)' : 'Image URL (optional)'}
                </span>
                <input
                  type="text"
                  value={imageUrl}
                  onChange={(e) => setImageUrl(e.target.value)}
                  placeholder="https://... or /images/item.jpg"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
                {isSafeImageSrc(imageUrl) && (
                  <div className="pt-1 flex items-center gap-3">
                    <img
                      src={imageUrl.trim()}
                      alt="Item preview"
                      referrerPolicy="no-referrer"
                      className="h-16 w-16 rounded-lg object-cover border border-slate-200 bg-slate-50"
                    />
                    <span className="text-xs text-slate-500">
                      Image preview shown to customers in chat cards.
                    </span>
                  </div>
                )}
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'সঠিক উত্তর বা বিবরণ' : 'Approved answer / details'}
                </span>
                <textarea
                  required
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Include exact prices, fees, schedules, sizes, or policy rules..."
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[42px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="min-h-[42px] rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 cursor-pointer"
                >
                  {editing
                    ? isBn
                      ? 'আপডেট করুন'
                      : 'Update entry'
                    : isBn
                    ? 'সংরক্ষণ করুন'
                    : 'Save entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
