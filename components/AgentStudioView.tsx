'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Bot,
  Check,
  CheckCheck,
  Copy,
  MessageSquare,
  Pause,
  Play,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { AGENT_PRESETS } from '@/lib/default-config';
import {
  DEFAULT_AUTOMATION_CONFIG,
  mergeAutomationConfig,
} from '@/lib/automation';
import type { UiLang } from '@/lib/i18n';
import type {
  AgentConfig,
  AgentTone,
  AutomationConfig,
  AutomationRule,
  DashboardTab,
  ReplyLanguage,
  StoreProfile,
  StoreType,
} from '@/lib/types';

interface AgentStudioViewProps {
  stores: StoreProfile[];
  activeStoreId: string;
  config: AgentConfig;
  uiLang: UiLang;
  onSelectStore: (storeId: string) => void;
  onAddStore: (newStore: StoreProfile) => void;
  onDuplicateStore: (storeId: string) => void;
  onDeleteStore: (storeId: string) => void;
  onSaveConfig: (
    next: AgentConfig,
    toastMessage?: string,
    storeType?: StoreType
  ) => void;
  onNavigate: (tab: DashboardTab) => void;
}

type StudioSection = 'brand' | 'automation' | 'voice' | 'prompts' | 'preview';
type OrderFieldKey = 'name' | 'phone' | 'address' | 'variant';

const STORE_TYPES: Array<{
  id: StoreType;
  en: string;
  bn: string;
  presetId?: string;
}> = [
  { id: 'E-Commerce', en: 'E-Commerce Store', bn: 'ই-কমার্স স্টোর', presetId: 'ecommerce' },
  { id: 'Digital Agency', en: 'Digital Agency', bn: 'ডিজিটাল এজেন্সি', presetId: 'agency' },
  { id: 'Medical Clinic', en: 'Medical Clinic', bn: 'মেডিকেল ক্লিনিক', presetId: 'clinic' },
  { id: 'Restaurant', en: 'Restaurant / Cafe', bn: 'রেস্টুরেন্ট / ক্যাফে' },
  { id: 'Real Estate', en: 'Real Estate', bn: 'রিয়েল এস্টেট' },
  { id: 'Custom', en: 'Custom Business', bn: 'কাস্টম ব্যবসা' },
];

const TONE_OPTIONS: Array<{
  id: AgentTone;
  en: string;
  bn: string;
  descEn: string;
  descBn: string;
}> = [
  {
    id: 'friendly',
    en: 'Friendly',
    bn: 'বন্ধুসুলভ',
    descEn: 'Warm & approachable',
    descBn: 'আন্তরিক ও সহজবোধ্য',
  },
  {
    id: 'professional',
    en: 'Professional',
    bn: 'প্রফেশনাল',
    descEn: 'Clear & trustworthy',
    descBn: 'স্পষ্ট ও বিশ্বাসযোগ্য',
  },
  {
    id: 'concise',
    en: 'Concise',
    bn: 'সংক্ষিপ্ত',
    descEn: 'Fast, short replies',
    descBn: 'দ্রুত ও ছোট উত্তর',
  },
  {
    id: 'sales',
    en: 'Sales-focused',
    bn: 'সেলস ফোকাসড',
    descEn: 'Guides leads to buy',
    descBn: 'ক্রেতাকে অর্ডারে নেয়',
  },
];

const LANGUAGE_OPTIONS: Array<{ id: ReplyLanguage; en: string; bn: string }> = [
  {
    id: 'auto',
    en: 'Auto-match customer language',
    bn: 'কাস্টমারের ভাষায় অটো রিপ্লাই',
  },
  { id: 'english', en: 'English only', bn: 'শুধু ইংরেজি' },
  { id: 'bengali', en: 'Bengali (বাংলা)', bn: 'শুধু বাংলা' },
  { id: 'hindi', en: 'Hindi', bn: 'হিন্দি' },
  { id: 'spanish', en: 'Spanish', bn: 'স্প্যানিশ' },
  { id: 'arabic', en: 'Arabic', bn: 'আরবি' },
];

const ORDER_FIELD_OPTIONS: Array<{
  id: OrderFieldKey;
  en: string;
  bn: string;
}> = [
  { id: 'name', en: 'Customer full name', bn: 'কাস্টমারের নাম' },
  { id: 'phone', en: 'Active phone number', bn: 'মোবাইল নম্বর' },
  { id: 'address', en: 'Delivery address', bn: 'ডেলিভারি ঠিকানা' },
  { id: 'variant', en: 'Size / color / quantity', bn: 'সাইজ / কালার / পরিমাণ' },
];

const RULE_PRESETS: Array<{
  id: string;
  labelEn: string;
  labelBn: string;
  rule: AutomationRule;
}> = [
  {
    id: 'preset-payment',
    labelEn: '+ Payment & bKash',
    labelBn: '+ পেমেন্ট ও বিকাশ',
    rule: {
      id: 'rule-payment-preset',
      name: 'Payment & bKash Info',
      keywords: ['bkash', 'nagad', 'payment', 'বিকাশ', 'নগদ', 'পেমেন্ট'],
      replyText:
        'আমরা Cash on Delivery এবং bKash/Nagad পেমেন্ট গ্রহণ করি। অর্ডার কনফার্ম করতে আপনার নাম, ঠিকানা ও মোবাইল নম্বর দিন।',
      mode: 'ai_guided',
      enabled: true,
    },
  },
  {
    id: 'preset-delivery',
    labelEn: '+ Delivery Charge & Time',
    labelBn: '+ ডেলিভারি চার্জ ও সময়',
    rule: {
      id: 'rule-delivery-preset',
      name: 'Delivery Charge & ETA',
      keywords: ['delivery', 'shipping', 'courier', 'ডেলিভারি', 'চার্জ', 'কুরিয়ার'],
      replyText:
        'ঢাকার ভেতরে ডেলিভারি চার্জ ৭০ টাকা (১–২ দিন) এবং ঢাকার বাইরে ১২০ টাকা (২–৪ দিন)।',
      mode: 'instant',
      enabled: true,
    },
  },
  {
    id: 'preset-location',
    labelEn: '+ Showroom / Hours',
    labelBn: '+ শোরুম ঠিকানা ও সময়',
    rule: {
      id: 'rule-location-preset',
      name: 'Store Hours & Location',
      keywords: ['location', 'address', 'showroom', 'open', 'ঠিকানা', 'শোরুম', 'খোলা'],
      replyText:
        'আমাদের অনলাইন অর্ডার ২৪/৭ খোলা এবং সাপোর্ট টিম প্রতিদিন সকাল ১০টা থেকে রাত ৮টা পর্যন্ত সক্রিয় থাকে।',
      mode: 'instant',
      enabled: true,
    },
  },
];

