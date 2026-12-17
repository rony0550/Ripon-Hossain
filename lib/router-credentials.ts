import net from 'net';
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
  type EncryptedField,
} from '@/lib/crypto-vault';
import {
  DEFAULT_AI_PROVIDER,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_ROUTER_MESH_ENDPOINT,
  DEFAULT_ROUTER_MESH_MODEL,
  type AiProvider,
  type RouterMeshPublicStatus,
} from '@/lib/ai-router-shared';
import { getAdminFirestore } from '@/lib/whatsapp-credentials';

interface StoredRouterRecord {
  activeProvider: AiProvider;
  enabled: boolean;
  endpointUrl: string;
  model: string;
  encryptedApiKey: EncryptedField | null;
  apiKeyMasked: string | null;
  geminiModel: string;
  encryptedGeminiApiKey: EncryptedField | null;
  geminiApiKeyMasked: string | null;
  updatedAt: string;
}

export interface ResolvedRouterCredentials {
  activeProvider: AiProvider;
  enabled: boolean;
  endpointUrl: string;
  model: string;
  apiKey: string | null;
  apiKeyMasked: string | null;
  geminiModel: string;
  geminiApiKey: string | null;
  geminiApiKeyMasked: string | null;
  geminiEnvConfigured: boolean;
  source: 'env' | 'vault' | 'memory' | 'none';
  updatedAt?: string;
}

const globalForRouter = globalThis as unknown as {
  __waFlowRouterVault?: StoredRouterRecord | null;
  __waFlowMemoryKeys?: {
    routerMeshApiKey?: string | null;
    geminiApiKey?: string | null;
  };
};

function getMemoryKeys() {
  if (!globalForRouter.__waFlowMemoryKeys) {
    globalForRouter.__waFlowMemoryKeys = {};
  }
  return globalForRouter.__waFlowMemoryKeys;
}

function isEncryptedField(val: unknown): val is EncryptedField {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.ciphertext === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.authTag === 'string'
  );
}

function tryEncryptSecret(plaintext: string): EncryptedField | null {
  try {
    return encryptSecret(plaintext);
  } catch {
    return null;
  }
}

function tryDecryptSecret(field: unknown): string | null {
  if (!isEncryptedField(field)) return null;
  try {
    const val = decryptSecret(field).trim();
    return val || null;
  } catch {
    return null;
  }
}

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::' ||
    host === '::1' ||
    host === 'metadata.google.internal' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }

  const ipVersion = net.isIP(host);
  if (ipVersion === 4) {
    const parts = host.split('.').map((n) => Number(n));
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      host === '::1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      host.startsWith('fe80') ||
      host.startsWith('::ffff:127.') ||
      host.startsWith('::ffff:10.') ||
      host.startsWith('::ffff:192.168.')
    ) {
      return true;
    }
  }

  return false;
}

export function validateRouterEndpointUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) {
    throw new Error('Please enter a valid Router Mesh API URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid Router Mesh API URL format.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Router Mesh API URL must use HTTPS.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('Router Mesh API URL must not embed credentials.');
  }

  if (!parsed.hostname || isBlockedHostname(parsed.hostname)) {
    throw new Error('Router Mesh hostname is not allowed.');
  }

  return parsed.toString();
}

export function validateRouterModel(rawModel: string): string {
  const trimmed = rawModel.trim();
  if (!/^[a-zA-Z0-9._:/-]{2,120}$/.test(trimmed)) {
    throw new Error(
      'Model ID must be 2 to 120 characters using letters, numbers, or . _ : / -'
    );
  }
  return trimmed;
}

export function normalizeRouterApiKey(rawKey: string): string {
  return rawKey
    .replace(/[\u200B-\u200F\u202A-\u202E\uFEFF]/g, '')
    .trim();
}

function normalizeProvider(raw: unknown, fallbackEnabled?: unknown): AiProvider {
  if (raw === 'router-mesh') return 'router-mesh';
  if (raw === 'gemini') return 'gemini';
  if (fallbackEnabled === true) return 'router-mesh';
  return DEFAULT_AI_PROVIDER;
}

