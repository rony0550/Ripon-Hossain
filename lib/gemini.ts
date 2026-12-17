import { GoogleGenAI } from '@google/genai';
import {
  buildAutomationInstruction,
  mergeAutomationConfig,
} from './automation';
import type { AgentConfig, KnowledgeItem, ProductAttachment } from './types';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured in the server environment.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const TONE_GUIDANCE: Record<AgentConfig['tone'], string> = {
  friendly: 'Warm, approachable, conversational, and helpful.',
  professional: 'Polite, clear, trustworthy, and business-appropriate.',
  concise: 'Direct, crisp, and brief — ideal for fast WhatsApp reading.',
  sales: 'Persuasive yet respectful; highlight value and invite the next step clearly.',
};

const LANGUAGE_GUIDANCE: Record<AgentConfig['replyLanguage'], string> = {
  auto: 'Always reply in the same language the customer writes in (English, Bengali, Banglish, Hindi, Spanish, Arabic, etc.).',
  english: 'Always reply in clear English.',
  bengali: 'Always reply in natural, polite Bengali (বাংলা).',
  hindi: 'Always reply in natural, polite Hindi.',
  spanish: 'Always reply in natural, polite Spanish.',
  arabic: 'Always reply in natural, polite Arabic.',
};

export interface GroundingContextInfo {
  totalCatalogCount?: number;
  exactCatalogMatchCount?: number;
  guidedHint?: { ruleName: string; contextHint: string } | null;
}

