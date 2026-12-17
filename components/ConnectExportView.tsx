'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import {
  AlertCircle,
  Check,
  Copy,
  Cpu,
  Download,
  Globe,
  Key,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { UI_STRINGS, type UiLang } from '@/lib/i18n';
import {
  CUSTOM_MODEL_SENTINEL,
  DEFAULT_ROUTER_MESH_ENDPOINT,
  DEFAULT_ROUTER_MESH_MODEL,
  ROUTER_MESH_MODELS,
  type RouterMeshPublicStatus,
} from '@/lib/ai-router-shared';
import type { AgentConfig } from '@/lib/types';

interface ConnectExportViewProps {
  uiLang: UiLang;
  agentConfig: AgentConfig;
}

export default function ConnectExportView({
  uiLang,
  agentConfig,
}: ConnectExportViewProps) {
  const t = UI_STRINGS[uiLang].connect;
  const isBn = uiLang === 'bn';

  // WhatsApp Cloud API Vault state
  const [accessToken, setAccessToken] = useState('');
  const [phoneNumberId, setPhoneNumberId] = useState('');
  const [verifyToken, setVerifyToken] = useState('waflow_secure_verify_token_2026');
  const [saving, setSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('/api/whatsapp/webhook');

  // Router Mesh AI Engine state
  const [routerEnabled, setRouterEnabled] = useState(false);
  const [routerEndpoint, setRouterEndpoint] = useState(
    DEFAULT_ROUTER_MESH_ENDPOINT
  );
  const [routerApiKey, setRouterApiKey] = useState('');
  const [selectedPresetModel, setSelectedPresetModel] = useState(
    DEFAULT_ROUTER_MESH_MODEL
  );
  const [customModel, setCustomModel] = useState('');
  const [routerStatus, setRouterStatus] = useState<RouterMeshPublicStatus>({
    enabled: false,
    endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
    model: DEFAULT_ROUTER_MESH_MODEL,
    hasApiKey: false,
    apiKeyMasked: null,
    source: 'none',
  });
  const [routerSaving, setRouterSaving] = useState(false);
  const [routerBanner, setRouterBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const effectiveModel =
    selectedPresetModel === CUSTOM_MODEL_SENTINEL
      ? customModel.trim() || DEFAULT_ROUTER_MESH_MODEL
      : selectedPresetModel;

  function applyStatusToForm(status: RouterMeshPublicStatus) {
    setRouterStatus(status);
    setRouterEnabled(status.enabled);
    setRouterEndpoint(status.endpointUrl || DEFAULT_ROUTER_MESH_ENDPOINT);

    const matchedPreset = ROUTER_MESH_MODELS.some((m) => m.id === status.model);
    if (matchedPreset) {
      setSelectedPresetModel(status.model);
      setCustomModel('');
    } else if (status.model) {
      setSelectedPresetModel(CUSTOM_MODEL_SENTINEL);
      setCustomModel(status.model);
    } else {
      setSelectedPresetModel(DEFAULT_ROUTER_MESH_MODEL);
      setCustomModel('');
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWebhookUrl(`${window.location.origin}/api/whatsapp/webhook`);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function loadRouterStatus() {
      try {
        const res = await fetch('/api/ai-router', { cache: 'no-store' });
        const serverStatus = res.ok
          ? ((await res.json()) as RouterMeshPublicStatus)
          : null;

        if (active && serverStatus && serverStatus.hasApiKey) {
          applyStatusToForm(serverStatus);
          return;
        }

        // Hydrate from Firestore encrypted vault if server restarted
        const snap = await getDoc(doc(db, 'secrets', 'aiRouter'));
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          if (data.encryptedApiKey) {
            const syncRes = await fetch('/api/ai-router', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'sync',
                enabled: data.enabled,
                endpointUrl: data.endpointUrl,
                model: data.model,
                encryptedApiKey: data.encryptedApiKey,
                apiKeyMasked: data.apiKeyMasked,
                updatedAt: data.updatedAt,
              }),
            });
            if (syncRes.ok && active) {
              const synced = (await syncRes.json()) as {
                status: RouterMeshPublicStatus;
              };
              applyStatusToForm(synced.status);
              return;
            }
          }
        }

        if (active && serverStatus) {
          applyStatusToForm(serverStatus);
        }
      } catch {
        // Keep initial defaults
      }
    }

    void loadRouterStatus();
    return () => {
      active = false;
    };
  }, []);

  const handleSaveRouterMesh = async (e: React.FormEvent) => {
    e.preventDefault();
    setRouterSaving(true);
    setRouterBanner(null);

    try {
      const res = await fetch('/api/ai-router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          enabled: routerEnabled,
          endpointUrl: routerEndpoint.trim() || DEFAULT_ROUTER_MESH_ENDPOINT,
          model: effectiveModel,
          apiKey: routerApiKey,
        }),
      });

      const payload = (await res.json()) as {
        status?: RouterMeshPublicStatus;
        clientRecord?: Record<string, unknown>;
        error?: string;
      };

      if (!res.ok || !payload.status) {
        throw new Error(
          payload.error ||
            (isBn
              ? 'রাউটার মেশ কনফিগারেশন সেভ করা যায়নি।'
              : 'Failed to save Router Mesh configuration.')
        );
      }

      if (payload.clientRecord) {
        try {
          await setDoc(doc(db, 'secrets', 'aiRouter'), payload.clientRecord);
        } catch (fsErr) {
          console.warn('Could not mirror Router Mesh vault to Firestore:', fsErr);
        }
      }

      applyStatusToForm(payload.status);
      setRouterApiKey('');
      setRouterBanner({
        type: 'success',
        text: payload.status.enabled
          ? isBn
            ? `রাউটার মেশ (${payload.status.model}) চালু ও অ্যাপ্লাই হয়েছে।`
            : `Router Mesh enabled and applied with model ${payload.status.model}.`
          : isBn
          ? 'রাউটার মেশ তথ্য সেভ হয়েছে (বর্তমানে বিল্ট-ইন Gemini চালু আছে)।'
          : 'Router Mesh credentials saved (built-in Gemini remains active while toggle is off).',
      });
    } catch (err) {
      setRouterBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isBn
            ? 'রাউটার মেশ সেভ করতে সমস্যা হয়েছে।'
            : 'Error saving Router Mesh configuration.',
      });
    } finally {
      setRouterSaving(false);
    }
  };

  const handleClearRouterMesh = async () => {
    setRouterSaving(true);
    setRouterBanner(null);
    try {
      const res = await fetch('/api/ai-router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear' }),
      });
      const data = (await res.json()) as { status?: RouterMeshPublicStatus };
      try {
        await deleteDoc(doc(db, 'secrets', 'aiRouter'));
      } catch {
        // Ignore Firestore delete issue if not present
      }
      if (data.status) {
        applyStatusToForm(data.status);
      }
      setRouterApiKey('');
      setRouterBanner({
        type: 'success',
        text: isBn
          ? 'রাউটার মেশ API মুছে ফেলা হয়েছে। বিল্ট-ইন Gemini ব্যবহার হচ্ছে।'
          : 'Router Mesh credentials cleared. Using built-in Gemini.',
      });
    } finally {
      setRouterSaving(false);
    }
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/whatsapp/vault', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ accessToken, phoneNumberId, verifyToken }),
      });
      if (res.ok) {
        const encryptedPayload = (await res.json()) as Record<string, unknown>;
        try {
          await setDoc(doc(db, 'secrets', 'whatsapp'), {
            encryptedAccessToken: encryptedPayload.encryptedAccessToken,
            encryptedVerifyToken: encryptedPayload.encryptedVerifyToken,
            phoneNumberId: encryptedPayload.phoneNumberId,
            apiVersion: encryptedPayload.apiVersion,
            updatedAt: new Date().toISOString(),
          });
        } catch (fsErr) {
          console.warn('Could not save WhatsApp vault to Firestore:', fsErr);
        }
        setSavedSuccess(true);
        setTimeout(() => setSavedSuccess(false), 3000);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const copyWebhookUrl = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(webhookUrl);
      setCopiedWebhook(true);
      setTimeout(() => setCopiedWebhook(false), 2000);
    }
  };

  const handleExportJson = () => {
    const bundle = {
      version: '1.0.0',
      exportedAt: new Date().toISOString(),
      config: agentConfig,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waflow-agent-config-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-4xl space-y-5 sm:space-y-6">
      <div>
        <h1
          className="text-2xl font-semibold tracking-tight text-slate-900"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {t.title}
        </h1>
        <p className="text-sm text-slate-600 mt-1">{t.subtitle}</p>
      </div>

      {/* Router Mesh External AI Engine Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-1">
            <h2
              className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <Cpu className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
              <span>
                {isBn
                  ? 'রাউটার মেশ AI ইঞ্জিন (Custom API ও মডেল)'
                  : 'Router Mesh AI Engine (API & Model)'}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'আপনার Router Mesh ওয়েবসাইটের API কী পেস্ট করুন এবং ডান পাশে পছন্দের মডেল (যেমন Gemini 1.5 Flash Lite, 3.5 Flash Lite বা Hydrogen) সিলেক্ট করে চ্যাটবটে অ্যাপ্লাই করুন।'
                : 'Paste your Router Mesh API key on the left, choose your model on the right (Gemini 1.5 Flash Lite, 3.5 Flash Lite, Hydrogen, or custom), and apply it to Live Simulator & WhatsApp auto-replies.'}
            </p>
          </div>

          <label className="inline-flex items-center gap-2.5 self-start shrink-0 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={routerEnabled}
              onChange={(e) => setRouterEnabled(e.target.checked)}
              className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
            />
            <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">
              {routerEnabled
                ? isBn
                  ? 'রাউটার মেশ চালু'
                  : 'Router Mesh ON'
                : isBn
                ? 'রাউটার মেশ বন্ধ'
                : 'Router Mesh OFF'}
            </span>
          </label>
        </div>

        {routerBanner && (
          <div
            className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs sm:text-sm ${
              routerBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {routerBanner.type === 'success' ? (
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
            )}
            <span>{routerBanner.text}</span>
          </div>
        )}

        <form onSubmit={handleSaveRouterMesh} className="space-y-4">
          {/* Endpoint URL */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {isBn
                ? 'রাউটার মেশ Endpoint URL (POST)'
                : 'Router Mesh Completion Endpoint (POST)'}
            </label>
            <input
              type="url"
              value={routerEndpoint}
              onChange={(e) => setRouterEndpoint(e.target.value)}
              placeholder={DEFAULT_ROUTER_MESH_ENDPOINT}
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono text-slate-800 focus:border-emerald-600 focus:outline-none"
            />
          </div>

          {/* Left: API Key paste input | Right: Model Selector */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            <div className="md:col-span-7">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-medium text-slate-700">
                  {isBn
                    ? 'রাউটার মেশ API Key (এখানে পেস্ট করুন)'
                    : 'Router Mesh API Key'}
                </label>
                {routerStatus.hasApiKey && routerStatus.apiKeyMasked && (
                  <span className="text-[11px] font-mono text-emerald-700">
                    {isBn ? 'সেভ আছে:' : 'Saved:'} {routerStatus.apiKeyMasked}
                  </span>
                )}
              </div>
              <input
                type="password"
                value={routerApiKey}
                onChange={(e) => setRouterApiKey(e.target.value)}
                autoComplete="off"
                placeholder={
                  routerStatus.hasApiKey
                    ? isBn
                      ? 'নতুন কী পেস্ট না করলে আগের সেভ করা কী ব্যবহার হবে'
                      : 'Leave blank to keep saved key, or paste new rm_live_...'
                    : 'rm_live_your_api_key'
                }
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono focus:border-emerald-600 focus:outline-none"
              />
            </div>

            <div className="md:col-span-5">
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {isBn ? 'মডেল সিলেক্ট করুন' : 'Select AI Model'}
              </label>
              <select
                value={selectedPresetModel}
                onChange={(e) => setSelectedPresetModel(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm bg-white text-slate-900 focus:border-emerald-600 focus:outline-none"
              >
                {ROUTER_MESH_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label} ({m.providerNote})
                  </option>
                ))}
                <option value={CUSTOM_MODEL_SENTINEL}>
                  {isBn
                    ? 'কাস্টম মডেল আইডি লিখুন...'
                    : 'Custom model ID...'}
                </option>
              </select>
            </div>
          </div>

          {selectedPresetModel === CUSTOM_MODEL_SENTINEL && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {isBn ? 'কাস্টম মডেল আইডি' : 'Custom Model ID'}
              </label>
              <input
                type="text"
                value={customModel}
                onChange={(e) => setCustomModel(e.target.value)}
                placeholder="e.g., google/gemini-3.5-flash-lite or hydrogen"
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono focus:border-emerald-600 focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <div>
              {routerStatus.hasApiKey && (
                <button
                  type="button"
                  disabled={routerSaving}
                  onClick={() => void handleClearRouterMesh()}
                  className="w-full sm:w-auto min-h-[42px] px-3.5 py-2 border border-red-200 hover:bg-red-50 rounded-lg text-xs font-medium text-red-700 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isBn ? 'কী মুছুন' : 'Clear Key'}
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={routerSaving}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {routerSaving && <Loader2 className="h-4 w-4 animate-spin" />}
              {routerSaving
                ? isBn
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : isBn
                ? 'সেভ ও অ্যাপ্লাই করুন'
                : 'Save & Apply'}
            </button>
          </div>
        </form>
      </div>

      {savedSuccess && (
        <div className="flex items-center gap-2 p-4 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-sm">
          <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>{t.savedBadge}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="space-y-1">
          <h2
            className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Key className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
            <span>{t.vaultTitle}</span>
          </h2>
          <p className="text-xs text-slate-500">{t.vaultEncryptedNote}</p>
        </div>

        <form onSubmit={handleSaveVault} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {t.accessTokenLabel}
            </label>
            <input
              type="password"
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
              placeholder="EAA..."
              className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono focus:border-emerald-600 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.phoneNumberIdLabel}
              </label>
              <input
                type="text"
                value={phoneNumberId}
                onChange={(e) => setPhoneNumberId(e.target.value)}
                placeholder="1092834756"
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono focus:border-emerald-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                {t.verifyTokenLabel}
              </label>
              <input
                type="text"
                value={verifyToken}
                onChange={(e) => setVerifyToken(e.target.value)}
                className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono focus:border-emerald-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-sm font-medium transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {saving ? t.saving : t.saveCredentials}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2
            className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Globe className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
            <span>{t.webhookTitle}</span>
          </h2>
          <p className="text-xs text-slate-500">{t.webhookSubtitle}</p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            readOnly
            value={webhookUrl}
            className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-sm font-mono bg-slate-50 text-slate-700 truncate"
          />
          <button
            type="button"
            onClick={copyWebhookUrl}
            className="min-h-[44px] px-4 py-2 border border-slate-200 hover:bg-slate-50 rounded-lg text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
          >
            {copiedWebhook ? (
              <Check className="h-4 w-4 text-emerald-600" />
            ) : (
              <Copy className="h-4 w-4" />
            )}
            {copiedWebhook ? t.copied : t.copyUrl}
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2
            className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <Download className="h-4.5 w-4.5 text-emerald-600 shrink-0" />
            <span>{t.bundleTitle}</span>
          </h2>
          <p className="text-xs text-slate-500">{t.bundleSubtitle}</p>
        </div>
        <button
          type="button"
          onClick={handleExportJson}
          className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 border border-slate-200 hover:bg-slate-50 rounded-lg text-sm font-medium text-slate-700 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          <Download className="h-4 w-4 text-slate-500" />
          {t.exportBtn}
        </button>
      </div>
    </div>
  );
}
