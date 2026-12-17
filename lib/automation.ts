import type { AutomationConfig, AutomationRule } from '@/lib/types';

export const DEFAULT_AUTOMATION_CONFIG: AutomationConfig = {
  handoffEnabled: true,
  handoffKeywords: [
    'refund',
    'complaint',
    'human',
    'manager',
    'agent',
    'রিফান্ড',
    'অভিযোগ',
    'মানুষ',
  ],
  handoffMessage:
    'আমাদের একজন প্রতিনিধি কিছুক্ষণের মধ্যেই আপনার সাথে সরাসরি যোগাযোগ করবেন। অনুগ্রহ করে একটু অপেক্ষা করুন।',
  orderCaptureEnabled: true,
  orderRequiredFields: ['name', 'phone', 'address', 'variant'],
  conciseReplies: true,
  includeProductCards: true,
  keywordRules: [
    {
      id: 'rule-payment-default',
      name: 'Payment Info',
      keywords: ['bkash', 'nagad', 'payment', 'বিকাশ', 'নগদ', 'পেমেন্ট'],
      replyText:
        'আমরা Cash on Delivery এবং bKash/Nagad পেমেন্ট গ্রহণ করি। অর্ডার কনফার্ম করতে প্রোডাক্টের নাম, আপনার নাম, ঠিকানা ও মোবাইল নম্বর পাঠিয়ে দিন।',
      mode: 'ai_guided',
      enabled: true,
    },
  ],
};

function sanitizeKeywords(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((k): k is string => typeof k === 'string')
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 20);
}

function sanitizeRules(raw: unknown): AutomationRule[] {
  if (!Array.isArray(raw)) return DEFAULT_AUTOMATION_CONFIG.keywordRules;
  return raw
    .filter((r): r is Record<string, unknown> => Boolean(r) && typeof r === 'object')
    .slice(0, 25)
    .map((r, idx): AutomationRule => ({
      id: typeof r.id === 'string' && r.id ? r.id : `rule-${idx + 1}`,
      name:
        typeof r.name === 'string' && r.name.trim()
          ? r.name.trim().slice(0, 80)
          : `Rule ${idx + 1}`,
      keywords: sanitizeKeywords(r.keywords),
      replyText:
        typeof r.replyText === 'string' ? r.replyText.trim().slice(0, 1000) : '',
      mode: r.mode === 'instant' ? 'instant' : 'ai_guided',
      enabled: Boolean(r.enabled ?? true),
    }))
    .filter((r) => r.keywords.length > 0 && r.replyText.length > 0);
}

export function mergeAutomationConfig(
  raw?: Partial<AutomationConfig> | null
): AutomationConfig {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_AUTOMATION_CONFIG;
  }

  const validFields = new Set(['name', 'phone', 'address', 'variant']);
  const orderRequiredFields = Array.isArray(raw.orderRequiredFields)
    ? raw.orderRequiredFields.filter(
        (f): f is 'name' | 'phone' | 'address' | 'variant' =>
          typeof f === 'string' && validFields.has(f)
      )
    : DEFAULT_AUTOMATION_CONFIG.orderRequiredFields;

  return {
    handoffEnabled: Boolean(
      raw.handoffEnabled ?? DEFAULT_AUTOMATION_CONFIG.handoffEnabled
    ),
    handoffKeywords: Array.isArray(raw.handoffKeywords)
      ? sanitizeKeywords(raw.handoffKeywords)
      : DEFAULT_AUTOMATION_CONFIG.handoffKeywords,
    handoffMessage:
      typeof raw.handoffMessage === 'string' && raw.handoffMessage.trim()
        ? raw.handoffMessage.trim()
        : DEFAULT_AUTOMATION_CONFIG.handoffMessage,
    orderCaptureEnabled: Boolean(
      raw.orderCaptureEnabled ?? DEFAULT_AUTOMATION_CONFIG.orderCaptureEnabled
    ),
    orderRequiredFields,
    conciseReplies: Boolean(
      raw.conciseReplies ?? DEFAULT_AUTOMATION_CONFIG.conciseReplies
    ),
    includeProductCards: Boolean(
      raw.includeProductCards ?? DEFAULT_AUTOMATION_CONFIG.includeProductCards
    ),
    keywordRules: Array.isArray(raw.keywordRules)
      ? sanitizeRules(raw.keywordRules)
      : DEFAULT_AUTOMATION_CONFIG.keywordRules,
  };
}

export type AutomationTriggerResult =
  | { type: 'handoff'; matchedKeyword: string; replyText: string }
  | {
      type: 'instant_rule';
      ruleName: string;
      matchedKeyword: string;
      replyText: string;
    }
  | {
      type: 'guided_rule';
      ruleName: string;
      matchedKeyword: string;
      contextHint: string;
    }
  | { type: 'none' };

function findMatchedKeyword(messageLower: string, keywords: string[]): string | null {
  for (const kw of keywords) {
    const clean = kw.trim().toLowerCase();
    if (clean.length >= 2 && messageLower.includes(clean)) {
      return kw.trim();
    }
  }
  return null;
}

export function evaluateAutomationTriggers(
  userMessage: string,
  automation: AutomationConfig
): AutomationTriggerResult {
  const lower = userMessage.trim().toLowerCase();
  if (!lower) return { type: 'none' };

  if (automation.handoffEnabled && automation.handoffKeywords.length > 0) {
    const matched = findMatchedKeyword(lower, automation.handoffKeywords);
    if (matched) {
      return {
        type: 'handoff',
        matchedKeyword: matched,
        replyText: automation.handoffMessage,
      };
    }
  }

  for (const rule of automation.keywordRules) {
    if (!rule.enabled || rule.keywords.length === 0 || !rule.replyText) {
      continue;
    }
    const matched = findMatchedKeyword(lower, rule.keywords);
    if (matched) {
      if (rule.mode === 'instant') {
        return {
          type: 'instant_rule',
          ruleName: rule.name,
          matchedKeyword: matched,
          replyText: rule.replyText,
        };
      }
      return {
        type: 'guided_rule',
        ruleName: rule.name,
        matchedKeyword: matched,
        contextHint: rule.replyText,
      };
    }
  }

  return { type: 'none' };
}

export function buildAutomationInstruction(
  automation: AutomationConfig,
  guidedHint?: { ruleName: string; contextHint: string } | null
): string {
  const lines: string[] = [];

  if (automation.orderCaptureEnabled && automation.orderRequiredFields.length > 0) {
    const fieldLabels: Record<'name' | 'phone' | 'address' | 'variant', string> = {
      name: 'Customer Full Name',
      phone: 'Active Phone Number',
      address: 'Delivery Address',
      variant: 'Size / Color / Quantity',
    };
    const requiredList = automation.orderRequiredFields
      .map((f) => fieldLabels[f])
      .join(', ');
    lines.push(
      `Automated order intake workflow: When a customer expresses intent to buy or place an order for an available product, verify the product exists in the catalog first, then politely ask for the missing details among: ${requiredList}. Summarize the order clearly once provided.`
    );
  }

  if (automation.conciseReplies) {
    lines.push(
      'Response length automation: Keep WhatsApp replies crisp and concise (2 to 4 short sentences max unless listing requested items).'
    );
  }

  if (!automation.includeProductCards) {
    lines.push(
      'Product card attachment disabled: Do NOT append [PRODUCT_IDS: ...] tags.'
    );
  }

  if (guidedHint) {
    lines.push(
      `Active keyword automation rule ("${guidedHint.ruleName}") matched this message. Follow and include this approved automation guidance accurately:\n${guidedHint.contextHint}`
    );
  }

  return lines.join('\n\n');
}
