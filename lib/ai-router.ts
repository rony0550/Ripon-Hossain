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
  finish_reason?: string | null;
  message?: {
    content?:
      | string
      | null
      | Array<
          | string
          | {
              type?: string;
              text?: string;
              content?: string;
            }
        >;
    reasoning_content?: string | null;
  };
  delta?: {
    content?: string | null;
  };
  text?: string | null;
}

interface RouterMeshResponsePayload {
  model?: string;
  choices?: RouterMeshChoice[];
  output_text?: string;
  response?: string;
  reply?: string;
  text?: string;
  output?: string;
  content?:
    | string
    | Array<{
        type?: string;
        text?: string;
      }>;
  message?: {
    content?: string;
  };
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
  }>;
  data?: RouterMeshResponsePayload;
  error?:
    | string
    | {
        message?: string;
        code?: string | number;
      };
}

function extractTextFromParts(
  parts: Array<string | { type?: string; text?: string; content?: string }>
): string {
  return parts
    .map((part) => {
      if (typeof part === 'string') return part;
      if (typeof part?.text === 'string') return part.text;
      if (typeof part?.content === 'string') return part.content;
      return '';
    })
    .join('')
    .trim();
}

function extractMessageText(payload: RouterMeshResponsePayload): string {
  if (!payload || typeof payload !== 'object') return '';

  if (typeof payload.output_text === 'string' && payload.output_text.trim()) {
    return payload.output_text.trim();
  }

  const firstChoice = payload.choices?.[0];
  if (firstChoice) {
    const content = firstChoice.message?.content;
    if (typeof content === 'string' && content.trim()) {
      return content.trim();
    }
    if (Array.isArray(content)) {
      const joined = extractTextFromParts(content);
      if (joined) return joined;
    }
    if (typeof firstChoice.delta?.content === 'string' && firstChoice.delta.content.trim()) {
      return firstChoice.delta.content.trim();
    }
    if (typeof firstChoice.text === 'string' && firstChoice.text.trim()) {
      return firstChoice.text.trim();
    }
  }

  if (typeof payload.message?.content === 'string' && payload.message.content.trim()) {
    return payload.message.content.trim();
  }

  if (typeof payload.content === 'string' && payload.content.trim()) {
    return payload.content.trim();
  }
  if (Array.isArray(payload.content)) {
    const joined = extractTextFromParts(payload.content);
    if (joined) return joined;
  }

  for (const key of ['response', 'reply', 'text', 'output'] as const) {
    const val = payload[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }

  const geminiParts = payload.candidates?.[0]?.content?.parts;
  if (Array.isArray(geminiParts)) {
    const joined = geminiParts
      .map((p) => (typeof p?.text === 'string' ? p.text : ''))
      .join('')
      .trim();
    if (joined) return joined;
  }

  if (payload.data && typeof payload.data === 'object') {
    const nested = extractMessageText(payload.data);
    if (nested) return nested;
  }

  return '';
}

function extractSseText(rawBody: string): { text: string; model?: string } {
  const lines = rawBody.split(/\r?\n/);
  const chunks: string[] = [];
  let model: string | undefined;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') continue;
    try {
      const evt = JSON.parse(dataStr) as RouterMeshResponsePayload;
      if (evt.model && !model) model = evt.model;
      const piece = extractMessageText(evt);
      if (piece) chunks.push(piece);
    } catch {
      // Ignore malformed SSE line
    }
  }

  return { text: chunks.join('').trim(), model };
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
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: safeModel,
      messages: params.messages,
      stream: false,
    }),
    signal: AbortSignal.timeout(25000),
    cache: 'no-store',
  });

  const contentType = (response.headers.get('content-type') || '').toLowerCase();
  const rawBody = await response.text();
  const trimmedBody = rawBody.trim();

  // Detect AI Studio private preview (__cookie_check.html / login page) or HTML error pages
  if (
    response.url.includes('__cookie_check') ||
    response.url.includes('accounts.google.com') ||
    contentType.includes('text/html') ||
    trimmedBody.startsWith('<!DOCTYPE') ||
    trimmedBody.startsWith('<html') ||
    trimmedBody.startsWith('<HTML')
  ) {
    throw new Error(
      'Router Mesh endpoint returned an HTML/login page instead of a JSON API response. If you are using a private "ais-dev-..." preview URL, it blocks server requests—please deploy/publish your Router Mesh app to a public URL or switch to Gemini.'
    );
  }

  let parsed: RouterMeshResponsePayload = {};
  let parsedAsJson = false;
  try {
    parsed = JSON.parse(rawBody) as RouterMeshResponsePayload;
    parsedAsJson = true;
  } catch {
    // May be SSE stream or plain text error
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

  if (parsedAsJson && parsed.error) {
    const errMsg =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error.message || JSON.stringify(parsed.error);
    throw new Error(`Router Mesh error: ${errMsg}`);
  }

  let text = parsedAsJson ? extractMessageText(parsed) : '';
  let resolvedModel = parsed.model || safeModel;

  if (!text && trimmedBody.includes('data:')) {
    const sse = extractSseText(rawBody);
    if (sse.text) {
      text = sse.text;
      if (sse.model) resolvedModel = sse.model;
    }
  }

  if (!text) {
    const finishReason = parsed.choices?.[0]?.finish_reason;
    if (finishReason === 'content_filter') {
      throw new Error(
        'Router Mesh blocked the response due to safety/content filtering.'
      );
    }
    if (finishReason === 'length') {
      throw new Error(
        'Router Mesh ran out of output tokens before producing text (finish_reason: length).'
      );
    }
    if (!parsedAsJson && trimmedBody) {
      throw new Error(
        `Router Mesh returned a non-JSON response: ${trimmedBody.slice(0, 140)}`
      );
    }
    throw new Error('Router Mesh returned an empty completion response.');
  }

  return {
    text,
    model: resolvedModel,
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

  if (
    router.activeProvider === 'router-mesh' &&
    router.apiKey &&
    router.endpointUrl &&
    router.model
  ) {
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

  // Gemini provider path (uses saved vault Gemini API key or server env GEMINI_API_KEY)
  const selectedGeminiModel = router.geminiModel || GEMINI_MODEL;
  const ai = getGeminiClient(router.geminiApiKey || undefined);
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
    model: selectedGeminiModel,
    input: transcriptPrompt,
    system_instruction: params.systemInstruction,
    ...(selectedGeminiModel === 'gemini-3.5-flash-lite'
      ? { generation_config: { thinking_level: 'minimal' } }
      : {}),
    store: false,
  });

  return {
    rawText: interaction.output_text?.trim() || params.fallbackMessage,
    model: selectedGeminiModel,
    provider: 'gemini',
  };
}
