import {
  applicationDefault,
  cert,
  getApp,
  getApps,
  initializeApp,
} from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import firebaseConfig from '@/firebase-applet-config.json';
import { decryptSecret, type EncryptedField } from '@/lib/crypto-vault';
import { DEFAULT_AGENT_CONFIG } from '@/lib/default-config';
import { mergeAutomationConfig } from '@/lib/automation';
import { WORKSPACE_ID } from '@/lib/auth-access';
import type { AgentConfig, KnowledgeItem } from '@/lib/types';

export interface ResolvedWhatsAppCredentials {
  accessToken: string | null;
  phoneNumberId: string | null;
  verifyToken: string | null;
  apiVersion: string;
  source: 'env' | 'vault' | 'none';
}

interface WhatsAppMemoryCache {
  accessToken: string | null;
  phoneNumberId: string | null;
  verifyToken: string | null;
  apiVersion: string;
  updatedAt: string;
}

declare global {
  var __waFlowWhatsAppMemory: WhatsAppMemoryCache | undefined;
  var __waFlowLiveAgentConfig: AgentConfig | undefined;
}

export function getAdminFirestore() {
  const app =
    getApps().length > 0
      ? getApp()
      : initializeApp({
          credential: process.env.FIREBASE_SERVICE_ACCOUNT_KEY
            ? cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_KEY))
            : applicationDefault(),
          projectId: firebaseConfig.projectId,
        });

  return getFirestore(app, firebaseConfig.firestoreDatabaseId);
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

export function cacheWhatsAppCredentialsInMemory(params: {
  accessToken?: string | null;
  phoneNumberId?: string | null;
  verifyToken?: string | null;
  apiVersion?: string | null;
}) {
  globalThis.__waFlowWhatsAppMemory = {
    accessToken: params.accessToken?.trim() || null,
    phoneNumberId: params.phoneNumberId?.trim() || null,
    verifyToken: params.verifyToken?.trim() || null,
    apiVersion: params.apiVersion?.trim() || 'v21.0',
    updatedAt: new Date().toISOString(),
  };
}

export function syncEncryptedWhatsAppVault(data: {
  encryptedAccessToken?: unknown;
  encryptedVerifyToken?: unknown;
  phoneNumberId?: unknown;
  apiVersion?: unknown;
}): ResolvedWhatsAppCredentials {
  let vaultAccessToken: string | null = null;
  let vaultVerifyToken: string | null = null;

  if (isEncryptedField(data.encryptedAccessToken)) {
    vaultAccessToken = decryptSecret(data.encryptedAccessToken).trim() || null;
  }
  if (isEncryptedField(data.encryptedVerifyToken)) {
    vaultVerifyToken = decryptSecret(data.encryptedVerifyToken).trim() || null;
  }

  const phoneNumberId =
    typeof data.phoneNumberId === 'string' && data.phoneNumberId.trim()
      ? data.phoneNumberId.trim()
      : null;
  const apiVersion =
    typeof data.apiVersion === 'string' && data.apiVersion.trim()
      ? data.apiVersion.trim()
      : 'v21.0';

  if (vaultAccessToken || phoneNumberId || vaultVerifyToken) {
    cacheWhatsAppCredentialsInMemory({
      accessToken: vaultAccessToken,
      phoneNumberId,
      verifyToken: vaultVerifyToken,
      apiVersion,
    });
  }

  return {
    accessToken: vaultAccessToken,
    phoneNumberId,
    verifyToken: vaultVerifyToken,
    apiVersion,
    source:
      vaultAccessToken || phoneNumberId || vaultVerifyToken ? 'vault' : 'none',
  };
}

export function cacheLiveAgentConfigInMemory(config: AgentConfig) {
  globalThis.__waFlowLiveAgentConfig = config;
}

export async function resolveWhatsAppCredentials(): Promise<ResolvedWhatsAppCredentials> {
  const envAccessToken = process.env.WHATSAPP_ACCESS_TOKEN?.trim() || null;
  const envPhoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || null;
  const envVerifyToken = process.env.WHATSAPP_VERIFY_TOKEN?.trim() || null;
  const envApiVersion = process.env.WHATSAPP_API_VERSION?.trim() || 'v21.0';

  if (envAccessToken && envPhoneNumberId && envVerifyToken) {
    return {
      accessToken: envAccessToken,
      phoneNumberId: envPhoneNumberId,
      verifyToken: envVerifyToken,
      apiVersion: envApiVersion,
      source: 'env',
    };
  }

  const mem = globalThis.__waFlowWhatsAppMemory;
  if (mem && (mem.accessToken || mem.phoneNumberId || mem.verifyToken)) {
    return {
      accessToken: envAccessToken || mem.accessToken,
      phoneNumberId: envPhoneNumberId || mem.phoneNumberId,
      verifyToken: envVerifyToken || mem.verifyToken,
      apiVersion: mem.apiVersion || envApiVersion,
      source: 'vault',
    };
  }

  try {
    const adminDb = getAdminFirestore();
    const snap = await adminDb.collection('secrets').doc('whatsapp').get();

    if (snap.exists) {
      const data = snap.data() as Record<string, unknown> | undefined;
      if (data) {
        const synced = syncEncryptedWhatsAppVault(data);
        const accessToken = envAccessToken || synced.accessToken;
        const phoneNumberId = envPhoneNumberId || synced.phoneNumberId;
        const verifyToken = envVerifyToken || synced.verifyToken;

        if (accessToken || phoneNumberId || verifyToken) {
          return {
            accessToken,
            phoneNumberId,
            verifyToken,
            apiVersion: synced.apiVersion || envApiVersion,
            source: 'vault',
          };
        }
      }
    }
  } catch (err) {
    console.warn(
      'Unable to read encrypted WhatsApp vault from Firestore:',
      err instanceof Error ? err.message : err
    );
  }

  return {
    accessToken: envAccessToken,
    phoneNumberId: envPhoneNumberId,
    verifyToken: envVerifyToken,
    apiVersion: envApiVersion,
    source: envAccessToken || envPhoneNumberId || envVerifyToken ? 'env' : 'none',
  };
}

