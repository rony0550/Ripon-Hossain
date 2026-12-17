import { NextRequest, NextResponse } from 'next/server';
import {
  buildAgentSystemInstruction,
  extractProductAttachments,
} from '@/lib/gemini';
import { generateAgentReply } from '@/lib/ai-router';
import {
  evaluateAutomationTriggers,
  mergeAutomationConfig,
} from '@/lib/automation';
import { DEFAULT_AGENT_CONFIG } from '@/lib/default-config';
import {
  catalogProductsToKnowledgeItems,
  searchCatalogWithContext,
} from '@/lib/catalog';
import { loadLiveCatalogProducts } from '@/lib/catalog-server';
import { extractOrderFromReply } from '@/lib/orders';
import type { AgentConfig, CatalogProduct, CatalogSourceConfig } from '@/lib/types';

interface IncomingTurn {
  role: 'user' | 'assistant' | 'human';
  text: string;
}

export async function POST(req: NextRequest) {
  const startedAt = Date.now();
  try {
    const body = (await req.json()) as {
      message?: string;
      history?: IncomingTurn[];
      config?: Partial<AgentConfig>;
      catalogProducts?: CatalogProduct[];
      catalogSource?: Partial<CatalogSourceConfig>;
    };

    const userMessage = typeof body.message === 'string' ? body.message.trim() : '';
    if (!userMessage) {
      return NextResponse.json(
        { error: 'Please enter a message to send to the agent.' },
        { status: 400 }
      );
    }

    // Keep the last 10 turns for compact WhatsApp-style conversation memory
    const recentHistory = Array.isArray(body.history)
      ? body.history
          .filter(
            (turn) =>
              turn &&
              typeof turn.text === 'string' &&
              turn.text.trim().length > 0
          )
          .slice(-10)
      : [];

    const historyContext = recentHistory
      .slice(-2)
      .map((turn) => turn.text.trim())
      .join(' ');

    const clientCatalog = Array.isArray(body.catalogProducts)
      ? body.catalogProducts
      : [];
    const rawCatalog = await loadLiveCatalogProducts({
      sheetUrlOverride:
        typeof body.catalogSource?.sheetUrl === 'string'
          ? body.catalogSource.sheetUrl
          : undefined,
      autoSyncOverride:
        typeof body.catalogSource?.autoSync === 'boolean'
          ? body.catalogSource.autoSync
          : undefined,
      clientRecords: clientCatalog,
    });
    const catalogResult = searchCatalogWithContext(
      userMessage,
      rawCatalog,
      25,
      historyContext
    );
    const matchedCatalogItems = catalogProductsToKnowledgeItems(
      catalogResult.items
    );

    const baseKnowledge = Array.isArray(body.config?.knowledgeBase)
      ? body.config.knowledgeBase
      : DEFAULT_AGENT_CONFIG.knowledgeBase;

    const mergedConfig: AgentConfig = {
      ...DEFAULT_AGENT_CONFIG,
      ...(body.config ?? {}),
      knowledgeBase: [...baseKnowledge, ...matchedCatalogItems],
    };

    const automation = mergeAutomationConfig(mergedConfig.automation);
    const trigger = evaluateAutomationTriggers(userMessage, automation);

    if (trigger.type === 'handoff') {
      return NextResponse.json({
        reply: trigger.replyText,
        attachments: [],
        latencyMs: Date.now() - startedAt,
        model: `automation:handoff (${trigger.matchedKeyword})`,
        provider: 'automation',
      });
    }

    if (trigger.type === 'instant_rule') {
      return NextResponse.json({
        reply: trigger.replyText,
        attachments: [],
        latencyMs: Date.now() - startedAt,
        model: `automation:${trigger.ruleName}`,
        provider: 'automation',
      });
    }

    const systemInstruction = buildAgentSystemInstruction(
      { ...mergedConfig, automation },
      {
        totalCatalogCount: catalogResult.totalCatalogCount,
        exactCatalogMatchCount: catalogResult.exactMatchCount,
        guidedHint:
          trigger.type === 'guided_rule'
            ? { ruleName: trigger.ruleName, contextHint: trigger.contextHint }
            : null,
      }
    );

    const fallbackText =
      mergedConfig.fallbackMessage ||
      'Thanks for your message. A team member will follow up shortly.';

    const generated = await generateAgentReply({
      systemInstruction,
      history: recentHistory,
      userMessage,
      fallbackMessage: fallbackText,
    });

    const orderExtract = extractOrderFromReply(generated.rawText);
    const extracted = extractProductAttachments(
      orderExtract.cleanText,
      mergedConfig.knowledgeBase
    );
    const cleanText = extracted.cleanText;
    const attachments = automation.includeProductCards
      ? extracted.attachments
      : [];

    return NextResponse.json({
      reply: cleanText,
      attachments,
      capturedOrder: automation.orderCaptureEnabled ? orderExtract.order : null,
      latencyMs: Date.now() - startedAt,
      model: generated.model,
      provider: generated.provider,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to generate agent reply.';
    const lower = message.toLowerCase();
    const status = lower.includes('not configured')
      ? 503
      : lower.includes('api_key') || lower.includes('permission_denied')
      ? 403
      : lower.includes('resource_exhausted') || lower.includes('429')
      ? 429
      : 500;

    return NextResponse.json({ error: message }, { status });
  }
}
