import { NextRequest } from 'next/server';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '@/firebase-applet-config.json';

function getFirebaseAdminApp() {
  return getApps().length > 0
    ? getApp()
    : initializeApp({ projectId: firebaseConfig.projectId });
}

export async function verifyWorkspaceRequest(
  req: NextRequest
): Promise<DecodedIdToken | null> {
  const authHeader = req.headers.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken) return null;

  try {
    const decoded = await getAuth(getFirebaseAdminApp()).verifyIdToken(idToken);
    if (decoded.email_verified === false) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