export function buildAgentSystemInstruction(
  config: Partial<AgentConfig>,
  grounding?: GroundingContextInfo
): string {
  const enabledItems: KnowledgeItem[] = Array.isArray(config.knowledgeBase)
    ? config.knowledgeBase.filter((item) => item.enabled)
    : [];

  const kbSection =
    enabledItems.length > 0
      ? enabledItems
          .map((item, idx) => {
            const meta = [
              `id=${item.id}`,
              `category=${item.category}`,
              item.price ? `price=${item.price}` : '',
              item.imageUrl ? 'hasImage=true' : '',
              item.sourceFile ? `source=${item.sourceFile}` : '',
            ]
              .filter(Boolean)
              .join(', ');
            return `${idx + 1}. [${meta}] ${item.title}\n${item.content}`;
          })
          .join('\n\n')
      : 'No knowledge base or catalog entries are currently available.';

  const tone = config.tone ? TONE_GUIDANCE[config.tone] : TONE_GUIDANCE.friendly;
  const language = config.replyLanguage
    ? LANGUAGE_GUIDANCE[config.replyLanguage]
    : LANGUAGE_GUIDANCE.auto;

  const catalogMatchNote =
    typeof grounding?.totalCatalogCount === 'number'
      ? grounding.totalCatalogCount === 0
        ? 'Catalog status: The Product Catalog currently has 0 products uploaded.'
        : `Catalog status: ${grounding.totalCatalogCount} total products in catalog; ${grounding.exactCatalogMatchCount ?? 0} matched the customer query keywords.`
      : '';

  const automation = mergeAutomationConfig(config.automation);
  const automationSection = buildAutomationInstruction(
    automation,
    grounding?.guidedHint
  );

  return [
    `You are ${config.agentName || 'WaFlow Assistant'}, the official WhatsApp AI Agent for ${config.businessName || 'this business'}.`,
    `Tone: ${tone}`,
    `Language rule: ${language}`,
    `Business hours: ${config.businessHours || 'Not specified'}`,
    `Support email: ${config.supportEmail || 'Not specified'}`,
    `Conversation memory rule: Always track the ongoing conversation history accurately. Remember what product, size, variant, quantity, or question the customer mentioned in earlier messages.`,
    `STRICT GROUNDING & ANTI-HALLUCINATION RULE (CRITICAL):
- You must ONLY answer using facts, prices, stock availability, policies, and products explicitly listed in the Approved Knowledge Base & Product Catalog below.
- NEVER invent, guess, assume, or suggest any product, price, feature, discount, or policy from outside the list below.
- If a customer asks for a specific product (by name, type, brand, or SKU) and that product is NOT listed in the Approved Knowledge Base & Product Catalog below, you MUST clearly and politely reply in the customer's language that this product is currently NOT available / not in our stock or catalog (for example in Bengali: "দুঃখিত, এই প্রোডাক্টটি বর্তমানে আমাদের ক্যাটালগ বা স্টকে নেই।" or in English: "Sorry, that product is not currently available in our catalog.").
- Do NOT recommend or push unrelated products when the requested product is missing, unless the customer explicitly asks what products you have.
- If a listed product's Stock says "Out of stock", "0", "Unavailable", "নেই", or "Stock Out", clearly inform the customer that it is currently out of stock.`,
    `Formatting rules for WhatsApp: Keep messages concise and easy to read on a mobile screen. Avoid markdown tables, heavy headings, or excessive asterisks. Use short paragraphs or simple line breaks when listing items.`,
    automation.includeProductCards
      ? `Product card rule: ONLY when your reply directly discusses or confirms one or more available Products that exist in the Approved Knowledge Base & Product Catalog below, append a single line at the very end in this exact format: [PRODUCT_IDS: id1, id2] using the exact id values from the list. If no product matched or the requested product is unavailable, do NOT output a [PRODUCT_IDS: ...] tag. Never mention the tag or raw IDs inside your normal message text.`
      : '',
    automation.orderCaptureEnabled
      ? `Structured order capture rule: When a customer confirms placing an order for an available product AND you have at least the product name plus customer contact/delivery details (such as customer name, phone number, or delivery address) from the conversation, confirm the order politely and append ONE single-line machine tag at the very end: [ORDER_DATA: {"customerName":"","phoneNumber":"","address":"","productName":"","variant":"","quantity":1,"price":"","notes":""}]. Fill in accurate details from the conversation and catalog (leave unknown optional fields empty string ""). Do NOT output [ORDER_DATA: ...] for general questions, missing/out-of-stock products, or before details are shared. Never mention the tag in normal message text.`
      : '',
    `If you do not know an answer to a non-product policy/support question from the knowledge base below, do NOT fabricate facts. Use or adapt this fallback guidance: "${config.fallbackMessage || 'Please contact our support team for accurate details.'}"`,
    config.systemInstructions ? `Custom instructions:\n${config.systemInstructions}` : '',
    automationSection,
    catalogMatchNote,
    `Approved Knowledge Base & Product Catalog:\n${kbSection}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function extractProductAttachments(
  rawReply: string,
  knowledgeBase: KnowledgeItem[]
): { cleanText: string; attachments: ProductAttachment[] } {
  const tagRegex = /\[PRODUCT_IDS:\s*([^\]]*)\]/gi;
  const requestedIds = new Set<string>();
  let explicitNoneTag = false;

  let match: RegExpExecArray | null = tagRegex.exec(rawReply);
  while (match !== null) {
    const tokens = match[1]
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.some((id) => id.toLowerCase() === 'none')) {
      explicitNoneTag = true;
    }
    tokens
      .filter((id) => id.toLowerCase() !== 'none')
      .forEach((id) => requestedIds.add(id));
    match = tagRegex.exec(rawReply);
  }

  const cleanText = rawReply
    .replace(tagRegex, '')
    .replace(/\[ORDER_DATA:[\s\S]*?\]/gi, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const attachments: ProductAttachment[] = [];
  if (requestedIds.size > 0) {
    for (const item of knowledgeBase) {
      if (item.enabled && requestedIds.has(item.id)) {
        attachments.push({
          id: item.id,
          title: item.title,
          price: item.price,
          imageUrl: item.imageUrl,
          category: item.category,
        });
      }
    }
  }

  const indicatesUnavailable =
    /\b(out of stock|not available|unavailable|stock out|don't have|do not have)\b|নেই|স্টক নেই|শেষ হয়ে গেছে|পাওয়া যাচ্ছে না/i.test(
      cleanText
    );

  // Helpful fallback: if the model mentioned an available product title verbatim without the tag, attach it
  if (attachments.length === 0 && !explicitNoneTag && !indicatesUnavailable) {
    const lowerText = cleanText.toLowerCase();
    for (const item of knowledgeBase) {
      if (
        item.enabled &&
        item.category === 'Products' &&
        item.title.length >= 4 &&
        lowerText.includes(item.title.toLowerCase())
      ) {
        attachments.push({
          id: item.id,
          title: item.title,
          price: item.price,
          imageUrl: item.imageUrl,
          category: item.category,
        });
      }
    }
  }

  return { cleanText, attachments: attachments.slice(0, 4) };
}
