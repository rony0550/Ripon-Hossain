'use client';

import { useEffect, useState } from 'react';
import { doc, getDoc, setDoc, deleteDoc } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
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
  DEFAULT_AI_PROVIDER,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_ROUTER_MESH_ENDPOINT,
  DEFAULT_ROUTER_MESH_MODEL,
  GEMINI_MODELS,
  ROUTER_MESH_MODELS,
  type AiProvider,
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
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [waVaultStatus, setWaVaultStatus] = useState<{
    configured: boolean;
    phoneNumberId: string | null;
    accessTokenMasked: string | null;
  } | null>(null);
  const [copiedWebhook, setCopiedWebhook] = useState(false);
  const [webhookUrl, setWebhookUrl] = useState('/api/whatsapp/webhook');

  // Dual AI Engine state (Router Mesh + Gemini)
  const [activeProvider, setActiveProvider] =
    useState<AiProvider>(DEFAULT_AI_PROVIDER);

  // Router Mesh fields
  const [routerEndpoint, setRouterEndpoint] = useState(
    DEFAULT_ROUTER_MESH_ENDPOINT
  );
  const [routerApiKey, setRouterApiKey] = useState('');
  const [selectedPresetModel, setSelectedPresetModel] = useState(
    DEFAULT_ROUTER_MESH_MODEL
  );
  const [customModel, setCustomModel] = useState('');

  // Gemini fields
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [selectedGeminiModel, setSelectedGeminiModel] =
    useState(DEFAULT_GEMINI_MODEL);
  const [customGeminiModel, setCustomGeminiModel] = useState('');

  const [routerStatus, setRouterStatus] = useState<RouterMeshPublicStatus>({
    activeProvider: DEFAULT_AI_PROVIDER,
    enabled: false,
    endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
    model: DEFAULT_ROUTER_MESH_MODEL,
    hasApiKey: false,
    apiKeyMasked: null,
    geminiModel: DEFAULT_GEMINI_MODEL,
    hasGeminiApiKey: false,
    geminiApiKeyMasked: null,
    geminiEnvConfigured: false,
    source: 'none',
  });
  const [routerSaving, setRouterSaving] = useState(false);
  const [routerBanner, setRouterBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const effectiveRouterModel =
    selectedPresetModel === CUSTOM_MODEL_SENTINEL
      ? customModel.trim() || DEFAULT_ROUTER_MESH_MODEL
      : selectedPresetModel;

  const effectiveGeminiModel =
    selectedGeminiModel === CUSTOM_MODEL_SENTINEL
      ? customGeminiModel.trim() || DEFAULT_GEMINI_MODEL
      : selectedGeminiModel;

  function applyStatusToForm(status: RouterMeshPublicStatus) {
    setRouterStatus(status);
    setActiveProvider(
      status.activeProvider === 'router-mesh' || status.enabled
        ? 'router-mesh'
        : 'gemini'
    );
    setRouterEndpoint(status.endpointUrl || DEFAULT_ROUTER_MESH_ENDPOINT);

    const matchedRouterPreset = ROUTER_MESH_MODELS.some(
      (m) => m.id === status.model
    );
    if (matchedRouterPreset) {
      setSelectedPresetModel(status.model);
      setCustomModel('');
    } else if (status.model) {
      setSelectedPresetModel(CUSTOM_MODEL_SENTINEL);
      setCustomModel(status.model);
    } else {
      setSelectedPresetModel(DEFAULT_ROUTER_MESH_MODEL);
      setCustomModel('');
    }

    const matchedGeminiPreset = GEMINI_MODELS.some(
      (m) => m.id === status.geminiModel
    );
    if (matchedGeminiPreset) {
      setSelectedGeminiModel(status.geminiModel);
      setCustomGeminiModel('');
    } else if (status.geminiModel) {
      setSelectedGeminiModel(CUSTOM_MODEL_SENTINEL);
      setCustomGeminiModel(status.geminiModel);
    } else {
      setSelectedGeminiModel(DEFAULT_GEMINI_MODEL);
      setCustomGeminiModel('');
    }
  }

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWebhookUrl(`${window.location.origin}/api/whatsapp/webhook`);
    }

    let active = true;
    async function loadWhatsAppStatus() {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        const res = await fetch('/api/whatsapp/vault', {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        if (res.ok && active) {
          const data = (await res.json()) as {
            configured: boolean;
            phoneNumberId: string | null;
            accessTokenMasked: string | null;
          };
          setWaVaultStatus(data);
          if (data.phoneNumberId) {
            setPhoneNumberId((prev) => prev || data.phoneNumberId || '');
          }
        }
      } catch {
        // Ignore
      }
    }
    void loadWhatsAppStatus();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    async function loadRouterStatus() {
      try {
        const res = await fetch('/api/ai-router', { cache: 'no-store' });
        const serverStatus = res.ok
          ? ((await res.json()) as RouterMeshPublicStatus)
          : null;

        if (
          active &&
          serverStatus &&
          (serverStatus.hasApiKey || serverStatus.hasGeminiApiKey)
        ) {
          applyStatusToForm(serverStatus);
          return;
        }

        // Hydrate from Firestore encrypted vault if server restarted
        const snap = await getDoc(doc(db, 'secrets', 'aiRouter'));
        if (snap.exists()) {
          const data = snap.data() as Record<string, unknown>;
          if (data.encryptedApiKey || data.encryptedGeminiApiKey) {
            const syncRes = await fetch('/api/ai-router', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'sync',
                activeProvider: data.activeProvider,
                enabled: data.enabled,
                endpointUrl: data.endpointUrl,
                model: data.model,
                encryptedApiKey: data.encryptedApiKey,
                apiKeyMasked: data.apiKeyMasked,
                geminiModel: data.geminiModel,
                encryptedGeminiApiKey: data.encryptedGeminiApiKey,
                geminiApiKeyMasked: data.geminiApiKeyMasked,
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

  const handleSaveAiProviders = async (e: React.FormEvent) => {
    e.preventDefault();
    setRouterSaving(true);
    setRouterBanner(null);

    try {
      const res = await fetch('/api/ai-router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'save',
          activeProvider,
          enabled: activeProvider === 'router-mesh',
          endpointUrl: routerEndpoint.trim() || DEFAULT_ROUTER_MESH_ENDPOINT,
          model: effectiveRouterModel,
          apiKey: routerApiKey,
          geminiModel: effectiveGeminiModel,
          geminiApiKey,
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
              ? 'AI প্রোভাইডার কনফিগারেশন সেভ করা যায়নি।'
              : 'Failed to save AI provider configuration.')
        );
      }

      if (payload.clientRecord) {
        try {
          await setDoc(doc(db, 'secrets', 'aiRouter'), payload.clientRecord);
        } catch (fsErr) {
          console.warn('Could not mirror AI provider vault to Firestore:', fsErr);
        }
      }

      applyStatusToForm(payload.status);
      setRouterApiKey('');
      setGeminiApiKey('');
      setRouterBanner({
        type: 'success',
        text:
          payload.status.activeProvider === 'router-mesh'
            ? isBn
              ? `Router Mesh (${payload.status.model}) অ্যাক্টিভ ও অ্যাপ্লাই হয়েছে।`
              : `Router Mesh enabled and applied with model ${payload.status.model}.`
            : isBn
            ? `Gemini (${payload.status.geminiModel}) অ্যাক্টিভ ও অ্যাপ্লাই হয়েছে।`
            : `Gemini enabled and applied with model ${payload.status.geminiModel}.`,
      });
    } catch (err) {
      setRouterBanner({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : isBn
            ? 'AI প্রোভাইডার সেভ করতে সমস্যা হয়েছে।'
            : 'Error saving AI provider configuration.',
      });
    } finally {
      setRouterSaving(false);
    }
  };

  const handleClearProviderKey = async (
    target: 'router-mesh' | 'gemini'
  ) => {
    setRouterSaving(true);
    setRouterBanner(null);
    try {
      const res = await fetch('/api/ai-router', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'clear', target }),
      });
      const data = (await res.json()) as { status?: RouterMeshPublicStatus };
      if (
        data.status &&
        !data.status.hasApiKey &&
        !data.status.hasGeminiApiKey
      ) {
        try {
          await deleteDoc(doc(db, 'secrets', 'aiRouter'));
        } catch {
          // Ignore Firestore delete issue if not present
        }
      }
      if (data.status) {
        applyStatusToForm(data.status);
      }
      if (target === 'router-mesh') {
        setRouterApiKey('');
      } else {
        setGeminiApiKey('');
      }
      setRouterBanner({
        type: 'success',
        text:
          target === 'router-mesh'
            ? isBn
              ? 'রাউটার মেশ API কী মুছে ফেলা হয়েছে।'
              : 'Router Mesh API key cleared.'
            : isBn
            ? 'কাস্টম Gemini API কী মুছে ফেলা হয়েছে।'
            : 'Custom Gemini API key cleared.',
      });
    } finally {
      setRouterSaving(false);
    }
  };

  const handleSaveVault = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setVaultError(null);
    setSavedSuccess(false);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch('/api/whatsapp/vault', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ accessToken, phoneNumberId, verifyToken }),
      });
      const encryptedPayload = (await res.json()) as Record<string, unknown>;
      if (!res.ok) {
        throw new Error(
          typeof encryptedPayload.error === 'string'
            ? encryptedPayload.error
            : isBn
            ? 'হোয়াটসঅ্যাপ তথ্য সেভ করা যায়নি।'
            : 'Failed to save WhatsApp credentials.'
        );
      }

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

      setWaVaultStatus({
        configured: true,
        phoneNumberId: String(encryptedPayload.phoneNumberId || phoneNumberId),
        accessTokenMasked:
          typeof encryptedPayload.accessTokenMasked === 'string'
            ? encryptedPayload.accessTokenMasked
            : null,
      });
      setAccessToken('');
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err) {
      setVaultError(
        err instanceof Error
          ? err.message
          : isBn
          ? 'হোয়াটসঅ্যাপ তথ্য সেভ করতে সমস্যা হয়েছে।'
          : 'Unable to save WhatsApp credentials.'
      );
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

      {/* Dual AI Engine Card: Router Mesh + Gemini */}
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
                  ? 'AI ইঞ্জিন প্রোভাইডার (রাউটার মেশ ও জেমিনি)'
                  : 'AI Engine Providers (Router Mesh & Gemini)'}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {isBn
                ? 'সিলেক্ট মেনু থেকে পছন্দের প্রোভাইডার (Gemini বা Router Mesh) বেছে নিন, নিচের বক্সে API কী ও মডেল দিয়ে "সেভ ও অ্যাপ্লাই করুন" ক্লিক করুন।'
                : 'Select your preferred provider (Gemini or Router Mesh) from the menu, enter its API key and model below, and click Save & Apply.'}
            </p>
          </div>

          <div className="shrink-0 min-w-[210px]">
            <label
              htmlFor="active-ai-provider"
              className="block text-[11px] font-medium text-slate-500 mb-1"
            >
              {isBn ? 'প্রোভাইডার সিলেক্ট করুন' : 'Select AI Provider'}
            </label>
            <select
              id="active-ai-provider"
              value={activeProvider}
              onChange={(e) =>
                setActiveProvider(
                  e.target.value === 'router-mesh' ? 'router-mesh' : 'gemini'
                )
              }
              className="w-full px-3 py-2 border border-emerald-200 rounded-lg text-xs font-semibold bg-emerald-50 text-emerald-900 focus:border-emerald-600 focus:outline-none cursor-pointer"
            >
              <option value="gemini">
                {isBn ? 'Gemini (Google AI)' : 'Gemini (Google AI)'}
              </option>
              <option value="router-mesh">
                {isBn ? 'Router Mesh (Custom API)' : 'Router Mesh (Custom API)'}
              </option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600">
          <span>
            {isBn ? 'বর্তমানে সেট করা:' : 'Currently active:'}{' '}
            <strong className="font-semibold text-slate-900">
              {routerStatus.activeProvider === 'router-mesh'
                ? `Router Mesh · ${routerStatus.model}`
                : `Gemini · ${routerStatus.geminiModel}`}
            </strong>
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            {routerStatus.activeProvider === 'router-mesh'
              ? routerStatus.hasApiKey
                ? isBn
                  ? `API সেভ আছে (${routerStatus.apiKeyMasked})`
                  : `Saved (${routerStatus.apiKeyMasked})`
                : isBn
                ? 'API কী প্রয়োজন'
                : 'Key needed'
              : routerStatus.hasGeminiApiKey
              ? isBn
                ? `API সেভ আছে (${routerStatus.geminiApiKeyMasked})`
                : `Saved (${routerStatus.geminiApiKeyMasked})`
              : routerStatus.geminiEnvConfigured
              ? isBn
                ? 'সার্ভার Gemini সক্রিয়'
                : 'Server env active'
              : isBn
              ? 'API কী দিন'
              : 'Add API key below'}
          </span>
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

        <form onSubmit={handleSaveAiProviders} className="space-y-4">
          {activeProvider === 'router-mesh' ? (
            <>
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
                  className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono bg-white text-slate-800 focus:border-emerald-600 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-7">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      {isBn
                        ? 'রাউটার মেশ API Key'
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
                          ? 'নতুন কী না দিলে আগের সেভ করা কী থাকবে'
                          : 'Leave blank to keep saved key, or paste new rm_live_...'
                        : 'rm_live_your_api_key'
                    }
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono bg-white focus:border-emerald-600 focus:outline-none"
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
                    {isBn
                      ? 'কাস্টম রাউটার মেশ মডেল আইডি'
                      : 'Custom Router Mesh Model ID'}
                  </label>
                  <input
                    type="text"
                    value={customModel}
                    onChange={(e) => setCustomModel(e.target.value)}
                    placeholder="e.g., google/gemini-3.5-flash-lite or hydrogen"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
                <div className="md:col-span-7">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-slate-700">
                      {isBn ? 'জেমিনি API Key' : 'Gemini API Key'}
                    </label>
                    {routerStatus.hasGeminiApiKey &&
                    routerStatus.geminiApiKeyMasked ? (
                      <span className="text-[11px] font-mono text-emerald-700">
                        {isBn ? 'সেভ আছে:' : 'Saved:'}{' '}
                        {routerStatus.geminiApiKeyMasked}
                      </span>
                    ) : routerStatus.geminiEnvConfigured ? (
                      <span className="text-[11px] font-mono text-slate-500">
                        {isBn ? 'সার্ভার env সংযুক্ত' : 'Server env configured'}
                      </span>
                    ) : null}
                  </div>
                  <input
                    type="password"
                    value={geminiApiKey}
                    onChange={(e) => setGeminiApiKey(e.target.value)}
                    autoComplete="off"
                    placeholder={
                      routerStatus.hasGeminiApiKey
                        ? isBn
                          ? 'নতুন কী না দিলে আগের সেভ করা কী থাকবে'
                          : 'Leave blank to keep saved key, or paste AIza...'
                        : routerStatus.geminiEnvConfigured
                        ? isBn
                          ? 'ঐচ্ছিক: নিজস্ব AIza... কী ব্যবহার করতে পেস্ট করুন'
                          : 'Optional: paste AIza... to override server key'
                        : 'AIzaSy...'
                    }
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>

                <div className="md:col-span-5">
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {isBn ? 'মডেল সিলেক্ট করুন' : 'Select AI Model'}
                  </label>
                  <select
                    value={selectedGeminiModel}
                    onChange={(e) => setSelectedGeminiModel(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm bg-white text-slate-900 focus:border-emerald-600 focus:outline-none"
                  >
                    {GEMINI_MODELS.map((m) => (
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

              {selectedGeminiModel === CUSTOM_MODEL_SENTINEL && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    {isBn ? 'কাস্টম জেমিনি মডেল আইডি' : 'Custom Gemini Model ID'}
                  </label>
                  <input
                    type="text"
                    value={customGeminiModel}
                    onChange={(e) => setCustomGeminiModel(e.target.value)}
                    placeholder="e.g., gemini-3.5-flash-lite or gemini-4-hydrogen"
                    className="w-full px-3.5 py-2.5 border border-slate-200 rounded-lg text-base sm:text-sm font-mono bg-white focus:border-emerald-600 focus:outline-none"
                  />
                </div>
              )}
            </>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 pt-1">
            <div>
              {((activeProvider === 'router-mesh' && routerStatus.hasApiKey) ||
                (activeProvider === 'gemini' &&
                  routerStatus.hasGeminiApiKey)) && (
                <button
                  type="button"
                  disabled={routerSaving}
                  onClick={() => void handleClearProviderKey(activeProvider)}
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

      {vaultError && (
        <div className="flex items-center gap-2 p-4 bg-red-50 border border-red-200 text-red-800 rounded-xl text-sm">
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          <span>{vaultError}</span>
        </div>
      )}

      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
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
          {waVaultStatus?.configured && (
            <span className="text-[11px] font-mono text-emerald-700">
              {isBn ? 'সংযুক্ত' : 'Connected'} · ID {waVaultStatus.phoneNumberId}
              {waVaultStatus.accessTokenMasked
                ? ` (${waVaultStatus.accessTokenMasked})`
                : ''}
            </span>
          )}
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