function createUniqueStoreId(): string {
  return `store-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function buildTypeContentDefaults(storeName: string, storeType: StoreType) {
  const matchedPreset = AGENT_PRESETS.find(
    (p) =>
      (storeType === 'E-Commerce' && p.id === 'ecommerce') ||
      (storeType === 'Digital Agency' && p.id === 'agency') ||
      (storeType === 'Medical Clinic' && p.id === 'clinic')
  );

  const restaurantDefaults = {
    welcomeMessage: `Hi! Welcome to ${storeName}. I can share our menu, delivery times, or help you place a food order.`,
    systemInstructions:
      'Assist guests with menu items, prices, opening hours, table booking, and delivery orders strictly from the catalog and knowledge base. Keep replies short and appetizing.',
    quickPrompts: [
      'Show me today’s popular dishes',
      'Do you deliver right now?',
      'মেনু ও দাম বলুন',
      'Can I reserve a table for 4?',
    ],
  };

  const realEstateDefaults = {
    welcomeMessage: `Hello! Welcome to ${storeName}. Ask about available listings, pricing, or schedule a property visit.`,
    systemInstructions:
      'Qualify buyers and tenants politely. Share only verified property details from the knowledge base and catalog, and collect preferred area, budget, and viewing time.',
    quickPrompts: [
      'What apartments are available?',
      'Can I schedule a site visit?',
      'ফ্ল্যাটের দাম কত?',
      'Do you offer installment plans?',
    ],
  };

  const welcomeMessage =
    storeType === 'Restaurant'
      ? restaurantDefaults.welcomeMessage
      : storeType === 'Real Estate'
      ? realEstateDefaults.welcomeMessage
      : matchedPreset?.config.welcomeMessage?.replace(
          /Northline Goods|Harbor Digital Studio|Greenfield Care Clinic/g,
          storeName
        ) || `Hi! Welcome to ${storeName}. How can I help you today?`;

  const systemInstructions =
    storeType === 'Restaurant'
      ? restaurantDefaults.systemInstructions
      : storeType === 'Real Estate'
      ? realEstateDefaults.systemInstructions
      : matchedPreset?.config.systemInstructions ||
        `Act as the helpful WhatsApp assistant for ${storeName}. Match the customer's language and answer strictly from the knowledge base and product catalog.`;

  const quickPrompts =
    storeType === 'Restaurant'
      ? restaurantDefaults.quickPrompts
      : storeType === 'Real Estate'
      ? realEstateDefaults.quickPrompts
      : matchedPreset?.config.quickPrompts || [
          'What products or services do you offer?',
          'How can I contact support?',
          'আপনাদের সার্ভিসগুলো কী কী?',
        ];

  return {
    welcomeMessage,
    systemInstructions,
    quickPrompts,
    tone: (storeType === 'Digital Agency' ? 'professional' : 'friendly') as AgentTone,
    knowledgeBase: matchedPreset?.knowledgeBase || [],
  };
}

function buildDefaultTemplateForType(
  storeName: string,
  agentName: string,
  storeType: StoreType,
  replyLanguage: ReplyLanguage
): StoreProfile {
  const defaults = buildTypeContentDefaults(storeName, storeType);

  return {
    id: createUniqueStoreId(),
    storeType,
    brandName: storeName,
    businessName: storeName,
    agentName: agentName || 'Assistant',
    supportEmail: '',
    whatsappDisplayNumber: '',
    tone: defaults.tone,
    replyLanguage,
    welcomeMessage: defaults.welcomeMessage,
    fallbackMessage:
      "I don't have that exact detail right now. Let me note it for a team member to follow up shortly.",
    systemInstructions: defaults.systemInstructions,
    businessHours: 'Sat–Thu, 10:00 AM – 8:00 PM',
    autoReplyEnabled: true,
    quickPrompts: defaults.quickPrompts,
    knowledgeBase: defaults.knowledgeBase,
    automation: DEFAULT_AUTOMATION_CONFIG,
    updatedAt: new Date().toISOString().slice(0, 10),
  };
}

