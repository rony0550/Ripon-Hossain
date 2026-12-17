export type DashboardTab =
  | 'overview'
  | 'orders'
  | 'simulator'
  | 'inbox'
  | 'agent'
  | 'knowledge'
  | 'connect';

export type AgentTone = 'friendly' | 'professional' | 'concise' | 'sales';

export type ReplyLanguage =
  | 'auto'
  | 'english'
  | 'bengali'
  | 'hindi'
  | 'spanish'
  | 'arabic';

export type KnowledgeCategory =
  | 'Pricing'
  | 'Products'
  | 'FAQ'
  | 'Policies'
  | 'Hours & Contact';

export interface KnowledgeItem {
  id: string;
  title: string;
  category: KnowledgeCategory;
  content: string;
  price?: string;
  imageUrl?: string;
  sourceFile?: string;
  enabled: boolean;
  updatedAt: string;
}

export interface ProductAttachment {
  id: string;
  title: string;
  price?: string;
  imageUrl?: string;
  category: KnowledgeCategory;
}

export interface CatalogProduct {
  id: string;
  name: string;
  price: string;
  description: string;
  category?: string;
  stock?: string;
  sku?: string;
  imageUrl?: string;
  updatedAt?: string;
}

export interface CatalogSourceConfig {
  sheetUrl: string;
  autoSync: boolean;
  lastSyncedAt?: string;
  productCount?: number;
}

export interface AutomationRule {
  id: string;
  name: string;
  keywords: string[];
  replyText: string;
  mode: 'instant' | 'ai_guided';
  enabled: boolean;
}

export interface AutomationConfig {
  handoffEnabled: boolean;
  handoffKeywords: string[];
  handoffMessage: string;
  orderCaptureEnabled: boolean;
  orderRequiredFields: Array<'name' | 'phone' | 'address' | 'variant'>;
  conciseReplies: boolean;
  includeProductCards: boolean;
  keywordRules: AutomationRule[];
}

export interface AgentConfig {
  brandName: string;
  agentName: string;
  businessName: string;
  supportEmail: string;
  whatsappDisplayNumber: string;
  tone: AgentTone;
  replyLanguage: ReplyLanguage;
  welcomeMessage: string;
  fallbackMessage: string;
  systemInstructions: string;
  businessHours: string;
  autoReplyEnabled: boolean;
  quickPrompts: string[];
  knowledgeBase: KnowledgeItem[];
  automation?: AutomationConfig;
}

export type StoreType =
  | 'E-Commerce'
  | 'Digital Agency'
  | 'Medical Clinic'
  | 'Restaurant'
  | 'Real Estate'
  | 'Custom';

export interface StoreProfile extends AgentConfig {
  id: string;
  storeType: StoreType;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'human';
  text: string;
  timestamp: string;
  latencyMs?: number;
  model?: string;
  error?: boolean;
  attachments?: ProductAttachment[];
}

export interface ConversationThread {
  id: string;
  customerName: string;
  phoneNumber: string;
  aiEnabled: boolean;
  unreadCount: number;
  status: 'open' | 'resolved';
  lastMessageAt: string;
  messages: ChatMessage[];
}

export interface ServerReadiness {
  geminiConfigured: boolean;
  whatsappTokenConfigured: boolean;
  phoneNumberIdConfigured: boolean;
  verifyTokenConfigured: boolean;
  apiVersion: string;
}

export interface WaFlowExportBundle {
  version: string;
  exportedAt: string;
  config: AgentConfig;
}

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export interface CapturedOrderDraft {
  customerName: string;
  phoneNumber: string;
  address: string;
  productName: string;
  variant?: string;
  quantity: number;
  price?: string;
  notes?: string;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerName: string;
  phoneNumber: string;
  address: string;
  productName: string;
  variant?: string;
  quantity: number;
  price?: string;
  notes?: string;
  status: OrderStatus;
  source: 'whatsapp' | 'simulator' | 'manual';
  storeName?: string;
  threadId?: string;
  createdAt: string;
  updatedAt: string;
}
