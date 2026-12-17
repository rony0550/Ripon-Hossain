'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import CatalogView from '@/components/CatalogView';
import type { UiLang } from '@/lib/i18n';
import type {
  CatalogProduct,
  CatalogSourceConfig,
  KnowledgeCategory,
  KnowledgeItem,
} from '@/lib/types';

type KbSubTab = 'faq' | 'catalog' | 'instructions';

interface KnowledgeBaseViewProps {
  items: KnowledgeItem[];
  catalogProducts: CatalogProduct[];
  catalogSource: CatalogSourceConfig;
  systemInstructions: string;
  fallbackMessage: string;
  welcomeMessage: string;
  uiLang?: UiLang;
  onChangeItems: (next: KnowledgeItem[], toastMessage?: string) => void;
  onSaveCatalogSource: (next: CatalogSourceConfig) => Promise<void>;
  onReplaceCatalogProducts: (
    nextProducts: CatalogProduct[],
    toastMsg?: string
  ) => Promise<void>;
  onDeleteCatalogProduct: (productId: string) => Promise<void>;
  onClearCatalog: () => Promise<void>;
  onSaveInstructions: (next: {
    systemInstructions: string;
    fallbackMessage: string;
    welcomeMessage: string;
  }) => void;
}

const CATEGORIES: KnowledgeCategory[] = [
  'FAQ',
  'Policies',
  'Pricing',
  'Products',
  'Hours & Contact',
];