export async function saveRouterMeshConfig(input: {
  activeProvider?: AiProvider;
  enabled?: boolean;
  endpointUrl: string;
  model: string;
  apiKey?: string;
  geminiModel?: string;
  geminiApiKey?: string;
}): Promise<{
  status: RouterMeshPublicStatus;
  clientRecord: StoredRouterRecord;
}> {
  const activeProvider = normalizeProvider(input.activeProvider, input.enabled);
  const endpointUrl = validateRouterEndpointUrl(input.endpointUrl);
  const model = validateRouterModel(input.model);
  const geminiModel = validateRouterModel(
    typeof input.geminiModel === 'string' && input.geminiModel.trim()
      ? input.geminiModel
      : DEFAULT_GEMINI_MODEL
  );

  const cleanedRouterKey =
    typeof input.apiKey === 'string' ? normalizeRouterApiKey(input.apiKey) : '';
  const cleanedGeminiKey =
    typeof input.geminiApiKey === 'string'
      ? normalizeRouterApiKey(input.geminiApiKey)
      : '';

  const existing = await resolveRouterMeshCredentials();
  const memKeys = getMemoryKeys();

  // Resolve Router Mesh key
  let resolvedRouterKey: string | null = null;
  let encryptedApiKey: EncryptedField | null = null;
  let apiKeyMasked: string | null = null;

  if (cleanedRouterKey) {
    if (cleanedRouterKey.length < 6 || cleanedRouterKey.length > 512) {
      throw new Error('Router Mesh API key length looks invalid.');
    }
    resolvedRouterKey = cleanedRouterKey;
    encryptedApiKey = tryEncryptSecret(cleanedRouterKey);
    apiKeyMasked = maskSecret(cleanedRouterKey);
  } else if (memKeys.routerMeshApiKey) {
    resolvedRouterKey = memKeys.routerMeshApiKey;
    encryptedApiKey =
      globalForRouter.__waFlowRouterVault?.encryptedApiKey ??
      tryEncryptSecret(memKeys.routerMeshApiKey);
    apiKeyMasked =
      globalForRouter.__waFlowRouterVault?.apiKeyMasked ??
      maskSecret(memKeys.routerMeshApiKey);
  } else if (existing.apiKey) {
    resolvedRouterKey = existing.apiKey;
    encryptedApiKey =
      globalForRouter.__waFlowRouterVault?.encryptedApiKey ??
      tryEncryptSecret(existing.apiKey);
    apiKeyMasked = maskSecret(existing.apiKey);
  }

  // Resolve Gemini key
  let resolvedGeminiKey: string | null = null;
  let encryptedGeminiApiKey: EncryptedField | null = null;
  let geminiApiKeyMasked: string | null = null;

  if (cleanedGeminiKey) {
    if (cleanedGeminiKey.length < 6 || cleanedGeminiKey.length > 512) {
      throw new Error('Gemini API key length looks invalid.');
    }
    resolvedGeminiKey = cleanedGeminiKey;
    encryptedGeminiApiKey = tryEncryptSecret(cleanedGeminiKey);
    geminiApiKeyMasked = maskSecret(cleanedGeminiKey);
  } else if (memKeys.geminiApiKey) {
    resolvedGeminiKey = memKeys.geminiApiKey;
    encryptedGeminiApiKey =
      globalForRouter.__waFlowRouterVault?.encryptedGeminiApiKey ??
      tryEncryptSecret(memKeys.geminiApiKey);
    geminiApiKeyMasked =
      globalForRouter.__waFlowRouterVault?.geminiApiKeyMasked ??
      maskSecret(memKeys.geminiApiKey);
  } else if (existing.geminiApiKey && existing.source !== 'env') {
    resolvedGeminiKey = existing.geminiApiKey;
    encryptedGeminiApiKey =
      globalForRouter.__waFlowRouterVault?.encryptedGeminiApiKey ??
      tryEncryptSecret(existing.geminiApiKey);
    geminiApiKeyMasked = maskSecret(existing.geminiApiKey);
  }

  const envGeminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());

  if (activeProvider === 'router-mesh' && !resolvedRouterKey) {
    throw new Error('Please paste your Router Mesh API key before applying Router Mesh.');
  }

  if (activeProvider === 'gemini' && !resolvedGeminiKey && !envGeminiConfigured) {
    throw new Error('Please paste your Gemini API key before applying Gemini.');
  }

  memKeys.routerMeshApiKey = resolvedRouterKey;
  memKeys.geminiApiKey = resolvedGeminiKey;

  const record: StoredRouterRecord = {
    activeProvider,
    enabled: activeProvider === 'router-mesh',
    endpointUrl,
    model,
    encryptedApiKey,
    apiKeyMasked,
    geminiModel,
    encryptedGeminiApiKey,
    geminiApiKeyMasked,
    updatedAt: new Date().toISOString(),
  };

  globalForRouter.__waFlowRouterVault = record;

  try {
    const adminDb = getAdminFirestore();
    await adminDb.collection('secrets').doc('aiRouter').set(record);
  } catch (err) {
    console.warn(
      'AI provider config cached in memory; Firestore Admin save skipped:',
      err instanceof Error ? err.message : err
    );
  }

  return {
    status: {
      activeProvider: record.activeProvider,
      enabled: record.enabled,
      endpointUrl: record.endpointUrl,
      model: record.model,
      hasApiKey: Boolean(resolvedRouterKey),
      apiKeyMasked: record.apiKeyMasked,
      geminiModel: record.geminiModel,
      hasGeminiApiKey: Boolean(resolvedGeminiKey),
      geminiApiKeyMasked: record.geminiApiKeyMasked,
      geminiEnvConfigured: envGeminiConfigured,
      source: 'memory',
      updatedAt: record.updatedAt,
    },
    clientRecord: record,
  };
}

