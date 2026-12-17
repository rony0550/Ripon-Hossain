import { NextRequest, NextResponse } from 'next/server';
import { GEMINI_MODEL, getGeminiClient } from '@/lib/gemini';
import { resolveRouterMeshCredentials } from '@/lib/router-credentials';
import type { KnowledgeCategory } from '@/lib/types';

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

const VALID_CATEGORIES = new Set<KnowledgeCategory>([
  'Pricing',
  'Products',
  'FAQ',
  'Policies',
  'Hours & Contact',
]);

interface ExtractedPdfEntry {
  title: string;
  category: KnowledgeCategory;
  price?: string;
  content: string;
}

function normalizeCategory(raw: unknown): KnowledgeCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as KnowledgeCategory)) {
    return raw as KnowledgeCategory;
  }
  return 'FAQ';
}

function parseJsonResponse(rawText: string): Array<Record<string, unknown>> {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const parsed: unknown = JSON.parse(cleaned);
  if (Array.isArray(parsed)) {
    return parsed.filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === 'object'
    );
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as { entries?: unknown }).entries)
  ) {
    return (parsed as { entries: Array<Record<string, unknown>> }).entries;
  }
  return [];
}

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('file');

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json(
        { error: 'Please select a PDF file to upload.' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: 'The uploaded PDF file is empty.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_PDF_BYTES) {
      return NextResponse.json(
        { error: 'PDF file is too large (max 10 MB).' },
        { status: 413 }
      );
    }

    const fileName =
      file instanceof File && file.name
        ? file.name.slice(0, 120)
        : 'knowledge-faq.pdf';

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Validate PDF magic header (%PDF-)
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return NextResponse.json(
        { error: 'Please upload a valid PDF document (.pdf).' },
        { status: 400 }
      );
    }

    const base64Pdf = buffer.toString('base64');
    const router = await resolveRouterMeshCredentials();
    const ai = getGeminiClient(router.geminiApiKey || undefined);

    const interaction = await ai.interactions.create({
      model: GEMINI_MODEL,
      input: [
        {
          type: 'document',
          mime_type: 'application/pdf',
          data: base64Pdf,
        },
        {
          type: 'text',
          text: [
            'Extract all FAQs, policies, pricing details, business hours, and knowledge facts from this PDF document into clean structured entries for a WhatsApp customer support AI.',
            'Rules:',
            '- Preserve the exact original language of the PDF (Bengali, English, Banglish, etc.). Do NOT translate facts unless both appear in the PDF.',
            '- Never invent facts or prices not written in the PDF.',
            '- For Q&A sections, put the question as "title" and the exact approved answer as "content".',
            '- Classify each entry into one of: "FAQ", "Policies", "Pricing", "Products", "Hours & Contact".',
            '- Include "price" only if a specific price is mentioned.',
            '- Extract up to 40 concise, self-contained entries.',
          ].join('\n'),
        },
      ],
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: {
                type: 'string',
                description: 'Question, policy title, or topic heading.',
              },
              category: {
                type: 'string',
                enum: ['FAQ', 'Policies', 'Pricing', 'Products', 'Hours & Contact'],
              },
              price: {
                type: 'string',
                description: 'Optional price if stated in the PDF.',
              },
              content: {
                type: 'string',
                description: 'Complete factual answer or policy rule from the PDF.',
              },
            },
            required: ['title', 'category', 'content'],
          },
        },
      },
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });

    const rawOutput = interaction.output_text?.trim() || '[]';
    const rawItems = parseJsonResponse(rawOutput);

    const entries: ExtractedPdfEntry[] = rawItems
      .map((item) => {
        const title = typeof item.title === 'string' ? item.title.trim() : '';
        const content =
          typeof item.content === 'string' ? item.content.trim() : '';
        const price =
          typeof item.price === 'string' && item.price.trim()
            ? item.price.trim()
            : undefined;
        return {
          title: title.slice(0, 180),
          category: normalizeCategory(item.category),
          price,
          content: content.slice(0, 2000),
        };
      })
      .filter((e) => e.title.length > 0 && e.content.length > 0)
      .slice(0, 40);

    if (entries.length === 0) {
      return NextResponse.json(
        {
          error:
            'Could not find readable FAQ or text content inside this PDF.',
        },
        { status: 422 }
      );
    }

    return NextResponse.json({
      fileName,
      count: entries.length,
      entries,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Failed to process PDF document.';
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
