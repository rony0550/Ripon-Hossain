'use client';

import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Database,
  FileSpreadsheet,
  FileText,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from 'lucide-react';
import type { UiLang } from '@/lib/i18n';
import type {
  CatalogProduct,
  CatalogSourceConfig,
  CatalogSourceEntry,
} from '@/lib/types';

export interface PdfSourceSummary {
  name: string;
  count: number;
}

interface CatalogViewProps {
  products: CatalogProduct[];
  source: CatalogSourceConfig;
  pdfFiles?: PdfSourceSummary[];
  uiLang: UiLang;
  canManage: boolean;
  onRemoveSource: (sourceId: string) => Promise<void>;
  onClearCatalog: () => Promise<void>;
  onTriggerUpload?: () => void;
  onRemovePdfFile?: (fileName: string) => void;
}

export default function CatalogView({
  products,
  source,
  pdfFiles = [],
  uiLang,
  canManage,
  onRemoveSource,
  onClearCatalog,
  onTriggerUpload,
  onRemovePdfFile,
}: CatalogViewProps) {
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);

  const isBn = uiLang === 'bn';

  const connectedSources = useMemo<CatalogSourceEntry[]>(() => {
    if (Array.isArray(source.sources) && source.sources.length > 0) {
      return source.sources;
    }
    if (source.sheetUrl.trim()) {
      return [
        {
          id: 'sheet_primary',
          name: 'Google Sheet / CSV Link',
          kind: 'sheet',
          url: source.sheetUrl.trim(),
          autoSync: source.autoSync,
          columns: [],
          rowCount: products.length,
          lastSyncedAt: source.lastSyncedAt || new Date().toISOString(),
        },
      ];
    }
    if (products.length > 0) {
      return [
        {
          id: 'legacy_import',
          name: isBn ? 'পূর্বের সংযুক্ত শিট ডাটা' : 'Imported Data Sheet',
          kind: 'file',
          columns: [],
          rowCount: products.length,
          lastSyncedAt: source.lastSyncedAt || new Date().toISOString(),
        },
      ];
    }
    return [];
  }, [source, products.length, isBn]);

  const totalConnectedCount = connectedSources.length + pdfFiles.length;

  async function handleRemoveSourceClick(sourceId: string) {
    if (!canManage) return;
    setRemovingId(sourceId);
    try {
      await fetch('/api/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'remove-source', sourceId }),
      }).catch(() => undefined);

      await onRemoveSource(sourceId);
    } finally {
      setRemovingId(null);
    }
  }

  async function handleClearAllClick() {
    if (!canManage) return;
    setClearing(true);
    try {
      await fetch('/api/catalog/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      }).catch(() => undefined);

      await onClearCatalog();
    } finally {
      setClearing(false);
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 border-b border-slate-200">
        <div className="flex items-center gap-2.5">
          <Database className="h-4.5 w-4.5 text-emerald-700 shrink-0" />
          <div>
            <h2
              className="text-sm sm:text-base font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn ? 'সংযুক্ত ফাইলসমূহ' : 'Uploaded files & documents'}{' '}
              <span className="font-mono text-xs font-normal text-slate-500 tabular-nums">
                ({totalConnectedCount})
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'আপলোড করা PDF ও Excel/CSV ফাইলের সব ডাটা ব্যাকএন্ড ডাটাবেজে সংরক্ষিত আছে।'
                : 'All uploaded PDFs and Excel/CSV files are saved in the backend database for AI replies.'}
            </p>
          </div>
        </div>

        {canManage && connectedSources.length > 0 && (
          <button
            type="button"
            disabled={clearing}
            onClick={() => void handleClearAllClick()}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {clearing
              ? isBn
                ? 'মুছে ফেলা হচ্ছে...'
                : 'Clearing...'
              : isBn
              ? 'সব শিট মুছুন'
              : 'Clear sheets'}
          </button>
        )}
      </div>

      {totalConnectedCount === 0 ? (
        <div className="px-5 py-8 text-center space-y-3">
          <FileSpreadsheet className="h-8 w-8 text-slate-300 mx-auto" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-800">
              {isBn
                ? 'এখনো কোনো PDF বা Excel ফাইল আপলোড করা হয়নি'
                : 'No PDF or Excel files uploaded yet'}
            </p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              {isBn
                ? 'উপরের "ফাইল আপলোড" বাটন থেকে PDF, Excel বা CSV ফাইল যোগ করুন।'
                : 'Use the Upload File button above to attach PDF, Excel, or CSV data.'}
            </p>
          </div>
          {canManage && onTriggerUpload && (
            <button
              type="button"
              onClick={onTriggerUpload}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <Upload className="h-3.5 w-3.5" />
              {isBn ? 'ফাইল আপলোড করুন' : 'Upload file'}
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-100">
          {connectedSources.map((entry) => (
            <div
              key={`src_${entry.id}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/60 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 shrink-0 mt-0.5">
                  {entry.kind === 'sheet' ? (
                    <Link2 className="h-4 w-4" />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 truncate max-w-full">
                    {entry.name}
                  </p>
                  <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      {isBn ? 'ডাটাবেজে সেভ আছে' : 'Saved in database'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {isBn ? 'আপডেট:' : 'Uploaded:'}{' '}
                      {new Date(entry.lastSyncedAt).toLocaleString()}
                    </span>
                  </p>
                </div>
              </div>

              {canManage && (
                <button
                  type="button"
                  disabled={removingId === entry.id}
                  onClick={() => void handleRemoveSourceClick(entry.id)}
                  className="self-start sm:self-center min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 hover:border-red-200 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {removingId === entry.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                  {isBn ? 'মুছুন' : 'Remove'}
                </button>
              )}
            </div>
          ))}

          {pdfFiles.map((file) => (
            <div
              key={`pdf_${file.name}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50/60 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 shrink-0 mt-0.5">
                  <FileText className="h-4 w-4" />
                </div>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-semibold text-slate-900 truncate max-w-full">
                    {file.name}
                  </p>
                  <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                      {isBn ? 'PDF ডকুমেন্ট সংযুক্ত' : 'PDF document indexed'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {file.count} {isBn ? 'টি FAQ এন্ট্রি' : 'FAQ entries'}
                    </span>
                  </p>
                </div>
              </div>

              {canManage && onRemovePdfFile && (
                <button
                  type="button"
                  onClick={() => onRemovePdfFile(file.name)}
                  className="self-start sm:self-center min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 hover:border-red-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isBn ? 'মুছুন' : 'Remove'}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