export async function loadLiveAgentConfig(): Promise<AgentConfig> {
  if (globalThis.__waFlowLiveAgentConfig) {
    return globalThis.__waFlowLiveAgentConfig;
  }

  try {
    const adminDb = getAdminFirestore();
    const [cfgSnap, kbSnap] = await Promise.all([
      adminDb.collection('agentConfigs').doc(WORKSPACE_ID).get(),
      adminDb.collection('knowledge').limit(100).get(),
    ]);

    const cfgData = cfgSnap.exists
      ? (cfgSnap.data() as Record<string, unknown>)
      : null;

    const knowledgeBase: KnowledgeItem[] = !kbSnap.empty
      ? kbSnap.docs.map((d) => {
          const raw = d.data() as Record<string, unknown>;
          return {
            id: d.id,
            title: String(raw.title ?? ''),
            category:
              (raw.category as KnowledgeItem['category']) ?? 'FAQ',
            content: String(raw.content ?? ''),
            price:
              typeof raw.price === 'string' && raw.price
                ? raw.price
                : undefined,
            imageUrl:
              typeof raw.imageUrl === 'string' && raw.imageUrl
                ? raw.imageUrl
                : undefined,
            enabled: Boolean(raw.enabled),
            updatedAt: new Date().toISOString().slice(0, 10),
          };
        })
      : DEFAULT_AGENT_CONFIG.knowledgeBase;

    if (!cfgData) {
      return {
        ...DEFAULT_AGENT_CONFIG,
        knowledgeBase,
      };
    }

    const loaded: AgentConfig = {
      ...DEFAULT_AGENT_CONFIG,
      brandName: String(cfgData.brandName ?? DEFAULT_AGENT_CONFIG.brandName),
      agentName: String(cfgData.agentName ?? DEFAULT_AGENT_CONFIG.agentName),
      businessName: String(
        cfgData.businessName ?? DEFAULT_AGENT_CONFIG.businessName
      ),
      supportEmail: String(
        cfgData.supportEmail ?? DEFAULT_AGENT_CONFIG.supportEmail
      ),
      whatsappDisplayNumber: String(
        cfgData.whatsappDisplayNumber ??
          DEFAULT_AGENT_CONFIG.whatsappDisplayNumber
      ),
      tone: (cfgData.tone as AgentConfig['tone']) ?? DEFAULT_AGENT_CONFIG.tone,
      replyLanguage:
        (cfgData.replyLanguage as AgentConfig['replyLanguage']) ??
        DEFAULT_AGENT_CONFIG.replyLanguage,
      welcomeMessage: String(
        cfgData.welcomeMessage ?? DEFAULT_AGENT_CONFIG.welcomeMessage
      ),
      fallbackMessage: String(
        cfgData.fallbackMessage ?? DEFAULT_AGENT_CONFIG.fallbackMessage
      ),
      systemInstructions: String(
        cfgData.systemInstructions ?? DEFAULT_AGENT_CONFIG.systemInstructions
      ),
      businessHours: String(
        cfgData.businessHours ?? DEFAULT_AGENT_CONFIG.businessHours
      ),
      autoReplyEnabled: Boolean(
        cfgData.autoReplyEnabled ?? DEFAULT_AGENT_CONFIG.autoReplyEnabled
      ),
      quickPrompts: Array.isArray(cfgData.quickPrompts)
        ? cfgData.quickPrompts.filter((p): p is string => typeof p === 'string')
        : DEFAULT_AGENT_CONFIG.quickPrompts,
      knowledgeBase,
      automation: mergeAutomationConfig(
        cfgData.automation as AgentConfig['automation']
      ),
    };
    cacheLiveAgentConfigInMemory(loaded);
    return loaded;
  } catch (err) {
    console.warn(
      'Unable to load live agent config from Firestore, using defaults:',
      err instanceof Error ? err.message : err
    );
    return DEFAULT_AGENT_CONFIG;
  }
}
