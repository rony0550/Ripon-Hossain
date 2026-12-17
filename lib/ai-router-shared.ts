export type AiProvider = 'gemini' | 'router-mesh';

export const DEFAULT_AI_PROVIDER: AiProvider = 'gemini';

export const DEFAULT_ROUTER_MESH_ENDPOINT =
  'https://ais-dev-bepop6sdytj2nuwosmjopr-971866855915.asia-northeast1.run.app/api/v1/chat/completions';

export const DEFAULT_ROUTER_MESH_MODEL = 'google/gemini-3.5-flash-lite';

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const CUSTOM_MODEL_SENTINEL = '__custom__';

export interface RouterMeshModelOption {
  id: string;
  label: string;
  providerNote: string;
}

export const ROUTER_MESH_MODELS: RouterMeshModelOption[] = [
  {
    id: 'google/gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    providerNote: 'google/gemini-3.5-flash-lite',
  },
  {
    id: 'google/gemini-1.5-flash-lite',
    label: 'Gemini 1.5 Flash Lite',
    providerNote: 'google/gemini-1.5-flash-lite',
  },
  {
    id: 'google/gemini-1.5-flash',
    label: 'Gemini 1.5 Flash',
    providerNote: 'google/gemini-1.5-flash',
  },
  {
    id: 'google/gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    providerNote: 'google/gemini-2.5-flash-lite',
  },
  {
    id: 'google/gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    providerNote: 'google/gemini-2.5-flash',
  },
  {
    id: 'hydrogen',
    label: 'Hydrogen',
    providerNote: 'hydrogen',
  },
  {
    id: 'google/hydrogen',
    label: 'Hydrogen (Google)',
    providerNote: 'google/hydrogen',
  },
  {
    id: 'router-mesh/hydrogen',
    label: 'Hydrogen (Router Mesh)',
    providerNote: 'router-mesh/hydrogen',
  },
];

export const GEMINI_MODELS: RouterMeshModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    providerNote: 'Fast & low latency',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    providerNote: 'Balanced chat & reasoning',
  },
  {
    id: 'gemini-2.5-flash',
    label: 'Gemini 2.5 Flash',
    providerNote: 'General purpose',
  },
  {
    id: 'gemini-2.5-flash-lite',
    label: 'Gemini 2.5 Flash Lite',
    providerNote: 'High throughput',
  },
];

export interface RouterMeshPublicStatus {
  activeProvider: AiProvider;
  enabled: boolean;
  endpointUrl: string;
  model: string;
  hasApiKey: boolean;
  apiKeyMasked: string | null;
  geminiModel: string;
  hasGeminiApiKey: boolean;
  geminiApiKeyMasked: string | null;
  geminiEnvConfigured: boolean;
  source: 'env' | 'vault' | 'memory' | 'none';
  updatedAt?: string;
}
