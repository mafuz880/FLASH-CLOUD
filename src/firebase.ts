import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  reauthenticateWithPopup,
  signInWithPopup,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
const firestoreDbId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-2960e463-dcfd-4272-8e1b-a1b1094fb0a2';
export const db = getFirestore(app, firestoreDbId);
export const auth = getAuth(app);

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

export const googleProvider = new GoogleAuthProvider();
for (const scope of GMAIL_SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({ prompt: 'select_account' });

// In-memory only OAuth access token cache (never persisted to localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;

export function setCachedGmailAccessToken(token: string | null): void {
  cachedGmailAccessToken = token;
}

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export async function acquireGmailSendAccessToken(expectedEmail?: string): Promise<string> {
  if (cachedGmailAccessToken) {
    return cachedGmailAccessToken;
  }

  const gmailProvider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    gmailProvider.addScope(scope);
  }
  const targetEmail = (expectedEmail || auth.currentUser?.email || '').trim();
  if (targetEmail) {
    gmailProvider.setCustomParameters({
      login_hint: targetEmail,
      prompt: 'consent',
    });
  } else {
    gmailProvider.setCustomParameters({ prompt: 'select_account consent' });
  }

  const currentUser = auth.currentUser;
  const result = currentUser
    ? await reauthenticateWithPopup(currentUser, gmailProvider)
    : await signInWithPopup(auth, gmailProvider);

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Could not obtain Gmail send permission. Please approve Gmail access and try again.');
  }

  if (
    targetEmail &&
    result.user.email &&
    result.user.email.toLowerCase() !== targetEmail.toLowerCase()
  ) {
    throw new Error(`Please authorize using your account Gmail (${targetEmail}).`);
  }

  cachedGmailAccessToken = credential.accessToken;
  return credential.accessToken;
}


export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
