import { NextRequest, NextResponse } from 'next/server';
import {
  clearRouterMeshConfig,
  getPublicRouterMeshStatus,
  saveRouterMeshConfig,
  syncEncryptedRouterMeshConfig,
} from '@/lib/router-credentials';
import {
  DEFAULT_ROUTER_MESH_ENDPOINT,
  DEFAULT_ROUTER_MESH_MODEL,
} from '@/lib/ai-router-shared';

export async function GET() {
  try {
    const status = await getPublicRouterMeshStatus();
    return NextResponse.json(status);
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Unable to load Router Mesh configuration.';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      action?: 'save' | 'clear' | 'sync';
      enabled?: boolean;
      endpointUrl?: string;
      model?: string;
      apiKey?: string;
      encryptedApiKey?: unknown;
      apiKeyMasked?: unknown;
      updatedAt?: unknown;
    };

    const action = body.action || 'save';

    if (action === 'clear') {
      const status = await clearRouterMeshConfig();
      return NextResponse.json({ status });
    }

    if (action === 'sync') {
      const status = await syncEncryptedRouterMeshConfig({
        enabled: body.enabled,
        endpointUrl: body.endpointUrl,
        model: body.model,
        encryptedApiKey: body.encryptedApiKey,
        apiKeyMasked: body.apiKeyMasked,
        updatedAt: body.updatedAt,
      });
      return NextResponse.json({ status });
    }

    // action === 'save'
    const endpointUrl =
      typeof body.endpointUrl === 'string' && body.endpointUrl.trim()
        ? body.endpointUrl.trim()
        : DEFAULT_ROUTER_MESH_ENDPOINT;
    const model =
      typeof body.model === 'string' && body.model.trim()
        ? body.model.trim()
        : DEFAULT_ROUTER_MESH_MODEL;

    const saved = await saveRouterMeshConfig({
      enabled: Boolean(body.enabled),
      endpointUrl,
      model,
      apiKey: body.apiKey,
    });

    return NextResponse.json(saved);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Router Mesh request failed.';
    const lower = message.toLowerCase();
    const status =
      lower.includes('401') || lower.includes('403')
        ? 403
        : lower.includes('429')
        ? 429
        : lower.includes('must') ||
          lower.includes('invalid') ||
          lower.includes('please')
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
