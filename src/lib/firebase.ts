import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });

export const signInWithGoogle = async () => {
  try {
    return await signInWithPopup(auth, googleAuthProvider);
  } catch (err: unknown) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? (err as { code?: string }).code : '';
    if (code === 'auth/cancelled-popup-request' || code === 'auth/popup-closed-by-user' || code === 'auth/popup-blocked') {
      return await signInWithRedirect(auth, googleAuthProvider);
    }
    throw err;
  }
};
export const signInWithGoogleRedirect = () => signInWithRedirect(auth, googleAuthProvider);
export const logOut = () => signOut(auth);

export async function consumeRedirectSignInResult() {
  return getRedirectResult(auth);
}

export interface ParsedAuthError {
  code: string;
  message: string;
  needsAuthorizedDomain: boolean;
  needsRedirectFallback: boolean;
  hostname: string;
}

export function formatFirebaseAuthError(error: unknown): ParsedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error || 'Sign-in failed.');
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';

  if (code === 'auth/unauthorized-domain') {
    return {
      code,
      hostname,
      needsAuthorizedDomain: true,
      needsRedirectFallback: false,
      message: `This deployed domain (${hostname || 'current host'}) is not yet added to Firebase Authentication → Authorized domains.`,
    };
  }

  if (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  ) {
    return {
      code,
      hostname,
      needsAuthorizedDomain: false,
      needsRedirectFallback: true,
      message:
        'Your browser blocked the Google sign-in popup window. Click "Sign in via Redirect" below or allow popups for this site.',
    };
  }

  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return {
      code,
      hostname,
      needsAuthorizedDomain: false,
      needsRedirectFallback: true,
      message: 'Google sign-in popup was closed before finishing. Please try again or use Redirect Sign-In.',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      code,
      hostname,
      needsAuthorizedDomain: false,
      needsRedirectFallback: false,
      message: 'Network error while contacting Google Sign-In. Please check your connection and try again.',
    };
  }

  return {
    code,
    hostname,
    needsAuthorizedDomain: false,
    needsRedirectFallback: false,
    message: rawMessage,
  };
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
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
  path: string | null,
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
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}

export async function parseJsonResponse<T = Record<string, unknown>>(
  resp: Response,
  fallbackError = 'Service returned an unexpected response.',
): Promise<T | null> {
  const raw = await resp.text();
  if (!raw.trim()) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    if (!resp.ok) {
      throw new Error(`${fallbackError} (${resp.status})`);
    }
    throw new Error(fallbackError);
  }
}
