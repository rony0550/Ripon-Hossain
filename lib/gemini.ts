import { GoogleGenAI } from '@google/genai';
import {
  buildAutomationInstruction,
  mergeAutomationConfig,
} from './automation';
import type { AgentConfig, KnowledgeItem, ProductAttachment } from './types';

export const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getGeminiClient(apiKeyOverride?: string): GoogleGenAI {
  const apiKey = (apiKeyOverride ?? process.env.GEMINI_API_KEY)?.trim();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Connect & Export or in the server environment.'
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
        ? 'Sheet Data status: 0 spreadsheet rows are currently imported.'
        : `Sheet Data status: ${grounding.totalCatalogCount} total records imported from Data Sheets; ${grounding.exactCatalogMatchCount ?? 0} matched the customer query keywords.`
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
    `Conversation memory rule: Always track the ongoing conversation history accurately. Remember what item, dish, medicine, doctor, service, variant, quantity, or question the customer mentioned in earlier messages.`,
    `STRICT GROUNDING & ANTI-HALLUCINATION RULE (CRITICAL):
- You must ONLY answer using facts, prices/fees, dosages, timings, availability, policies, and records explicitly listed in the Approved Knowledge Base & Imported Data Sheets below.
- The Imported Data Sheets may represent ANY business domain (e-commerce products, restaurant menus, medicines/pharmacy items, doctor schedules, clinic services, real estate listings, or custom records). Read ALL key-value columns carefully when answering.
- NEVER invent, guess, assume, or suggest any item, dish, medicine, doctor, price, dosage, timing, discount, or policy from outside the list below.
- If a customer asks for a specific item, dish, medicine, doctor, or service that is NOT listed in the Approved Knowledge Base & Imported Data Sheets below, you MUST clearly and politely reply in the customer's language that it is currently NOT available / not found in our records (for example in Bengali: "দুঃখিত, এটি বর্তমানে আমাদের তালিকায় বা স্টকে নেই।" or in English: "Sorry, that item is not currently available in our records.").
- Do NOT recommend or push unrelated items when the requested item is missing, unless the customer explicitly asks what options are available.
- If a listed record's status/stock says "Out of stock", "0", "Unavailable", "Closed", "নেই", or "Stock Out", clearly inform the customer.`,
    `Formatting rules for WhatsApp: Keep messages concise and easy to read on a mobile screen. Avoid markdown tables, heavy headings, or excessive asterisks. Use short paragraphs or simple line breaks when listing items.`,
    automation.includeProductCards
      ? `Item card rule: ONLY when your reply directly discusses or confirms one or more available items/entries from the Approved Knowledge Base & Imported Data Sheets below, append a single line at the very end in this exact format: [PRODUCT_IDS: id1, id2] using the exact id values from the list. If no item matched or the requested item is unavailable, do NOT output a [PRODUCT_IDS: ...] tag. Never mention the tag or raw IDs inside your normal message text.`
      : '',
    automation.orderCaptureEnabled
      ? `Structured order/booking capture rule: When a customer confirms placing an order or booking for an available item/service AND you have at least the item/service name plus customer contact/delivery details (such as customer name, phone number, or delivery address) from the conversation, confirm politely and append ONE single-line machine tag at the very end: [ORDER_DATA: {"customerName":"","phoneNumber":"","address":"","productName":"","variant":"","quantity":1,"price":"","notes":""}]. Fill in accurate details from the conversation and data sheet (leave unknown optional fields empty string ""). Do NOT output [ORDER_DATA: ...] for general questions, missing/unavailable items, or before details are shared. Never mention the tag in normal message text.`
      : '',
    `If you do not know an answer to a policy/support question from the knowledge base below, do NOT fabricate facts. Use or adapt this fallback guidance: "${config.fallbackMessage || 'Please contact our support team for accurate details.'}"`,
    config.systemInstructions ? `Custom instructions:\n${config.systemInstructions}` : '',
    automationSection,
    catalogMatchNote,
    `Approved Knowledge Base & Imported Data Sheets:\n${kbSection}`,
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
