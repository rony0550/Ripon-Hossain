import { NextRequest, NextResponse } from 'next/server';
import { verifyWorkspaceRequest } from '@/lib/auth-server';
import {
  listServerInboxThreads,
  patchServerInboxThread,
  sortThreadsNewestFirst,
} from '@/lib/inbox-server';
import { getAdminFirestore } from '@/lib/whatsapp-credentials';
import type { ConversationThread } from '@/lib/types';

export async function GET(req: NextRequest) {
  const verified = await verifyWorkspaceRequest(req);
  if (!verified) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const byId = new Map<string, ConversationThread>();
  for (const thread of listServerInboxThreads()) {
    byId.set(thread.id, thread);
  }

  try {
    const adminDb = getAdminFirestore();
    const snap = await adminDb.collection('conversations').limit(100).get();
    for (const docSnap of snap.docs) {
      const raw = docSnap.data() as Partial<ConversationThread>;
      const fsThread: ConversationThread = {
        id: docSnap.id,
        customerName: raw.customerName || raw.phoneNumber || `+${docSnap.id}`,
        phoneNumber: raw.phoneNumber || `+${docSnap.id}`,
        waId: raw.waId || docSnap.id,
        source: raw.source || 'meta_whatsapp',
        businessPhoneDisplay: raw.businessPhoneDisplay,
        phoneNumberId: raw.phoneNumberId,
        aiEnabled: raw.aiEnabled !== false,
        unreadCount: typeof raw.unreadCount === 'number' ? raw.unreadCount : 0,
        status: raw.status === 'resolved' ? 'resolved' : 'open',
        lastMessageAt: raw.lastMessageAt || '',
        lastMessageIso: raw.lastMessageIso,
        lastCustomerMessageIso: raw.lastCustomerMessageIso,
        messages: Array.isArray(raw.messages) ? raw.messages : [],
      };
      const existing = byId.get(docSnap.id);
      if (!existing || fsThread.messages.length > existing.messages.length) {
        byId.set(docSnap.id, fsThread);
      }
    }
  } catch {
    // Starter Tier or missing IAM role: live server memory store still provides incoming Meta threads
  }

  return NextResponse.json({
    threads: sortThreadsNewestFirst(Array.from(byId.values())),
  });
}

export async function POST(req: NextRequest) {
  const verified = await verifyWorkspaceRequest(req);
  if (!verified) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      threadId?: string;
      aiEnabled?: boolean;
      unreadCount?: number;
      status?: 'open' | 'resolved';
    };

    const threadId =
      typeof body.threadId === 'string' ? body.threadId.trim() : '';
    if (!threadId) {
      return NextResponse.json(
        { error: 'Missing threadId.' },
        { status: 400 }
      );
    }

    const updated = patchServerInboxThread(threadId, {
      aiEnabled: body.aiEnabled,
      unreadCount: body.unreadCount,
      status: body.status,
    });

    try {
      const adminDb = getAdminFirestore();
      const updateFields: Record<string, unknown> = {};
      if (typeof body.aiEnabled === 'boolean') {
        updateFields.aiEnabled = body.aiEnabled;
      }
      if (typeof body.unreadCount === 'number') {
        updateFields.unreadCount = Math.max(0, body.unreadCount);
      }
      if (body.status === 'open' || body.status === 'resolved') {
        updateFields.status = body.status;
      }
      if (Object.keys(updateFields).length > 0) {
        await adminDb
          .collection('conversations')
          .doc(threadId)
          .update(updateFields);
      }
    } catch {
      // Client handles direct Firestore persistence
    }

    return NextResponse.json({ updated: Boolean(updated), thread: updated });
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : 'Failed to update inbox thread.',
      },
      { status: 500 }
    );
  }
}