export default function AgentStudioView({
  stores,
  activeStoreId,
  config,
  uiLang,
  onSelectStore,
  onAddStore,
  onDuplicateStore,
  onDeleteStore,
  onSaveConfig,
  onNavigate,
}: AgentStudioViewProps) {
  const isBn = uiLang === 'bn';
  const activeStore =
    stores.find((s) => s.id === activeStoreId) ?? stores[0] ?? null;

  const [section, setSection] = useState<StudioSection>('automation');
  const [draft, setDraft] = useState<AgentConfig>(() => ({
    ...config,
    automation: mergeAutomationConfig(config.automation),
  }));
  const [storeType, setStoreType] = useState<StoreType>(
    activeStore?.storeType ?? 'E-Commerce'
  );
  const [dirty, setDirty] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Rule builder inputs
  const [ruleName, setRuleName] = useState('');
  const [ruleKeywords, setRuleKeywords] = useState('');
  const [ruleMode, setRuleMode] = useState<'instant' | 'ai_guided'>('ai_guided');
  const [ruleReplyText, setRuleReplyText] = useState('');
  const [ruleError, setRuleError] = useState<string | null>(null);

  // Handoff comma-separated text buffer so typing commas works naturally
  const [handoffKeywordsText, setHandoffKeywordsText] = useState(() =>
    mergeAutomationConfig(config.automation).handoffKeywords.join(', ')
  );

  // Quick prompts editor
  const [newPrompt, setNewPrompt] = useState('');

  // Add Store modal state (kept outside main <form> to prevent double-submit conflicts)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newStoreName, setNewStoreName] = useState('');
  const [newStoreAgent, setNewStoreAgent] = useState('');
  const [newStoreType, setNewStoreType] = useState<StoreType>('E-Commerce');
  const [newStoreLang, setNewStoreLang] = useState<ReplyLanguage>('auto');
  const [modalError, setModalError] = useState<string | null>(null);
  const [isCreatingStore, setIsCreatingStore] = useState(false);
  const creatingStoreRef = useRef(false);

  // Sync draft when switching stores or when external store config hydrates/updates
  const prevStoreIdRef = useRef<string>(activeStoreId);
  useEffect(() => {
    const storeChanged = prevStoreIdRef.current !== activeStoreId;
    if (storeChanged || !dirty) {
      prevStoreIdRef.current = activeStoreId;
      const mergedAutomation = mergeAutomationConfig(config.automation);
      setDraft({
        ...config,
        automation: mergedAutomation,
      });
      setHandoffKeywordsText(mergedAutomation.handoffKeywords.join(', '));
      setStoreType(activeStore?.storeType ?? 'E-Commerce');
      setDirty(false);
      setValidationError(null);
      setConfirmDeleteId(null);
      setRuleError(null);
    }
  }, [activeStoreId, activeStore?.storeType, config, dirty]);

  useEffect(() => {
    if (!addModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAddModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [addModalOpen]);

  const automation = mergeAutomationConfig(draft.automation);
  const activeRulesCount = automation.keywordRules.filter((r) => r.enabled).length;

  function openAddModal() {
    setNewStoreName('');
    setNewStoreAgent('');
    setNewStoreType('E-Commerce');
    setNewStoreLang('auto');
    setModalError(null);
    creatingStoreRef.current = false;
    setIsCreatingStore(false);
    setAddModalOpen(true);
  }

  function closeAddModal() {
    setAddModalOpen(false);
    setModalError(null);
    creatingStoreRef.current = false;
    setIsCreatingStore(false);
  }

  function updateField<K extends keyof AgentConfig>(key: K, value: AgentConfig[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    if (validationError) setValidationError(null);
  }

  function updateAutomation(patch: Partial<AutomationConfig>) {
    setDraft((prev) => ({
      ...prev,
      automation: {
        ...mergeAutomationConfig(prev.automation),
        ...patch,
      },
    }));
    setDirty(true);
    if (validationError) setValidationError(null);
  }

  function handleSave(e?: React.FormEvent) {
    if (e) e.preventDefault();

    const trimmedBusiness = draft.businessName.trim();
    const trimmedBrand = draft.brandName.trim() || trimmedBusiness;
    const trimmedAgent = draft.agentName.trim() || 'Assistant';

    if (!trimmedBusiness) {
      setSection('brand');
      setValidationError(
        isBn
          ? 'স্টোর বা ব্যবসার নাম লিখুন।'
          : 'Please enter a store or business name.'
      );
      return;
    }

    const cleanedDraft: AgentConfig = {
      ...draft,
      brandName: trimmedBrand,
      businessName: trimmedBusiness,
      agentName: trimmedAgent,
      supportEmail: draft.supportEmail.trim(),
      whatsappDisplayNumber: draft.whatsappDisplayNumber.trim(),
      businessHours: draft.businessHours.trim(),
      welcomeMessage:
        draft.welcomeMessage.trim() || `Hi! Welcome to ${trimmedBusiness}.`,
      fallbackMessage:
        draft.fallbackMessage.trim() ||
        "I don't have that exact detail right now. Let me note it for a team member to follow up shortly.",
      systemInstructions: draft.systemInstructions.trim(),
      automation: mergeAutomationConfig({
        ...automation,
        handoffKeywords: handoffKeywordsText
          .split(',')
          .map((k) => k.trim())
          .filter(Boolean),
      }),
    };

    setDraft(cleanedDraft);
    setDirty(false);
    setValidationError(null);
    onSaveConfig(
      cleanedDraft,
      isBn
        ? `${cleanedDraft.businessName} স্টোরের অটোমেশন ও সেটিংস সেভ হয়েছে।`
        : `Saved automation & settings for ${cleanedDraft.businessName}.`,
      storeType
    );
  }

  function handleApplyStoreTypeTemplate() {
    const storeName = draft.businessName.trim() || 'Our Store';
    const template = buildTypeContentDefaults(storeName, storeType);
    setDraft((prev) => ({
      ...prev,
      tone: template.tone,
      welcomeMessage: template.welcomeMessage,
      systemInstructions: template.systemInstructions,
      quickPrompts: template.quickPrompts,
    }));
    setDirty(true);
  }

  function handleAddAutomationRule() {
    const cleanName = ruleName.trim();
    const keywords = ruleKeywords
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean);
    const cleanReply = ruleReplyText.trim();

    if (!cleanName || keywords.length === 0 || !cleanReply) {
      setRuleError(
        isBn
          ? 'রুল নাম, অন্তত ১টি কীওয়ার্ড এবং রিপ্লাই টেক্সট লিখুন।'
          : 'Please enter a rule name, at least one keyword, and a reply message.'
      );
      return;
    }

    const newRule: AutomationRule = {
      id: `rule-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 80),
      keywords: keywords.slice(0, 20),
      replyText: cleanReply.slice(0, 1000),
      mode: ruleMode,
      enabled: true,
    };

    updateAutomation({
      keywordRules: [newRule, ...automation.keywordRules].slice(0, 25),
    });

    setRuleName('');
    setRuleKeywords('');
    setRuleReplyText('');
    setRuleMode('ai_guided');
    setRuleError(null);
  }

  function handleApplyRulePreset(presetRule: AutomationRule) {
    const exists = automation.keywordRules.some(
      (r) =>
        r.id === presetRule.id ||
        r.name.toLowerCase() === presetRule.name.toLowerCase()
    );
    if (exists) {
      setRuleName(presetRule.name);
      setRuleKeywords(presetRule.keywords.join(', '));
      setRuleMode(presetRule.mode);
      setRuleReplyText(presetRule.replyText);
      setRuleError(null);
      return;
    }
    updateAutomation({
      keywordRules: [
        {
          ...presetRule,
          id: `${presetRule.id}-${Date.now().toString(36)}`,
        },
        ...automation.keywordRules,
      ].slice(0, 25),
    });
  }

  function handleToggleRule(ruleId: string) {
    updateAutomation({
      keywordRules: automation.keywordRules.map((r) =>
        r.id === ruleId ? { ...r, enabled: !r.enabled } : r
      ),
    });
  }

  function handleDeleteRule(ruleId: string) {
    updateAutomation({
      keywordRules: automation.keywordRules.filter((r) => r.id !== ruleId),
    });
  }

  function handleToggleOrderField(field: OrderFieldKey) {
    const exists = automation.orderRequiredFields.includes(field);
    const nextFields = exists
      ? automation.orderRequiredFields.filter((f) => f !== field)
      : [...automation.orderRequiredFields, field];
    updateAutomation({ orderRequiredFields: nextFields });
  }

  function handleAppendInstructionPreset(snippet: string) {
    const existing = draft.systemInstructions.trim();
    if (existing.toLowerCase().includes(snippet.toLowerCase().slice(0, 24))) {
      return;
    }
    updateField(
      'systemInstructions',
      existing ? `${existing}\n\n${snippet}` : snippet
    );
  }

  function handleAddPrompt() {
    const cleaned = newPrompt.trim();
    if (!cleaned) return;
    if (draft.quickPrompts.length >= 12) return;
    if (
      draft.quickPrompts.some((p) => p.toLowerCase() === cleaned.toLowerCase())
    ) {
      setNewPrompt('');
      return;
    }
    updateField('quickPrompts', [...draft.quickPrompts, cleaned]);
    setNewPrompt('');
  }

  function handleRemovePrompt(index: number) {
    updateField(
      'quickPrompts',
      draft.quickPrompts.filter((_, idx) => idx !== index)
    );
  }

  function handleCreateStoreSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (creatingStoreRef.current) return;

    const cleanedName = newStoreName.trim();
    if (!cleanedName) {
      setModalError(
        isBn
          ? 'অনুগ্রহ করে স্টোর বা ব্র্যান্ডের নাম লিখুন।'
          : 'Please enter a store or brand name.'
      );
      return;
    }

    const duplicateExists = stores.some(
      (s) => s.businessName.trim().toLowerCase() === cleanedName.toLowerCase()
    );
    if (duplicateExists) {
      setModalError(
        isBn
          ? 'এই নামে ইতিমধ্যে একটি স্টোর আছে। অন্য নাম দিন।'
          : 'A store with this name already exists. Please use a unique name.'
      );
      return;
    }

    creatingStoreRef.current = true;
    setIsCreatingStore(true);
    setModalError(null);

    const created = buildDefaultTemplateForType(
      cleanedName,
      newStoreAgent.trim() || 'Assistant',
      newStoreType,
      newStoreLang
    );

    onAddStore(created);
    setSection('automation');
    closeAddModal();
  }

  const tabs: Array<{ id: StudioSection; en: string; bn: string }> = [
    {
      id: 'automation',
      en: `Automation (${activeRulesCount})`,
      bn: `অটোমেশন (${activeRulesCount})`,
    },
    { id: 'brand', en: 'Brand & Type', bn: 'ব্র্যান্ড ও টাইপ' },
    { id: 'voice', en: 'Voice & Rules', bn: 'টোন ও নিয়ম' },
    { id: 'prompts', en: 'Quick Prompts', bn: 'কুইক প্রম্পট' },
    { id: 'preview', en: 'Preview', bn: 'প্রিভিউ' },
  ];

  return (
    <>
      <form
        onSubmit={handleSave}
        className="space-y-5 sm:space-y-6 pb-4 lg:pb-6 max-w-5xl"
      >
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1
              className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn
                ? 'এজেন্ট ও অটোমেশন স্টুডিও'
                : 'Agent & Automation Studio'}
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-slate-600">
              {isBn
                ? 'কীওয়ার্ড অটো-রিপ্লাই, হিউম্যান হ্যান্ডঅফ এবং স্মার্ট অর্ডার কালেকশন রুল সেট করুন।'
                : 'Configure keyword auto-replies, human handoff triggers, and automated order capture per store.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {dirty && (
              <span className="hidden sm:inline-block text-[11px] font-medium text-amber-700 px-2">
                {isBn ? 'সেভ করা হয়নি' : 'Unsaved changes'}
              </span>
            )}
            <button
              type="button"
              onClick={() => onNavigate('simulator')}
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              {isBn ? 'লাইভ টেস্ট' : 'Test live'}
            </button>
            <button
              type="submit"
              className="flex-1 sm:flex-none min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              {dirty
                ? isBn
                  ? 'পরিবর্তন সেভ করুন'
                  : 'Save changes'
                : isBn
                ? 'সেভ করা আছে'
                : 'Saved'}
            </button>
          </div>
        </div>

        {validationError && (
          <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{validationError}</span>
          </div>
        )}

        {/* Multi-Store Switcher */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2
              className="text-sm font-semibold text-slate-900"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isBn
                ? `আপনার ব্র্যান্ড / স্টোরসমূহ (${stores.length})`
                : `Your brands & stores (${stores.length})`}
            </h2>
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {isBn ? 'নতুন স্টোর যোগ করুন' : 'Add store'}
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible">
            {stores.map((store) => {
              const isSelected = store.id === activeStoreId;
              const isConfirmingDelete = confirmDeleteId === store.id;
              const storeAutomation = mergeAutomationConfig(store.automation);
              const enabledRules = storeAutomation.keywordRules.filter(
                (r) => r.enabled
              ).length;

              return (
                <div
                  key={store.id}
                  onClick={() => {
                    if (!isSelected) {
                      setConfirmDeleteId(null);
                      onSelectStore(store.id);
                    }
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!isSelected) {
                        setConfirmDeleteId(null);
                        onSelectStore(store.id);
                      }
                    }
                  }}
                  className={`min-w-[245px] sm:min-w-0 rounded-xl border p-4 transition-colors cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'border-emerald-600 bg-emerald-50/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate flex items-center gap-1.5">
                        <Store
                          className={`h-3.5 w-3.5 shrink-0 ${
                            isSelected ? 'text-emerald-700' : 'text-slate-400'
                          }`}
                        />
                        <span className="truncate">{store.businessName}</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500 truncate">
                        {store.storeType} · {store.agentName}
                      </p>
                      <p className="mt-1 text-[11px] text-slate-500 font-mono">
                        {enabledRules} rules ·{' '}
                        {store.autoReplyEnabled ? 'Auto ON' : 'Paused'}
                      </p>
                    </div>
                    {isSelected && (
                      <span className="text-[11px] font-medium text-emerald-700 shrink-0">
                        {isBn ? 'সক্রিয়' : 'Active'}
                      </span>
                    )}
                  </div>

                  <div
                    className="flex items-center gap-2 pt-2 border-t border-slate-100"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => onDuplicateStore(store.id)}
                      className="inline-flex items-center gap-1 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      <Copy className="h-3 w-3" />
                      {isBn ? 'কপি' : 'Duplicate'}
                    </button>

                    {stores.length > 1 && (
                      <div className="ml-auto flex items-center gap-2">
                        {isConfirmingDelete ? (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDeleteStore(store.id);
                              }}
                              className="py-1 text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                            >
                              {isBn ? 'নিশ্চিত মুছুন' : 'Confirm'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                            >
                              {isBn ? 'না' : 'Cancel'}
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(store.id)}
                            className="inline-flex items-center gap-1 py-1 text-[11px] font-medium text-slate-500 hover:text-red-700 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" />
                            {isBn ? 'মুছুন' : 'Delete'}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Compact Automation Status Strip */}
        <section className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <p className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>
                {isBn
                  ? 'অটোমেশন ইঞ্জিন স্ট্যাটাস'
                  : 'Automation engine summary'}
              </span>
            </p>
            <p className="text-xs text-slate-500 leading-relaxed">
              <span
                className={
                  draft.autoReplyEnabled
                    ? 'font-medium text-emerald-700'
                    : 'font-medium text-amber-700'
                }
              >
                {draft.autoReplyEnabled
                  ? isBn
                    ? 'অটো-রিপ্লাই চালু'
                    : 'Auto-Reply ON'
                  : isBn
                  ? 'অটো-রিপ্লাই বন্ধ'
                  : 'Auto-Reply Paused'}
              </span>
              {' · '}
              <span className="tabular-nums">
                {activeRulesCount}{' '}
                {isBn ? 'টি অ্যাক্টিভ রুল' : 'active keyword rules'}
              </span>
              {' · '}
              <span>
                {automation.orderCaptureEnabled
                  ? isBn
                    ? 'অর্ডার কালেকশন চালু'
                    : 'Order Intake ON'
                  : isBn
                  ? 'অর্ডার কালেকশন বন্ধ'
                  : 'Order Intake OFF'}
              </span>
              {' · '}
              <span>
                {automation.handoffEnabled
                  ? isBn
                    ? 'হিউম্যান হ্যান্ডঅফ চালু'
                    : 'Handoff ON'
                  : isBn
                  ? 'হ্যান্ডঅফ বন্ধ'
                  : 'Handoff OFF'}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                updateField('autoReplyEnabled', !draft.autoReplyEnabled)
              }
              className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                draft.autoReplyEnabled
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
              }`}
            >
              {draft.autoReplyEnabled ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              {draft.autoReplyEnabled
                ? isBn
                  ? 'অটো-রিপ্লাই পজ করুন'
                  : 'Pause auto-reply'
                : isBn
                ? 'অটো-রিপ্লাই চালু করুন'
                : 'Enable auto-reply'}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('knowledge')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
            >
              <BookOpen className="h-3.5 w-3.5 text-slate-500" />
              {isBn ? 'নলেজ ও ক্যাটালগ' : 'Knowledge & Catalog'}
            </button>
          </div>
        </section>

        {/* Section Tabs */}
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 overflow-x-auto">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id)}
              className={`flex-1 min-w-fit min-h-[40px] rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                section === tab.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {isBn ? tab.bn : tab.en}
            </button>
          ))}
        </div>

        {/* Section: Automation Engine */}
        {section === 'automation' && (
          <div className="space-y-5">
            {/* A. Keyword Auto-Reply Rules */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                <div>
                  <h2
                    className="text-base font-semibold text-slate-900 flex items-center gap-2"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    <Zap className="h-4 w-4 text-emerald-600" />
                    {isBn
                      ? 'কীওয়ার্ড অটো-রিপ্লাই রুলস'
                      : 'Keyword auto-reply rules'}
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    {isBn
                      ? 'কাস্টমারের মেসেজে নির্দিষ্ট শব্দ মিললে সাথে সাথে (0ms) ফিক্সড রিপ্লাই পাঠান অথবা AI-কে সঠিক গাইডলাইন দিন।'
                      : 'Send an instant 0ms exact response or inject verified guidance into the AI when customer messages match keywords.'}
                  </p>
                </div>
              </div>

              {/* 1-Click Presets */}
              <div className="space-y-2">
                <span className="block text-xs font-medium text-slate-600">
                  {isBn
                    ? 'এক ক্লিকে টেমপ্লেট রুল যোগ করুন'
                    : 'One-click starter rules'}
                </span>
                <div className="flex flex-wrap gap-2">
                  {RULE_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => handleApplyRulePreset(preset.rule)}
                      className="min-h-[38px] rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer whitespace-nowrap"
                    >
                      {isBn ? preset.labelBn : preset.labelEn}
                    </button>
                  ))}
                </div>
              </div>

              {/* New Rule Builder */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-3.5">
                <p className="text-xs font-semibold text-slate-800">
                  {isBn ? 'নতুন অটোমেশন রুল তৈরি করুন' : 'Create automation rule'}
                </p>

                {ruleError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                    {ruleError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">
                      {isBn ? 'রুলের নাম *' : 'Rule name *'}
                    </span>
                    <input
                      type="text"
                      value={ruleName}
                      onChange={(e) => {
                        setRuleName(e.target.value);
                        if (ruleError) setRuleError(null);
                      }}
                      placeholder={
                        isBn
                          ? 'যেমন: রিটার্ন পলিসি বা বিকাশ নম্বর'
                          : 'e.g., Delivery Fee or Return Policy'
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </label>

                  <label className="block space-y-1">
                    <span className="text-xs font-medium text-slate-700">
                      {isBn ? 'অটোমেশন মোড' : 'Execution mode'}
                    </span>
                    <select
                      value={ruleMode}
                      onChange={(e) =>
                        setRuleMode(
                          e.target.value === 'instant' ? 'instant' : 'ai_guided'
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                    >
                      <option value="ai_guided">
                        {isBn
                          ? 'AI-Guided (প্রশ্ন অনুযায়ী স্মার্ট উত্তর)'
                          : 'AI-Guided (adaptive with context)'}
                      </option>
                      <option value="instant">
                        {isBn
                          ? 'Instant 0ms (হুবহু সরাসরি রিপ্লাই)'
                          : 'Instant 0ms (exact auto-reply)'}
                      </option>
                    </select>
                  </label>
                </div>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn
                      ? 'ট্রিগার কীওয়ার্ড (কমা দিয়ে আলাদা করুন) *'
                      : 'Trigger keywords (comma-separated) *'}
                  </span>
                  <input
                    type="text"
                    value={ruleKeywords}
                    onChange={(e) => {
                      setRuleKeywords(e.target.value);
                      if (ruleError) setRuleError(null);
                    }}
                    placeholder={
                      isBn
                        ? 'যেমন: delivery, charge, ডেলিভারি, চার্জ'
                        : 'e.g., delivery, shipping, charge, ডেলিভারি'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs font-medium text-slate-700">
                    {isBn
                      ? 'অটো রিপ্লাই বা AI গাইডলাইন *'
                      : 'Reply text or AI guidance *'}
                  </span>
                  <textarea
                    rows={2}
                    value={ruleReplyText}
                    onChange={(e) => {
                      setRuleReplyText(e.target.value);
                      if (ruleError) setRuleError(null);
                    }}
                    placeholder={
                      isBn
                        ? 'কীওয়ার্ড মিললে এই উত্তর বা নিয়মটি পাঠানো হবে...'
                        : 'Message to send or instruction for the AI when keywords match...'
                    }
                    className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                  />
                </label>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={handleAddAutomationRule}
                    className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isBn ? 'অটোমেশন রুল যোগ করুন' : 'Add automation rule'}
                  </button>
                </div>
              </div>

              {/* Saved Keyword Rules */}
              <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
                {automation.keywordRules.length === 0 ? (
                  <p className="p-5 text-xs text-slate-500 text-center">
                    {isBn
                      ? 'এখনো কোনো কীওয়ার্ড রুল যোগ করা হয়নি।'
                      : 'No keyword automation rules yet. Add one above or pick a starter preset.'}
                  </p>
                ) : (
                  automation.keywordRules.map((rule) => (
                    <div
                      key={rule.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span
                            className={`text-sm font-semibold ${
                              rule.enabled ? 'text-slate-900' : 'text-slate-400 line-through'
                            }`}
                          >
                            {rule.name}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            ·{' '}
                            {rule.mode === 'instant'
                              ? isBn
                                ? 'Instant 0ms'
                                : 'Instant 0ms'
                              : isBn
                              ? 'AI-Guided'
                              : 'AI-Guided'}{' '}
                            · {rule.enabled ? (isBn ? 'চালু' : 'Active') : isBn ? 'পজড' : 'Paused'}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 font-mono break-words">
                          {isBn ? 'ট্রিগার:' : 'Keywords:'} {rule.keywords.join(', ')}
                        </p>
                        <p className="text-xs text-slate-700 leading-relaxed break-words">
                          {rule.replyText}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule.id)}
                          className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap ${
                            rule.enabled
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {rule.enabled ? (
                            <>
                              <Pause className="h-3.5 w-3.5" />
                              {isBn ? 'পজ' : 'Pause'}
                            </>
                          ) : (
                            <>
                              <Play className="h-3.5 w-3.5" />
                              {isBn ? 'চালু' : 'Enable'}
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRule(rule.id)}
                          aria-label="Delete automation rule"
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* B. Human Handoff Escalation */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
              <label className="flex items-start justify-between gap-4 cursor-pointer">
                <div className="space-y-1">
                  <span
                    className="text-base font-semibold text-slate-900 flex items-center gap-2"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                    {isBn
                      ? 'অটোমেটিক হিউম্যান হ্যান্ডঅফ (Escalation)'
                      : 'Automatic human handoff escalation'}
                  </span>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'রিফান্ড, অভিযোগ বা মানুষের সাথে কথা বলার শব্দ পেলে AI সাথে সাথে থেমে যাবে এবং কনভার্সেশন ইনবক্সে পাঠাবে।'
                      : 'Automatically pause AI replies on live WhatsApp threads when escalation keywords are detected and send a handoff notice.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={automation.handoffEnabled}
                  onChange={(e) =>
                    updateAutomation({ handoffEnabled: e.target.checked })
                  }
                  className="mt-1 h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
                />
              </label>

              {automation.handoffEnabled && (
                <div className="grid grid-cols-1 gap-4 pt-2 border-t border-slate-100">
                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700">
                      {isBn
                        ? 'হ্যান্ডঅফ ট্রিগার কীওয়ার্ড (কমা দিয়ে আলাদা)'
                        : 'Handoff trigger keywords (comma-separated)'}
                    </span>
                    <input
                      type="text"
                      value={handoffKeywordsText}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setHandoffKeywordsText(raw);
                        updateAutomation({
                          handoffKeywords: raw
                            .split(',')
                            .map((k) => k.trim())
                            .filter(Boolean),
                        });
                      }}
                      placeholder="refund, complaint, human, manager, রিফান্ড, অভিযোগ"
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </label>

                  <label className="block space-y-1.5">
                    <span className="text-xs font-medium text-slate-700">
                      {isBn
                        ? 'হ্যান্ডঅফ কনফার্মেশন মেসেজ'
                        : 'Handoff confirmation reply'}
                    </span>
                    <textarea
                      rows={2}
                      value={automation.handoffMessage}
                      onChange={(e) =>
                        updateAutomation({ handoffMessage: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                    />
                  </label>
                </div>
              )}
            </section>

            {/* C. Order Capture & Response Formatting */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
              <div>
                <h2
                  className="text-base font-semibold text-slate-900 flex items-center gap-2"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  <ShoppingBag className="h-4 w-4 text-emerald-600" />
                  {isBn
                    ? 'অর্ডার কালেকশন ও রিপ্লাই অটোমেশন'
                    : 'Order intake & reply formatting'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'ক্রেতা কোনো উপলব্ধ পণ্য অর্ডার করতে চাইলে এজেন্ট কোন তথ্যগুলো স্বয়ংক্রিয়ভাবে চাইবে তা ঠিক করুন।'
                    : 'Control how the agent collects order details and formats WhatsApp responses.'}
                </p>
              </div>

              <label className="flex items-start justify-between gap-4 cursor-pointer pb-3 border-b border-slate-100">
                <div>
                  <span className="text-sm font-medium text-slate-900">
                    {isBn
                      ? 'স্মার্ট অর্ডার কালেকশন ফ্লো চালু রাখুন'
                      : 'Enable structured order-intake workflow'}
                  </span>
                  <p className="text-xs text-slate-500">
                    {isBn
                      ? 'পণ্য স্টকে থাকলে ক্রেতার কাছ থেকে ধাপে ধাপে অর্ডারের তথ্য নিয়ে সামারি দেখাবে।'
                      : 'Verify catalog availability first, then collect missing order fields politely.'}
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={automation.orderCaptureEnabled}
                  onChange={(e) =>
                    updateAutomation({ orderCaptureEnabled: e.target.checked })
                  }
                  className="mt-1 h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
                />
              </label>

              {automation.orderCaptureEnabled && (
                <div className="space-y-2.5">
                  <span className="block text-xs font-medium text-slate-700">
                    {isBn
                      ? 'অর্ডারের জন্য যে তথ্যগুলো চাইবে'
                      : 'Required fields to collect from buyers'}
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {ORDER_FIELD_OPTIONS.map((field) => {
                      const checked = automation.orderRequiredFields.includes(
                        field.id
                      );
                      return (
                        <label
                          key={field.id}
                          className={`min-h-[44px] flex items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium cursor-pointer transition-colors ${
                            checked
                              ? 'border-emerald-600 bg-emerald-50/60 text-emerald-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <span>{isBn ? field.bn : field.en}</span>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => handleToggleOrderField(field.id)}
                            className="h-4 w-4 accent-emerald-600 rounded cursor-pointer"
                          />
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                <label className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/60">
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">
                      {isBn
                        ? 'সংক্ষিপ্ত হোয়াটসঅ্যাপ রিপ্লাই'
                        : 'Concise mobile replies'}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5 block">
                      {isBn
                        ? 'রিপ্লাই ২–৪ লাইনের মধ্যে স্পষ্ট ও ঝরঝরে রাখুন।'
                        : 'Keep answers crisp (2–4 short sentences).'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={automation.conciseReplies}
                    onChange={(e) =>
                      updateAutomation({ conciseReplies: e.target.checked })
                    }
                    className="mt-0.5 h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                </label>

                <label className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 p-3.5 cursor-pointer hover:bg-slate-50/60">
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">
                      {isBn
                        ? 'অটো প্রোডাক্ট কার্ড দেখান'
                        : 'Auto-attach product cards'}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5 block">
                      {isBn
                        ? 'পণ্য মিললে দামসহ প্রোডাক্ট কার্ড সাথে যুক্ত করুন।'
                        : 'Attach matching catalog cards with price & image.'}
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={automation.includeProductCards}
                    onChange={(e) =>
                      updateAutomation({ includeProductCards: e.target.checked })
                    }
                    className="mt-0.5 h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
                  />
                </label>
              </div>
            </section>
          </div>
        )}

        {/* Section: Brand & Store Type */}
        {section === 'brand' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'ব্র্যান্ড ও স্টোরের ধরন' : 'Brand & store identity'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isBn
                  ? 'এই তথ্যগুলো ড্যাশবোর্ড, সিমুলেটর ও এআই রিপ্লাইয়ে ব্যবহৃত হবে।'
                  : 'These details appear across the dashboard, simulator, and AI replies.'}
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="block text-xs font-medium text-slate-700">
                  {isBn ? 'স্টোর বা ব্যবসার ধরন' : 'Business / store type'}
                </span>
                <button
                  type="button"
                  onClick={handleApplyStoreTypeTemplate}
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:border-emerald-200 hover:text-emerald-800 cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 text-emerald-600" />
                  {isBn ? 'এই ধরনের টেমপ্লেট বসান' : 'Apply type template'}
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {STORE_TYPES.map((t) => {
                  const active = storeType === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setStoreType(t.id);
                        setDirty(true);
                      }}
                      className={`min-h-[44px] text-left rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {isBn ? t.bn : t.en}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'প্ল্যাটফর্ম ব্র্যান্ড নাম' : 'Platform brand name'}
                </span>
                <input
                  type="text"
                  value={draft.brandName}
                  onChange={(e) => updateField('brandName', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'স্টোর / ব্যবসার নাম *' : 'Store / business name *'}
                </span>
                <input
                  type="text"
                  required
                  value={draft.businessName}
                  onChange={(e) => updateField('businessName', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'এআই এজেন্টের নাম' : 'AI agent name'}
                </span>
                <input
                  type="text"
                  value={draft.agentName}
                  onChange={(e) => updateField('agentName', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'হোয়াটসঅ্যাপ নম্বর' : 'WhatsApp display number'}
                </span>
                <input
                  type="text"
                  value={draft.whatsappDisplayNumber}
                  onChange={(e) =>
                    updateField('whatsappDisplayNumber', e.target.value)
                  }
                  placeholder="+880 1700-000000"
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'সাপোর্ট ইমেইল' : 'Support email'}
                </span>
                <input
                  type="email"
                  value={draft.supportEmail}
                  onChange={(e) => updateField('supportEmail', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'অফিস সময়' : 'Business hours'}
                </span>
                <input
                  type="text"
                  value={draft.businessHours}
                  onChange={(e) => updateField('businessHours', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>
            </div>

            <label className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 cursor-pointer">
              <div>
                <span className="text-sm font-medium text-slate-900">
                  {isBn
                    ? 'অটোমেটিক এআই রিপ্লাই চালু রাখুন'
                    : 'Enable automatic AI replies'}
                </span>
                <p className="text-xs text-slate-500">
                  {isBn
                    ? 'এই স্টোরে আসা মেসেজে এআই নিজে উত্তর দেবে।'
                    : 'Allow the AI agent to reply automatically for this store.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={draft.autoReplyEnabled}
                onChange={(e) => updateField('autoReplyEnabled', e.target.checked)}
                className="h-5 w-5 accent-emerald-600 rounded cursor-pointer shrink-0"
              />
            </label>
          </section>
        )}

        {/* Section: Voice & Instructions */}
        {section === 'voice' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
              <div>
                <h2
                  className="text-base font-semibold text-slate-900"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {isBn ? 'টোন, ভাষা ও নির্দেশনা' : 'Voice, language & instructions'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? 'এই স্টোরের এজেন্ট কীভাবে কথা বলবে এবং কী নিয়ম মানবে তা ঠিক করুন। এআই শুধু ক্যাটালগ ও নলেজ বেসের তথ্য থেকেই উত্তর দেবে।'
                    : 'Define how this store’s agent speaks. The AI answers strictly from your Product Catalog and Knowledge Base.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('knowledge')}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                <BookOpen className="h-3.5 w-3.5" />
                {isBn ? 'ক্যাটালগ ও FAQ দেখুন' : 'Open Catalog & FAQ'}
              </button>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-medium text-slate-700">
                {isBn ? 'কথোপকথনের ধরন (Tone)' : 'Conversation tone'}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {TONE_OPTIONS.map((tone) => {
                  const active = draft.tone === tone.id;
                  return (
                    <button
                      key={tone.id}
                      type="button"
                      onClick={() => updateField('tone', tone.id)}
                      className={`min-h-[56px] text-left rounded-lg border px-3 py-2.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-xs font-semibold">
                        {isBn ? tone.bn : tone.en}
                      </p>
                      <p className="text-[11px] opacity-75 mt-0.5">
                        {isBn ? tone.descBn : tone.descEn}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="block space-y-1.5 max-w-sm">
              <span className="text-xs font-medium text-slate-700">
                {isBn ? 'রিপ্লাই ভাষা' : 'Reply language'}
              </span>
              <select
                value={draft.replyLanguage}
                onChange={(e) =>
                  updateField('replyLanguage', e.target.value as ReplyLanguage)
                }
                className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.id} value={lang.id}>
                    {isBn ? lang.bn : lang.en}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                {isBn ? 'স্বাগতম মেসেজ (Welcome Message)' : 'Welcome message'}
              </span>
              <textarea
                rows={2}
                value={draft.welcomeMessage}
                onChange={(e) => updateField('welcomeMessage', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700">
                {isBn ? 'ফলব্যাক মেসেজ (তথ্য না থাকলে)' : 'Fallback message'}
              </span>
              <textarea
                rows={2}
                value={draft.fallbackMessage}
                onChange={(e) => updateField('fallbackMessage', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </label>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  {isBn
                    ? 'সিস্টেম নির্দেশনা (System Instructions)'
                    : 'System instructions'}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      handleAppendInstructionPreset(
                        'Never invent prices, discounts, or stock counts. Only quote items found in the verified catalog or knowledge base.'
                      )
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                  >
                    {isBn ? '+ ক্যাটালগ-অনলি গার্ড' : '+ Strict catalog guard'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      handleAppendInstructionPreset(
                        'When a user asks to buy an available item, confirm item price first and ask for Name, Phone, and Delivery Address.'
                      )
                    }
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer"
                  >
                    {isBn ? '+ অর্ডার কনফার্মেশন রুল' : '+ Order intake prompt'}
                  </button>
                </div>
              </div>
              <textarea
                rows={5}
                value={draft.systemInstructions}
                onChange={(e) => updateField('systemInstructions', e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
            </div>
          </section>
        )}

        {/* Section: Interactive Quick Prompts */}
        {section === 'prompts' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5">
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'সিমুলেটর কুইক প্রম্পট' : 'Quick test prompts'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isBn
                  ? 'সিমুলেটরে এক ট্যাপে টেস্ট করার জন্য প্রশ্নগুলো যোগ বা বাদ দিন (সর্বোচ্চ ১২টি)।'
                  : 'Add or remove one-tap test questions shown inside the Live Simulator (max 12).'}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={newPrompt}
                onChange={(e) => setNewPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddPrompt();
                  }
                }}
                placeholder={
                  isBn
                    ? 'নতুন প্রশ্ন লিখুন (যেমন: ডেলিভারি চার্জ কত?)'
                    : 'Type a quick prompt (e.g., What is your delivery fee?)'
                }
                className="flex-1 rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
              />
              <button
                type="button"
                onClick={handleAddPrompt}
                disabled={!newPrompt.trim() || draft.quickPrompts.length >= 12}
                className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                {isBn ? 'যোগ করুন' : 'Add prompt'}
              </button>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {draft.quickPrompts.length === 0 ? (
                <p className="p-4 text-xs text-slate-500 text-center">
                  {isBn ? 'কোনো কুইক প্রম্পট নেই।' : 'No quick prompts added yet.'}
                </p>
              ) : (
                draft.quickPrompts.map((prompt, index) => (
                  <div
                    key={`${prompt}-${index}`}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <p className="text-sm text-slate-800 break-words">{prompt}</p>
                    <button
                      type="button"
                      onClick={() => handleRemovePrompt(index)}
                      aria-label="Remove prompt"
                      className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {/* Section: Mobile WhatsApp Preview */}
        {section === 'preview' && (
          <section className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6 space-y-4">
            <div>
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn ? 'মোবাইল হোয়াটসঅ্যাপ প্রিভিউ' : 'Mobile WhatsApp preview'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isBn
                  ? 'কাস্টমারের ফোনে আপনার স্টোরের প্রথম মেসেজটি যেমন দেখাবে।'
                  : 'How this store’s greeting appears on a customer’s phone.'}
              </p>
            </div>

            <div className="mx-auto max-w-sm rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
              <div className="flex items-center gap-3 bg-emerald-800 px-4 py-3 text-white">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-emerald-600 text-sm font-semibold shrink-0">
                  {(draft.agentName || 'A').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {draft.agentName} · {draft.businessName}
                  </p>
                  <p className="text-[11px] text-emerald-100/90 truncate">
                    {storeType} ·{' '}
                    {draft.whatsappDisplayNumber || '+880 1700-000000'}
                  </p>
                </div>
              </div>
              <div
                className="p-4 space-y-3 min-h-[260px]"
                style={{ backgroundColor: '#EFEAE2' }}
              >
                <div className="max-w-[88%] rounded-xl rounded-tl-xs bg-white px-3.5 py-2.5 shadow-xs">
                  <p className="text-sm leading-relaxed text-slate-900">
                    {draft.welcomeMessage}
                  </p>
                  <p className="mt-1 text-right text-[10px] text-slate-500 font-mono">
                    10:00 AM
                  </p>
                </div>
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-xl rounded-tr-xs bg-emerald-100 px-3.5 py-2.5 shadow-xs">
                    <p className="text-sm text-slate-900">
                      {draft.quickPrompts[0] || 'Hello!'}
                    </p>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[10px] text-slate-500 font-mono">
                      <span>10:01 AM</span>
                      <CheckCheck className="h-3.5 w-3.5 text-sky-600" />
                    </div>
                  </div>
                </div>
                <div className="pt-2 flex flex-wrap gap-1.5">
                  {draft.quickPrompts.slice(0, 3).map((prompt) => (
                    <span
                      key={prompt}
                      className="rounded-lg border border-slate-200 bg-white/95 px-2.5 py-1 text-[11px] text-slate-700"
                    >
                      {prompt}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Mobile In-Flow Bottom Action Bar (sits cleanly above mobile bottom nav) */}
        <div className="flex sm:hidden items-center gap-2 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('simulator')}
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-700 cursor-pointer"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {isBn ? 'টেস্ট করুন' : 'Test live'}
          </button>
          <button
            type="submit"
            className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2.5 text-xs font-medium text-white cursor-pointer"
          >
            <Check className="h-3.5 w-3.5" />
            {dirty
              ? isBn
                ? 'সেভ করুন'
                : 'Save changes'
              : isBn
              ? 'সেভড'
              : 'Saved'}
          </button>
        </div>
      </form>

      {/* Add New Store Modal (bottom sheet on mobile, centered dialog on desktop) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-slate-900/45 backdrop-blur-[1px]"
          onClick={closeAddModal}
        >
          <div
            className="w-full max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 bg-white shadow-xl max-h-[90dvh] overflow-y-auto waflow-scroll pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
              <h2
                className="text-base font-semibold text-slate-900"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {isBn
                  ? 'নতুন ব্র্যান্ড / স্টোর তৈরি করুন'
                  : 'Create new brand or store'}
              </h2>
              <button
                type="button"
                onClick={closeAddModal}
                aria-label="Close modal"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-md p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStoreSubmit} className="p-5 space-y-4">
              {modalError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {modalError}
                </div>
              )}

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'স্টোর / ব্র্যান্ডের নাম *' : 'Store / brand name *'}
                </span>
                <input
                  type="text"
                  required
                  autoFocus
                  value={newStoreName}
                  onChange={(e) => {
                    setNewStoreName(e.target.value);
                    if (modalError) setModalError(null);
                  }}
                  placeholder={
                    isBn ? 'যেমন: আমার ফ্যাশন শপ' : 'e.g., Urban Fashion Shop'
                  }
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'স্টোরের ধরন' : 'Store type'}
                </span>
                <select
                  value={newStoreType}
                  onChange={(e) => setNewStoreType(e.target.value as StoreType)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                >
                  {STORE_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {isBn ? t.bn : t.en}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'এআই এজেন্টের নাম' : 'AI agent name'}
                </span>
                <input
                  type="text"
                  value={newStoreAgent}
                  onChange={(e) => setNewStoreAgent(e.target.value)}
                  placeholder={isBn ? 'যেমন: তানিয়া / রাফি' : 'e.g., Maya or Rafi'}
                  className="w-full rounded-lg border border-slate-200 px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700">
                  {isBn ? 'রিপ্লাই ভাষা' : 'Default reply language'}
                </span>
                <select
                  value={newStoreLang}
                  onChange={(e) =>
                    setNewStoreLang(e.target.value as ReplyLanguage)
                  }
                  className="w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-900 focus:outline-none focus:border-emerald-600"
                >
                  {LANGUAGE_OPTIONS.map((lang) => (
                    <option key={lang.id} value={lang.id}>
                      {isBn ? lang.bn : lang.en}
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeAddModal}
                  className="min-h-[44px] rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={!newStoreName.trim() || isCreatingStore}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  {isBn ? 'স্টোর তৈরি করুন' : 'Create store'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
