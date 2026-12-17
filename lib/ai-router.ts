import { GEMINI_MODEL, getGeminiClient } from '@/lib/gemini';
import {
  resolveRouterMeshCredentials,
  validateRouterEndpointUrl,
  validateRouterModel,
} from '@/lib/router-credentials';

export interface RouterMeshMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

interface RouterMeshChoice {
  message?: {
    content?:
      | string
      | Array<{
          type?: string;
          text?: string;
        }>;
  };
  text?: string;
}

interface RouterMeshResponsePayload {
  model?: string;
  choices?: RouterMeshChoice[];
  output_text?: string;
  error?:
    | string
    | {
        message?: string;
        code?: string | number;
      };
}

function extractMessageText(payload: RouterMeshResponsePayload): string {
  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const firstChoice = payload.choices?.[0];
  if (!firstChoice) return '';

  const content = firstChoice.message?.content;
  if (typeof content === 'string') {
    return content.trim();
  }
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim();
  }
  if (typeof firstChoice.text === 'string') {
    return firstChoice.text.trim();
  }
  return '';
}

export async function callRouterMeshCompletion(params: {
  endpointUrl: string;
  apiKey: string;
  model: string;
  messages: RouterMeshMessage[];
}): Promise<{ text: string; model: string }> {
  const safeUrl = validateRouterEndpointUrl(params.endpointUrl);
  const safeModel = validateRouterModel(params.model);
  const apiKey = params.apiKey.trim();

  if (!apiKey) {
    throw new Error('Router Mesh API key is missing.');
  }

  const response = await fetch(safeUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: safeModel,
      messages: params.messages,
    }),
    signal: AbortSignal.timeout(25000),
    cache: 'no-store',
  });

  const rawBody = await response.text();
  let parsed: RouterMeshResponsePayload = {};
  try {
    parsed = JSON.parse(rawBody) as RouterMeshResponsePayload;
  } catch {
    // Non-JSON response handled below
  }

  if (!response.ok) {
    const upstreamErr =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error?.message || rawBody.slice(0, 220);

    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `Router Mesh rejected the API key (${response.status}): ${upstreamErr || 'Unauthorized'}`
      );
    }
    if (response.status === 404) {
      throw new Error(
        `Router Mesh endpoint or model "${safeModel}" was not found (404). Check the URL and model ID.`
      );
    }
    if (response.status === 429) {
      throw new Error(
        `Router Mesh rate limit exceeded (429): ${upstreamErr || 'Please try again shortly.'}`
      );
    }
    throw new Error(
      `Router Mesh returned HTTP ${response.status}: ${upstreamErr || 'Request failed.'}`
    );
  }

  const text = extractMessageText(parsed);
  if (!text) {
    throw new Error('Router Mesh returned an empty completion response.');
  }

  return {
    text,
    model: parsed.model || safeModel,
  };
}

export async function generateAgentReply(params: {
  systemInstruction: string;
  history: Array<{ role: 'user' | 'assistant' | 'human'; text: string }>;
  userMessage: string;
  fallbackMessage: string;
}): Promise<{
  rawText: string;
  model: string;
  provider: 'router-mesh' | 'gemini';
}> {
  const router = await resolveRouterMeshCredentials();

  if (router.enabled && router.apiKey && router.endpointUrl && router.model) {
    const messages: RouterMeshMessage[] = [
      { role: 'system', content: params.systemInstruction },
      ...params.history
        .filter((turn) => typeof turn.text === 'string' && turn.text.trim())
        .map((turn) => ({
          role: (turn.role === 'user' ? 'user' : 'assistant') as
            | 'user'
            | 'assistant',
          content: turn.text.trim(),
        })),
      { role: 'user', content: params.userMessage },
    ];

    const completion = await callRouterMeshCompletion({
      endpointUrl: router.endpointUrl,
      apiKey: router.apiKey,
      model: router.model,
      messages,
    });

    return {
      rawText: completion.text || params.fallbackMessage,
      model: completion.model,
      provider: 'router-mesh',
    };
  }

  // Default built-in Gemini path
  const ai = getGeminiClient();
  const transcriptPrompt =
    params.history.length > 0
      ? [
          'Conversation so far:',
          ...params.history.map(
            (turn) =>
              `${turn.role === 'user' ? 'Customer' : 'Agent'}: ${turn.text.trim()}`
          ),
          `Customer: ${params.userMessage}`,
          'Reply as the Agent to the latest Customer message only, keeping full memory of earlier messages.',
        ].join('\n')
      : params.userMessage;

  const interaction = await ai.interactions.create({
    model: GEMINI_MODEL,
    input: transcriptPrompt,
    system_instruction: params.systemInstruction,
    generation_config: {
      thinking_level: 'minimal',
    },
    store: false,
  });

  return {
    rawText: interaction.output_text?.trim() || params.fallbackMessage,
    model: GEMINI_MODEL,
    provider: 'gemini',
  };
}
