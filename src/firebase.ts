import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import {
  formatGoogleAuthError,
  isEmbeddedIframe,
  shouldFallbackToRedirect,
} from './utils/authHelpers';

const app = initializeApp(firebaseConfig);
const firestoreDatabaseId =
  (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId ||
  'ai-studio-3d8624e9-40c8-4b0b-9a1b-d4447fa48cb9';
export const db = getFirestore(app, firestoreDatabaseId);
export const auth = getAuth(app);

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const FORMS_BODY_READONLY_SCOPE = 'https://www.googleapis.com/auth/forms.body.readonly';
export const FORMS_RESPONSES_READONLY_SCOPE = 'https://www.googleapis.com/auth/forms.responses.readonly';

export const memberGoogleProvider = new GoogleAuthProvider();
memberGoogleProvider.setCustomParameters({ prompt: 'select_account' });

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(GMAIL_SEND_SCOPE);
googleProvider.addScope(FORMS_BODY_READONLY_SCOPE);
googleProvider.addScope(FORMS_RESPONSES_READONLY_SCOPE);
googleProvider.setCustomParameters({ prompt: 'select_account' });

// Security requirement: store Google OAuth access token strictly in memory only.
let cachedGmailAccessToken: string | null = null;
let isConnectingGoogle = false;

onAuthStateChanged(auth, (user) => {
  if (!user && !isConnectingGoogle) {
    cachedGmailAccessToken = null;
  }
});

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function clearCachedGmailAccessToken(): void {
  cachedGmailAccessToken = null;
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

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();

export type GoogleSignInOutcome =
  | { status: 'signed_in'; user: User }
  | { status: 'redirecting' };

export async function consumeGoogleRedirectSignIn(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  if (result) {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
    }
  }
  return result?.user ?? null;
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, memberGoogleProvider);
}

export async function signInWithGoogle(): Promise<GoogleSignInOutcome> {
  const inIframe = isEmbeddedIframe();
  const hostname =
    typeof window !== 'undefined' ? window.location?.hostname || '' : '';

  isConnectingGoogle = true;
  try {
    const result = await signInWithPopup(auth, memberGoogleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
    }
    return { status: 'signed_in', user: result.user };
  } catch (error) {
    if (shouldFallbackToRedirect(error, inIframe)) {
      await signInWithRedirect(auth, memberGoogleProvider);
      return { status: 'redirecting' };
    }
    throw new Error(formatGoogleAuthError(error, { inIframe, hostname }));
  } finally {
    isConnectingGoogle = false;
  }
}

export async function connectGoogleWithGmail(): Promise<{
  user: User;
  accessToken: string;
}> {
  const inIframe = isEmbeddedIframe();
  const hostname =
    typeof window !== 'undefined' ? window.location?.hostname || '' : '';

  isConnectingGoogle = true;
  try {
    const result = await signInWithPopup(auth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Google connected, but Workspace permission token was not granted. Please allow access when prompted.'
      );
    }
    cachedGmailAccessToken = credential.accessToken;
    return { user: result.user, accessToken: credential.accessToken };
  } catch (error) {
    throw new Error(formatGoogleAuthError(error, { inIframe, hostname }));
  } finally {
    isConnectingGoogle = false;
  }
}

export async function connectGoogleWithWorkspace(): Promise<{
  user: User;
  accessToken: string;
}> {
  return connectGoogleWithGmail();
}

export async function signOutMember(): Promise<void> {
  cachedGmailAccessToken = null;
  await signOut(auth);
}

