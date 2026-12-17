import {
  AgentConfig,
  ConversationThread,
  StoreProfile,
  WaFlowExportBundle,
} from './types';
import { DEFAULT_AGENT_CONFIG } from './default-config';
import { mergeAutomationConfig } from './automation';

const CONFIG_STORAGE_KEY = 'waflow_agent_config_v1';
const THREADS_STORAGE_KEY = 'waflow_conversations_v1';
const STORES_STORAGE_KEY = 'waflow_stores_v1';
const ACTIVE_STORE_STORAGE_KEY = 'waflow_active_store_id_v1';
const LEGACY_DEMO_THREAD_IDS = new Set(['conv-1', 'conv-2', 'conv-3', 'conv-4']);

export function buildInitialStores(baseConfig: AgentConfig = DEFAULT_AGENT_CONFIG): StoreProfile[] {
  return [
    {
      ...baseConfig,
      automation: mergeAutomationConfig(baseConfig.automation),
      id: 'store-default',
      storeType: 'E-Commerce',
      updatedAt: new Date().toISOString().slice(0, 10),
    },
  ];
}

export function loadStores(fallbackConfig: AgentConfig = DEFAULT_AGENT_CONFIG): StoreProfile[] {
  if (typeof window === 'undefined') return buildInitialStores(fallbackConfig);
  try {
    const raw = window.localStorage.getItem(STORES_STORAGE_KEY);
    if (!raw) return buildInitialStores(fallbackConfig);
    const parsed = JSON.parse(raw) as StoreProfile[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return buildInitialStores(fallbackConfig);
    }
    return parsed.map((s) => ({
      ...DEFAULT_AGENT_CONFIG,
      ...s,
      id: typeof s.id === 'string' && s.id ? s.id : `store-${Date.now()}`,
      storeType: s.storeType || 'Custom',
      quickPrompts: Array.isArray(s.quickPrompts)
        ? s.quickPrompts
        : DEFAULT_AGENT_CONFIG.quickPrompts,
      knowledgeBase: Array.isArray(s.knowledgeBase)
        ? s.knowledgeBase
        : DEFAULT_AGENT_CONFIG.knowledgeBase,
      automation: mergeAutomationConfig(s.automation),
      updatedAt:
        typeof s.updatedAt === 'string' && s.updatedAt
          ? s.updatedAt
          : new Date().toISOString().slice(0, 10),
    }));
  } catch {
    return buildInitialStores(fallbackConfig);
  }
}

export function saveStores(stores: StoreProfile[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORES_STORAGE_KEY, JSON.stringify(stores));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadActiveStoreId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(ACTIVE_STORE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveActiveStoreId(storeId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACTIVE_STORE_STORAGE_KEY, storeId);
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadAgentConfig(): AgentConfig {
  if (typeof window === 'undefined') return DEFAULT_AGENT_CONFIG;
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_AGENT_CONFIG;
    const parsed = JSON.parse(raw) as Partial<AgentConfig>;
    return {
      ...DEFAULT_AGENT_CONFIG,
      ...parsed,
      quickPrompts: Array.isArray(parsed.quickPrompts)
        ? parsed.quickPrompts
        : DEFAULT_AGENT_CONFIG.quickPrompts,
      knowledgeBase: Array.isArray(parsed.knowledgeBase)
        ? parsed.knowledgeBase
        : DEFAULT_AGENT_CONFIG.knowledgeBase,
      automation: mergeAutomationConfig(parsed.automation),
    };
  } catch {
    return DEFAULT_AGENT_CONFIG;
  }
}

export function saveAgentConfig(config: AgentConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function loadConversations(): ConversationThread[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as ConversationThread[];
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (thread) =>
        thread &&
        typeof thread.id === 'string' &&
        !LEGACY_DEMO_THREAD_IDS.has(thread.id)
    );
  } catch {
    return [];
  }
}

export function saveConversations(threads: ConversationThread[]): void {
  if (typeof window === 'undefined') return;
  try {
    const cleaned = threads.filter(
      (thread) => thread && !LEGACY_DEMO_THREAD_IDS.has(thread.id)
    );
    window.localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(cleaned));
  } catch {
    // Ignore storage quota errors silently
  }
}

export function downloadConfigBundle(config: AgentConfig): void {
  const bundle: WaFlowExportBundle = {
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    config,
  };
  const blob = new Blob([JSON.stringify(bundle, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = config.brandName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'waflow';
  a.href = url;
  a.download = `${slug}-agent-config.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function parseImportedConfig(jsonText: string): AgentConfig {
  const parsed = JSON.parse(jsonText) as Partial<WaFlowExportBundle & AgentConfig>;
  const candidate = parsed.config ? parsed.config : parsed;
  if (!candidate || typeof candidate !== 'object') {
    throw new Error('Invalid configuration file format.');
  }
  return {
    ...DEFAULT_AGENT_CONFIG,
    ...candidate,
    quickPrompts: Array.isArray(candidate.quickPrompts)
      ? candidate.quickPrompts.filter((p): p is string => typeof p === 'string')
      : DEFAULT_AGENT_CONFIG.quickPrompts,
    knowledgeBase: Array.isArray(candidate.knowledgeBase)
      ? candidate.knowledgeBase.filter(
          (item) =>
            item &&
            typeof item.id === 'string' &&
            typeof item.title === 'string' &&
            typeof item.content === 'string'
        )
      : DEFAULT_AGENT_CONFIG.knowledgeBase,
    automation: mergeAutomationConfig(candidate.automation),
  };
}