const QUICK_INSTRUCTION_RULES = [
  {
    en: 'If a requested product is missing from the Excel Product Sheet, clearly state it is unavailable and never invent alternatives.',
    bn: 'কাস্টমারের চাওয়া প্রোডাক্ট এক্সেল শিটে না থাকলে স্পষ্টভাবে বলবে প্রোডাক্টটি এভেলেবল নয়।',
  },
  {
    en: 'Verify all FAQ, delivery charges, and return policy answers strictly from the uploaded FAQ PDF and Knowledge entries.',
    bn: 'ডেলিভারি চার্জ, রিটার্ন নীতি ও সাধারণ প্রশ্নের উত্তর আপলোড করা FAQ PDF ও নলেজ বেস যাচাই করে দেবে।',
  },
  {
    en: 'When a customer confirms an order, politely ask for their Full Name, Delivery Address, and Phone Number.',
    bn: 'অর্ডার কনফার্ম করতে চাইলে ভদ্রভাবে কাস্টমারের নাম, ডেলিভারি ঠিকানা ও মোবাইল নম্বর চাইবে।',
  },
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

export default function KnowledgeBaseView({
  items,
  catalogProducts,
  catalogSource,
  systemInstructions,
  fallbackMessage,
  welcomeMessage,
  uiLang = 'en',
  onChangeItems,
  onSaveCatalogSource,
  onReplaceCatalogProducts,
  onDeleteCatalogProduct,
  onClearCatalog,
  onSaveInstructions,
}: KnowledgeBaseViewProps) {
  const isBn = uiLang === 'bn';
  const [subTab, setSubTab] = useState<KbSubTab>('faq');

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

  // PDF upload state
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const [pdfUploading, setPdfUploading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  // Instructions form state
  const [draftInstructions, setDraftInstructions] = useState(systemInstructions);
  const [draftFallback, setDraftFallback] = useState(fallbackMessage);
  const [draftWelcome, setDraftWelcome] = useState(welcomeMessage);

  useEffect(() => {
    setDraftInstructions(systemInstructions);
    setDraftFallback(fallbackMessage);
    setDraftWelcome(welcomeMessage);
  }, [systemInstructions, fallbackMessage, welcomeMessage]);

  const uploadedPdfFiles = useMemo(() => {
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

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfError(null);
    setPdfUploading(true);

    try {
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

      // Replace previous entries from the same filename cleanly or prepend
      const withoutSameFile = items.filter(
        (item) => item.sourceFile !== sourceName
      );
      onChangeItems(
        [...extractedItems, ...withoutSameFile],
        isBn
          ? `"${sourceName}" PDF থেকে ${extractedItems.length}টি FAQ ও তথ্য যোগ হয়েছে।`
          : `Imported ${extractedItems.length} FAQ entries from ${sourceName}.`
      );
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'PDF আপলোড ব্যর্থ হয়েছে।'
          : 'PDF upload failed.'
      );
    } finally {
      setPdfUploading(false);
      e.target.value = '';
    }
  }

  function appendQuickRule(ruleText: string) {
    setDraftInstructions((prev) => {
      const trimmed = prev.trim();
      if (trimmed.includes(ruleText)) return prev;
      return trimmed ? `${trimmed}\n- ${ruleText}` : `- ${ruleText}`;
    });
  }

  function handleSaveInstructionsForm(e: React.FormEvent) {
    e.preventDefault();
    onSaveInstructions({
      systemInstructions: draftInstructions.trim(),
      fallbackMessage: draftFallback.trim(),
      welcomeMessage: draftWelcome.trim(),
    });
  }

  const instructionsDirty =
    draftInstructions.trim() !== systemInstructions.trim() ||
    draftFallback.trim() !== fallbackMessage.trim() ||
    draftWelcome.trim() !== welcomeMessage.trim();

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header + 3-Tab Switcher */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1
            className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {isBn ? 'নলেজ বেস ও প্রোডাক্ট হাব' : 'Knowledge & Catalog Hub'}
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-600">
            {isBn
              ? 'FAQ PDF আপলোড করুন, এক্সেল শিটে প্রোডাক্ট লিস্ট রাখুন এবং এআই-এর ইনস্ট্রাকশন সেট করুন—সব এক জায়গায়।'
              : 'Upload FAQ PDFs, sync your Excel/Google Sheet product list, and manage AI instructions in one place.'}
          </p>
        </div>

        {/* Segmented Sub-Tab Controls */}
        <div
          role="tablist"
          aria-label="Knowledge sections"
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 overflow-x-auto waflow-scroll shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'faq'}
            onClick={() => setSubTab('faq')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'faq'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-emerald-700" />
            <span>{isBn ? 'FAQ ও PDF' : 'FAQ & PDF'}</span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              ({items.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'catalog'}
            onClick={() => setSubTab('catalog')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'catalog'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700" />
            <span>{isBn ? 'এক্সেল প্রোডাক্ট শিট' : 'Product Sheet (Excel)'}</span>
            <span className="font-mono text-[11px] text-slate-400 tabular-nums">
              ({catalogProducts.length})
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'instructions'}
            onClick={() => setSubTab('instructions')}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              subTab === 'instructions'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-700" />
            <span>{isBn ? 'ইনস্ট্রাকশন ও রুলস' : 'AI Instructions'}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: FAQ & PDF DOCUMENTS */}
      {subTab === 'faq' && (
        <div className="space-y-5">
          {/* PDF Upload + Manual Add Card */}
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 shrink-0">
                  <FileText className="h-5 w-5" />
                </div>
                <div className="space-y-0.5">
                  <h2
                    className="text-sm sm:text-base font-semibold text-slate-900"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {isBn
                      ? 'FAQ / ডকুমেন্ট PDF আপলোড করুন'
                      : 'Upload FAQ & Knowledge PDF'}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'আপনার ব্যবসার প্রশ্নোত্তর, ডেলিভারি ও রিটার্ন নীতিমালার PDF আপলোড করলে AI নিজেই তা যাচাই করে উত্তর দেবে।'
                      : 'Upload a PDF containing FAQs, delivery rules, or business policies—AI automatically extracts entries and verifies replies from them.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                <input
                  ref={pdfInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handlePdfUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={pdfUploading}
                  onClick={() => pdfInputRef.current?.click()}
                  className="min-h-[44px] inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  {pdfUploading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {isBn ? 'PDF পড়া হচ্ছে...' : 'Reading PDF...'}
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      {isBn ? 'PDF আপলোড করুন' : 'Upload FAQ PDF'}
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={openNewModal}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2.5 text-xs sm:text-sm font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  {isBn ? 'ম্যানুয়াল এন্ট্রি' : 'Add entry'}
                </button>
              </div>
            </div>

            {pdfError && (
              <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                <span>{pdfError}</span>
              </div>
            )}

            {uploadedPdfFiles.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-1.5">
                <p className="text-[11px] font-medium text-slate-500">
                  {isBn ? 'আপলোড করা PDF ডকুমেন্টসমূহ' : 'Imported PDF sources'}
                </p>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50">
                  {uploadedPdfFiles.map((file) => (
                    <div
                      key={file.name}
                      className="flex items-center justify-between gap-3 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <FileText className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                        <span className="font-medium text-slate-800 truncate">
                          {file.name}
                        </span>
                        <span className="text-slate-400 font-mono tabular-nums shrink-0">
                          · {file.count} {isBn ? 'টি তথ্য' : 'entries'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeletePdfSource(file.name)}
                        className="text-xs font-medium text-red-600 hover:text-red-700 px-2 py-1 rounded hover:bg-red-50 cursor-pointer shrink-0"
                      >
                        {isBn ? 'মুছুন' : 'Remove'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Search + Category Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  isBn
                    ? 'প্রশ্ন, PDF বা পলিসি খুঁজুন...'
                    : 'Search FAQs, PDFs, pricing, policies...'
                }
                className="w-full min-h-[42px] rounded-lg border border-slate-200 bg-white pl-9 pr-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-600"
              />
            </div>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200/60 overflow-x-auto waflow-scroll">
              {['All', ...CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryFilter(cat)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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

          {/* Entries List / Table */}
          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            {filtered.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900">
                  {isBn ? 'কোনো নলেজ এন্ট্রি পাওয়া যায়নি' : 'No knowledge entries found'}
                </p>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {isBn
                    ? 'উপর থেকে একটি FAQ PDF আপলোড করুন অথবা ম্যানুয়ালি প্রশ্নোত্তর ও পলিসি যোগ করুন।'
                    : 'Upload an FAQ PDF above or add pricing, FAQ, or policy entries manually.'}
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Card Rows */}
                <div className="md:hidden divide-y divide-slate-100">
                  {filtered.map((item) => (
                    <div key={item.id} className="p-4 space-y-2.5">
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
                              <span className="text-xs font-mono font-medium text-emerald-700 shrink-0">
                                {item.price}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                            {item.content}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleToggle(item.id)}
                          className="min-h-[36px] text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer truncate text-left"
                        >
                          {[item.category, item.sourceFile, item.enabled ? 'Active' : 'Paused']
                            .filter(Boolean)
                            .join(' · ')}
                        </button>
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

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                        <th className="py-2.5 px-5">
                          {isBn ? 'প্রশ্ন / বিষয় ও উত্তর' : 'Title & details'}
                        </th>
                        <th className="py-2.5 px-5">
                          {isBn ? 'ক্যাটাগরি ও উৎস' : 'Category & source'}
                        </th>
                        <th className="py-2.5 px-5">
                          {isBn ? 'অবস্থা' : 'Status'}
                        </th>
                        <th className="py-2.5 px-5 text-right">
                          {isBn ? 'অ্যাকশন' : 'Actions'}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filtered.map((item) => (
                        <tr key={item.id} className="hover:bg-slate-50/60">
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
                                    <span className="ml-2 text-xs font-mono text-emerald-700">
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
                            {item.sourceFile && (
                              <span className="block text-[11px] text-emerald-700 font-mono truncate max-w-[180px] mt-0.5">
                                {item.sourceFile}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => handleToggle(item.id)}
                              className="text-xs font-medium cursor-pointer text-slate-700 hover:text-slate-900"
                            >
                              {item.enabled ? 'Active' : 'Paused'} ·{' '}
                              <span className="font-mono text-slate-400 tabular-nums">
                                {item.updatedAt}
                              </span>
                            </button>
                          </td>
                          <td className="py-3.5 px-5 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`Edit ${item.title}`}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(item.id)}
                                aria-label={`Delete ${item.title}`}
                                className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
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
      )}

      {/* TAB 2: EXCEL / GOOGLE SHEET PRODUCT CATALOG */}
      {subTab === 'catalog' && (
        <CatalogView
          key={catalogSource.lastSyncedAt || catalogSource.sheetUrl || 'catalog'}
          products={catalogProducts}
          source={catalogSource}
          uiLang={uiLang}
          canManage={true}
          embedded={true}
          onSaveSource={onSaveCatalogSource}
          onReplaceProducts={onReplaceCatalogProducts}
          onDeleteProduct={onDeleteCatalogProduct}
          onClearCatalog={onClearCatalog}
        />
      )}

      {/* TAB 3: AI INSTRUCTIONS & FALLBACK RULES */}
      {subTab === 'instructions' && (
        <form
          onSubmit={handleSaveInstructionsForm}
          className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 space-y-5"
        >
          <div className="space-y-1">
            <h2
              className="text-base sm:text-lg font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn
                ? 'এআই ইনস্ট্রাকশন ও উত্তর দেওয়ার নিয়ম'
                : 'AI Instructions & Grounding Rules'}
            </h2>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'এখানে দেওয়া নির্দেশনা অনুযায়ী AI আপনার PDF FAQ এবং এক্সেল প্রোডাক্ট শিট যাচাই করে কাস্টমারকে উত্তর দেবে।'
                : 'Define exact instructions controlling how the AI verifies FAQs, checks Excel product prices, and responds when an item is unavailable.'}
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700">
              {isBn
                ? 'সিস্টেম ইনস্ট্রাকশন (AI কীভাবে কথা বলবে ও যাচাই করবে)'
                : 'System Instructions'}
            </label>
            <textarea
              rows={6}
              value={draftInstructions}
              onChange={(e) => setDraftInstructions(e.target.value)}
              placeholder={
                isBn
                  ? 'উদাহরণ: সবসময় আপলোড করা FAQ PDF এবং এক্সেল প্রোডাক্ট শিট দেখে উত্তর দাও...'
                  : 'Guide how your agent answers, checks stock/prices, and handles orders...'
              }
              className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
            />
            <div className="space-y-1.5 pt-1">
              <p className="text-[11px] font-medium text-slate-500">
                {isBn
                  ? 'এক ক্লিকে নিয়ম যোগ করুন:'
                  : 'One-click rules to append:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {QUICK_INSTRUCTION_RULES.map((rule) => {
                  const text = isBn ? rule.bn : rule.en;
                  return (
                    <button
                      key={text}
                      type="button"
                      onClick={() => appendQuickRule(text)}
                      className="min-h-[36px] text-left rounded-lg border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-200 px-3 py-1.5 text-xs text-slate-700 transition-colors cursor-pointer"
                    >
                      + {text}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                {isBn
                  ? 'প্রোডাক্ট না থাকলে বা উত্তর জানা না থাকলে কী বলবে (Fallback)'
                  : 'Unavailable / Fallback Reply'}
              </span>
              <textarea
                rows={3}
                value={draftFallback}
                onChange={(e) => setDraftFallback(e.target.value)}
                placeholder={
                  isBn
                    ? 'দুঃখিত, এই প্রোডাক্টটি বর্তমানে আমাদের স্টকে নেই।'
                    : 'Sorry, that product or detail is not currently available.'
                }
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                {isBn
                  ? 'প্রথম স্বাগতম মেসেজ (Welcome Message)'
                  : 'Welcome Greeting'}
              </span>
              <textarea
                rows={3}
                value={draftWelcome}
                onChange={(e) => setDraftWelcome(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </label>
          </div>

          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={!instructionsDirty}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {instructionsDirty
                ? isBn
                  ? 'ইনস্ট্রাকশন সেভ করুন'
                  : 'Save instructions'
                : isBn
                ? 'সেভ করা আছে'
                : 'Saved'}
            </button>
          </div>
        </form>
      )}

      {/* Add / Edit Modal (bottom sheet on mobile) */}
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
                    {isBn ? 'দাম (ঐচ্ছিক)' : 'Price (optional)'}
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
                  {isBn
                    ? 'ছবির লিংক (ঐচ্ছিক)'
                    : 'Product Image URL (optional)'}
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
                      alt="Product preview"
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
                  placeholder="Include exact prices, delivery time, sizes, or policy rules..."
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
                      : 'Save changes'
                    : isBn
                    ? 'যোগ করুন'
                    : 'Add entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
