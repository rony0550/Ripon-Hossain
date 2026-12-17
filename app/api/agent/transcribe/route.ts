import { NextRequest, NextResponse } from 'next/server';
import { GEMINI_MODEL, getGeminiClient } from '@/lib/gemini';
import { resolveRouterMeshCredentials } from '@/lib/router-credentials';

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get('audio');

    if (!file || !(file instanceof Blob)) {
      return NextResponse.json(
        { error: 'No audio recording was received.' },
        { status: 400 }
      );
    }

    if (file.size === 0) {
      return NextResponse.json(
        { error: 'The audio recording is empty. Please try speaking again.' },
        { status: 400 }
      );
    }

    if (file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { error: 'Audio recording is too large (max 10 MB).' },
        { status: 413 }
      );
    }

    const mimeType = (file.type || 'audio/webm').split(';')[0].trim();
    const arrayBuffer = await file.arrayBuffer();
    const base64Audio = Buffer.from(arrayBuffer).toString('base64');

    const router = await resolveRouterMeshCredentials();
    const ai = getGeminiClient(router.geminiApiKey || undefined);
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType,
                data: base64Audio,
              },
            },
            {
              text: [
                'Transcribe the spoken words in this audio exactly as spoken, automatically detecting any language (Bengali, English, Banglish, Hindi, Arabic, Spanish, or mixed languages).',
                'Rules:',
                '- Output ONLY the plain transcribed text with natural punctuation.',
                '- Do NOT translate, summarize, add commentary, or wrap in quotes.',
                '- If the audio is silent or contains no clear speech, output an empty string.',
              ].join('\n'),
            },
          ],
        },
      ],
    });

    const text = (response.text || '').trim();
    return NextResponse.json({ text });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to transcribe audio.';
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
