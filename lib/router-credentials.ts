import net from 'net';
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
  type EncryptedField,
} from '@/lib/crypto-vault';
import {
  DEFAULT_ROUTER_MESH_ENDPOINT,
  DEFAULT_ROUTER_MESH_MODEL,
  type RouterMeshPublicStatus,
} from '@/lib/ai-router-shared';
import { getAdminFirestore } from '@/lib/whatsapp-credentials';

interface StoredRouterRecord {
  enabled: boolean;
  endpointUrl: string;
  model: string;
  encryptedApiKey: EncryptedField | null;
  apiKeyMasked: string | null;
  updatedAt: string;
}

export interface ResolvedRouterCredentials {
  enabled: boolean;
  endpointUrl: string;
  model: string;
  apiKey: string | null;
  apiKeyMasked: string | null;
  source: 'env' | 'vault' | 'memory' | 'none';
  updatedAt?: string;
}

const globalForRouter = globalThis as unknown as {
  __waFlowRouterVault?: StoredRouterRecord | null;
};

function isEncryptedField(val: unknown): val is EncryptedField {
  if (!val || typeof val !== 'object') return false;
  const obj = val as Record<string, unknown>;
  return (
    typeof obj.ciphertext === 'string' &&
    typeof obj.iv === 'string' &&
    typeof obj.authTag === 'string'
  );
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
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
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

export async function saveRouterMeshConfig(input: {
  enabled: boolean;
  endpointUrl: string;
  model: string;
  apiKey?: string;
}): Promise<{
  status: RouterMeshPublicStatus;
  clientRecord: StoredRouterRecord;
}> {
  const endpointUrl = validateRouterEndpointUrl(input.endpointUrl);
  const model = validateRouterModel(input.model);
  const cleanedKey =
    typeof input.apiKey === 'string' ? normalizeRouterApiKey(input.apiKey) : '';

  const existing = await resolveRouterMeshCredentials();

  let encryptedApiKey: EncryptedField | null = null;
  let apiKeyMasked: string | null = null;

  if (cleanedKey) {
    if (cleanedKey.length < 6 || cleanedKey.length > 512) {
      throw new Error('API key length looks invalid.');
    }
    encryptedApiKey = encryptSecret(cleanedKey);
    apiKeyMasked = maskSecret(cleanedKey);
  } else if (globalForRouter.__waFlowRouterVault?.encryptedApiKey) {
    encryptedApiKey = globalForRouter.__waFlowRouterVault.encryptedApiKey;
    apiKeyMasked = globalForRouter.__waFlowRouterVault.apiKeyMasked;
  } else if (existing.apiKey) {
    encryptedApiKey = encryptSecret(existing.apiKey);
    apiKeyMasked = maskSecret(existing.apiKey);
  }

  if (input.enabled && !encryptedApiKey) {
    throw new Error('Please paste your Router Mesh API key before enabling it.');
  }

  const record: StoredRouterRecord = {
    enabled: Boolean(input.enabled),
    endpointUrl,
    model,
    encryptedApiKey,
    apiKeyMasked,
    updatedAt: new Date().toISOString(),
  };

  globalForRouter.__waFlowRouterVault = record;

  try {
    const adminDb = getAdminFirestore();
    await adminDb.collection('secrets').doc('aiRouter').set(record);
  } catch (err) {
    console.warn(
      'Router Mesh config cached in memory; Firestore Admin save skipped:',
      err instanceof Error ? err.message : err
    );
  }

  return {
    status: {
      enabled: record.enabled,
      endpointUrl: record.endpointUrl,
      model: record.model,
      hasApiKey: Boolean(record.encryptedApiKey),
      apiKeyMasked: record.apiKeyMasked,
      source: 'memory',
      updatedAt: record.updatedAt,
    },
    clientRecord: record,
  };
}

export async function syncEncryptedRouterMeshConfig(input: {
  enabled?: unknown;
  endpointUrl?: unknown;
  model?: unknown;
  encryptedApiKey?: unknown;
  apiKeyMasked?: unknown;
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

  let encryptedApiKey: EncryptedField | null = null;
  let apiKeyMasked: string | null = null;

  if (isEncryptedField(input.encryptedApiKey)) {
    const decrypted = decryptSecret(input.encryptedApiKey).trim();
    if (decrypted.length >= 6) {
      encryptedApiKey = input.encryptedApiKey;
      apiKeyMasked =
        typeof input.apiKeyMasked === 'string' && input.apiKeyMasked
          ? input.apiKeyMasked
          : maskSecret(decrypted);
    }
  }

  const record: StoredRouterRecord = {
    enabled: Boolean(input.enabled) && Boolean(encryptedApiKey),
    endpointUrl,
    model,
    encryptedApiKey,
    apiKeyMasked,
    updatedAt:
      typeof input.updatedAt === 'string'
        ? input.updatedAt
        : new Date().toISOString(),
  };

  globalForRouter.__waFlowRouterVault = record;

  return {
    enabled: record.enabled,
    endpointUrl: record.endpointUrl,
    model: record.model,
    hasApiKey: Boolean(record.encryptedApiKey),
    apiKeyMasked: record.apiKeyMasked,
    source: 'memory',
    updatedAt: record.updatedAt,
  };
}

export async function clearRouterMeshConfig(): Promise<RouterMeshPublicStatus> {
  globalForRouter.__waFlowRouterVault = null;

  try {
    const adminDb = getAdminFirestore();
    await adminDb.collection('secrets').doc('aiRouter').delete();
  } catch {
    // Ignore when Admin Firestore is unavailable
  }

  return {
    enabled: false,
    endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
    model: DEFAULT_ROUTER_MESH_MODEL,
    hasApiKey: false,
    apiKeyMasked: null,
    source: 'none',
  };
}

export async function resolveRouterMeshCredentials(): Promise<ResolvedRouterCredentials> {
  // 1. Check in-memory server cache first (most recent UI saves)
  const mem = globalForRouter.__waFlowRouterVault;
  if (mem) {
    let memKey: string | null = null;
    if (mem.encryptedApiKey) {
      try {
        memKey = decryptSecret(mem.encryptedApiKey).trim();
      } catch {
        memKey = null;
      }
    }
    return {
      enabled: mem.enabled && Boolean(memKey),
      endpointUrl: mem.endpointUrl || DEFAULT_ROUTER_MESH_ENDPOINT,
      model: mem.model || DEFAULT_ROUTER_MESH_MODEL,
      apiKey: memKey,
      apiKeyMasked: mem.apiKeyMasked || (memKey ? maskSecret(memKey) : null),
      source: memKey ? 'memory' : 'none',
      updatedAt: mem.updatedAt,
    };
  }

  // 2. Check Firestore vault via Admin SDK
  try {
    const adminDb = getAdminFirestore();
    const snap = await adminDb.collection('secrets').doc('aiRouter').get();
    if (snap.exists) {
      const data = snap.data() as Record<string, unknown> | undefined;
      let vaultKey: string | null = null;
      if (data && isEncryptedField(data.encryptedApiKey)) {
        vaultKey = decryptSecret(data.encryptedApiKey).trim();
      }
      const endpointUrl =
        typeof data?.endpointUrl === 'string' && data.endpointUrl.trim()
          ? data.endpointUrl.trim()
          : DEFAULT_ROUTER_MESH_ENDPOINT;
      const model =
        typeof data?.model === 'string' && data.model.trim()
          ? data.model.trim()
          : DEFAULT_ROUTER_MESH_MODEL;
      const enabled = Boolean(data?.enabled) && Boolean(vaultKey);
      const masked = vaultKey ? maskSecret(vaultKey) : null;

      if (data) {
        globalForRouter.__waFlowRouterVault = {
          enabled,
          endpointUrl,
          model,
          encryptedApiKey: isEncryptedField(data.encryptedApiKey)
            ? data.encryptedApiKey
            : null,
          apiKeyMasked: masked,
          updatedAt:
            typeof data.updatedAt === 'string'
              ? data.updatedAt
              : new Date().toISOString(),
        };
      }

      if (vaultKey || data) {
        return {
          enabled,
          endpointUrl,
          model,
          apiKey: vaultKey,
          apiKeyMasked: masked,
          source: vaultKey ? 'vault' : 'none',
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
      enabled: envEnabled,
      endpointUrl: envEndpoint,
      model: envModel,
      apiKey: envKey,
      apiKeyMasked: maskSecret(envKey),
      source: 'env',
    };
  }

  return {
    enabled: false,
    endpointUrl: DEFAULT_ROUTER_MESH_ENDPOINT,
    model: DEFAULT_ROUTER_MESH_MODEL,
    apiKey: null,
    apiKeyMasked: null,
    source: 'none',
  };
}

export async function getPublicRouterMeshStatus(): Promise<RouterMeshPublicStatus> {
  const resolved = await resolveRouterMeshCredentials();
  return {
    enabled: resolved.enabled,
    endpointUrl: resolved.endpointUrl,
    model: resolved.model,
    hasApiKey: Boolean(resolved.apiKey),
    apiKeyMasked: resolved.apiKeyMasked,
    source: resolved.source,
    updatedAt: resolved.updatedAt,
  };
}