export async function syncEncryptedRouterMeshConfig(input: {
  activeProvider?: unknown;
  enabled?: unknown;
  endpointUrl?: unknown;
  model?: unknown;
  encryptedApiKey?: unknown;
  apiKeyMasked?: unknown;
  geminiModel?: unknown;
  encryptedGeminiApiKey?: unknown;
  geminiApiKeyMasked?: unknown;
  updatedAt?: unknown;
}): Promise<RouterMeshPublicStatus> {
  const endpointUrl = validateRouterEndpointUrl(
    typeof input.endpointUrl === 'string' && input.endpointUrl.trim()
      ? input.endpointUrl
      : DEFAULT_ROUTER_MESH_ENDPOINT
  );
  const model = validateRouterModel(
    typeof input.model === 'string' && input.model.trim()
      ? input.model
      : DEFAULT_ROUTER_MESH_MODEL
  );
  const geminiModel = validateRouterModel(
    typeof input.geminiModel === 'string' && input.geminiModel.trim()
      ? input.geminiModel
      : DEFAULT_GEMINI_MODEL
  );

  const memKeys = getMemoryKeys();

  let encryptedApiKey: EncryptedField | null = null;
  let apiKeyMasked: string | null = null;
  const decryptedRouter = tryDecryptSecret(input.encryptedApiKey);
  if (decryptedRouter && decryptedRouter.length >= 6 && isEncryptedField(input.encryptedApiKey)) {
    encryptedApiKey = input.encryptedApiKey;
    apiKeyMasked =
      typeof input.apiKeyMasked === 'string' && input.apiKeyMasked
        ? input.apiKeyMasked
        : maskSecret(decryptedRouter);
    memKeys.routerMeshApiKey = decryptedRouter;
  }

  let encryptedGeminiApiKey: EncryptedField | null = null;
  let geminiApiKeyMasked: string | null = null;
  const decryptedGemini = tryDecryptSecret(input.encryptedGeminiApiKey);
  if (
    decryptedGemini &&
    decryptedGemini.length >= 6 &&
    isEncryptedField(input.encryptedGeminiApiKey)
  ) {
    encryptedGeminiApiKey = input.encryptedGeminiApiKey;
    geminiApiKeyMasked =
      typeof input.geminiApiKeyMasked === 'string' && input.geminiApiKeyMasked
        ? input.geminiApiKeyMasked
        : maskSecret(decryptedGemini);
    memKeys.geminiApiKey = decryptedGemini;
  }

  const desiredProvider = normalizeProvider(input.activeProvider, input.enabled);
  const activeProvider: AiProvider =
    desiredProvider === 'router-mesh' && !encryptedApiKey
      ? 'gemini'
      : desiredProvider;

  const record: StoredRouterRecord = {
    activeProvider,
    enabled: activeProvider === 'router-mesh' && Boolean(encryptedApiKey),
    endpointUrl,
    model,
    encryptedApiKey,
    apiKeyMasked,
    geminiModel,
    encryptedGeminiApiKey,
    geminiApiKeyMasked,
    updatedAt:
      typeof input.updatedAt === 'string'
        ? input.updatedAt
        : new Date().toISOString(),
  };

  globalForRouter.__waFlowRouterVault = record;

  return {
    activeProvider: record.activeProvider,
    enabled: record.enabled,
    endpointUrl: record.endpointUrl,
    model: record.model,
    hasApiKey: Boolean(record.encryptedApiKey),
    apiKeyMasked: record.apiKeyMasked,
    geminiModel: record.geminiModel,
    hasGeminiApiKey: Boolean(record.encryptedGeminiApiKey),
    geminiApiKeyMasked: record.geminiApiKeyMasked,
    geminiEnvConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    source: 'memory',
    updatedAt: record.updatedAt,
  };
}

export async function clearRouterMeshConfig(
  target: 'router-mesh' | 'gemini' | 'all' = 'all'
): Promise<RouterMeshPublicStatus> {
  const existing = globalForRouter.__waFlowRouterVault;
  const memKeys = getMemoryKeys();

  if (target === 'all' || !existing) {
    globalForRouter.__waFlowRouterVault = null;
    memKeys.routerMeshApiKey = null;
    memKeys.geminiApiKey = null;

    try {
      const adminDb = getAdminFirestore();
      await adminDb.collection('secrets').doc('aiRouter').delete();
    } catch {
      // Ignore when Admin Firestore is unavailable
    }

    return {
      activeProvider: DEFAULT_AI_PROVIDER,
      enabled: false,
      endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
      model: DEFAULT_ROUTER_MESH_MODEL,
      hasApiKey: false,
      apiKeyMasked: null,
      geminiModel: DEFAULT_GEMINI_MODEL,
      hasGeminiApiKey: false,
      geminiApiKeyMasked: null,
      geminiEnvConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      source: 'none',
    };
  }

  if (target === 'router-mesh') {
    memKeys.routerMeshApiKey = null;
    existing.encryptedApiKey = null;
    existing.apiKeyMasked = null;
    if (existing.activeProvider === 'router-mesh') {
      existing.activeProvider = 'gemini';
      existing.enabled = false;
    }
  } else if (target === 'gemini') {
    memKeys.geminiApiKey = null;
    existing.encryptedGeminiApiKey = null;
    existing.geminiApiKeyMasked = null;
  }

  existing.updatedAt = new Date().toISOString();

  try {
    const adminDb = getAdminFirestore();
    await adminDb.collection('secrets').doc('aiRouter').set(existing);
  } catch {
    // Ignore when Admin Firestore is unavailable
  }

  return getPublicRouterMeshStatus();
}

export async function resolveRouterMeshCredentials(): Promise<ResolvedRouterCredentials> {
  const envGeminiKey = process.env.GEMINI_API_KEY?.trim() || null;
  const envGeminiConfigured = Boolean(envGeminiKey);
  const memKeys = getMemoryKeys();

  // 1. Check in-memory server cache first (most recent UI saves)
  const mem = globalForRouter.__waFlowRouterVault;
  if (mem) {
    const routerKey =
      memKeys.routerMeshApiKey || tryDecryptSecret(mem.encryptedApiKey);
    const geminiVaultKey =
      memKeys.geminiApiKey || tryDecryptSecret(mem.encryptedGeminiApiKey);
    const activeProvider = normalizeProvider(mem.activeProvider, mem.enabled);

    return {
      activeProvider:
        activeProvider === 'router-mesh' && !routerKey ? 'gemini' : activeProvider,
      enabled: activeProvider === 'router-mesh' && Boolean(routerKey),
      endpointUrl: mem.endpointUrl || DEFAULT_ROUTER_MESH_ENDPOINT,
      model: mem.model || DEFAULT_ROUTER_MESH_MODEL,
      apiKey: routerKey,
      apiKeyMasked: mem.apiKeyMasked || (routerKey ? maskSecret(routerKey) : null),
      geminiModel: mem.geminiModel || DEFAULT_GEMINI_MODEL,
      geminiApiKey: geminiVaultKey || envGeminiKey,
      geminiApiKeyMasked:
        mem.geminiApiKeyMasked ||
        (geminiVaultKey ? maskSecret(geminiVaultKey) : null),
      geminiEnvConfigured: envGeminiConfigured,
      source: routerKey || geminiVaultKey ? 'memory' : envGeminiKey ? 'env' : 'none',
      updatedAt: mem.updatedAt,
    };
  }

  // 2. Check Firestore vault via Admin SDK
  try {
    const adminDb = getAdminFirestore();
    const snap = await adminDb.collection('secrets').doc('aiRouter').get();
    if (snap.exists) {
      const data = snap.data() as Record<string, unknown> | undefined;
      const vaultRouterKey = tryDecryptSecret(data?.encryptedApiKey);
      const vaultGeminiKey = tryDecryptSecret(data?.encryptedGeminiApiKey);

      const endpointUrl =
        typeof data?.endpointUrl === 'string' && data.endpointUrl.trim()
          ? data.endpointUrl.trim()
          : DEFAULT_ROUTER_MESH_ENDPOINT;
      const model =
        typeof data?.model === 'string' && data.model.trim()
          ? data.model.trim()
          : DEFAULT_ROUTER_MESH_MODEL;
      const geminiModel =
        typeof data?.geminiModel === 'string' && data.geminiModel.trim()
          ? data.geminiModel.trim()
          : DEFAULT_GEMINI_MODEL;

      const desiredProvider = normalizeProvider(data?.activeProvider, data?.enabled);
      const activeProvider: AiProvider =
        desiredProvider === 'router-mesh' && !vaultRouterKey
          ? 'gemini'
          : desiredProvider;

      const maskedRouter = vaultRouterKey ? maskSecret(vaultRouterKey) : null;
      const maskedGemini = vaultGeminiKey ? maskSecret(vaultGeminiKey) : null;

      if (data) {
        memKeys.routerMeshApiKey = vaultRouterKey;
        memKeys.geminiApiKey = vaultGeminiKey;
        globalForRouter.__waFlowRouterVault = {
          activeProvider,
          enabled: activeProvider === 'router-mesh' && Boolean(vaultRouterKey),
          endpointUrl,
          model,
          encryptedApiKey: isEncryptedField(data.encryptedApiKey)
            ? data.encryptedApiKey
            : null,
          apiKeyMasked: maskedRouter,
          geminiModel,
          encryptedGeminiApiKey: isEncryptedField(data.encryptedGeminiApiKey)
            ? data.encryptedGeminiApiKey
            : null,
          geminiApiKeyMasked: maskedGemini,
          updatedAt:
            typeof data.updatedAt === 'string'
              ? data.updatedAt
              : new Date().toISOString(),
        };
      }

      if (vaultRouterKey || vaultGeminiKey || data) {
        return {
          activeProvider,
          enabled: activeProvider === 'router-mesh' && Boolean(vaultRouterKey),
          endpointUrl,
          model,
          apiKey: vaultRouterKey,
          apiKeyMasked: maskedRouter,
          geminiModel,
          geminiApiKey: vaultGeminiKey || envGeminiKey,
          geminiApiKeyMasked: maskedGemini,
          geminiEnvConfigured: envGeminiConfigured,
          source: vaultRouterKey || vaultGeminiKey ? 'vault' : envGeminiKey ? 'env' : 'none',
          updatedAt:
            typeof data?.updatedAt === 'string' ? data.updatedAt : undefined,
        };
      }
    }
  } catch {
    // Admin Firestore not configured in starter preview — fall through to env vars
  }

  // 3. Check optional environment variables
  const envKey = process.env.ROUTER_MESH_API_KEY?.trim() || null;
  const envEndpoint =
    process.env.ROUTER_MESH_ENDPOINT?.trim() || DEFAULT_ROUTER_MESH_ENDPOINT;
  const envModel =
    process.env.ROUTER_MESH_MODEL?.trim() || DEFAULT_ROUTER_MESH_MODEL;
  const envEnabled =
    Boolean(envKey) && process.env.ROUTER_MESH_ENABLED !== 'false';

  if (envKey) {
    return {
      activeProvider: envEnabled ? 'router-mesh' : 'gemini',
      enabled: envEnabled,
      endpointUrl: envEndpoint,
      model: envModel,
      apiKey: envKey,
      apiKeyMasked: maskSecret(envKey),
      geminiModel: DEFAULT_GEMINI_MODEL,
      geminiApiKey: envGeminiKey,
      geminiApiKeyMasked: null,
      geminiEnvConfigured: envGeminiConfigured,
      source: 'env',
    };
  }

  return {
    activeProvider: DEFAULT_AI_PROVIDER,
    enabled: false,
    endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
    model: DEFAULT_ROUTER_MESH_MODEL,
    apiKey: null,
    apiKeyMasked: null,
    geminiModel: DEFAULT_GEMINI_MODEL,
    geminiApiKey: envGeminiKey,
    geminiApiKeyMasked: null,
    geminiEnvConfigured: envGeminiConfigured,
    source: envGeminiKey ? 'env' : 'none',
  };
}

export async function getPublicRouterMeshStatus(): Promise<RouterMeshPublicStatus> {
  const resolved = await resolveRouterMeshCredentials();
  const hasSavedGeminiKey = Boolean(
    globalForRouter.__waFlowRouterVault?.encryptedGeminiApiKey ||
      getMemoryKeys().geminiApiKey
  );
  return {
    activeProvider: resolved.activeProvider,
    enabled: resolved.enabled,
    endpointUrl: resolved.endpointUrl,
    model: resolved.model,
    hasApiKey: Boolean(resolved.apiKey),
    apiKeyMasked: resolved.apiKeyMasked,
    geminiModel: resolved.geminiModel,
    hasGeminiApiKey: hasSavedGeminiKey,
    geminiApiKeyMasked: resolved.geminiApiKeyMasked,
    geminiEnvConfigured: resolved.geminiEnvConfigured,
    source: resolved.source,
    updatedAt: resolved.updatedAt,
  };
}
