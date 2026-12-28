import { initializeApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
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
void setPersistence(auth, browserLocalPersistence).catch(() => {});

export const GMAIL_SEND_SCOPE = 'https://www.googleapis.com/auth/gmail.send';
export const FORMS_BODY_READONLY_SCOPE = 'https://www.googleapis.com/auth/forms.body.readonly';
export const FORMS_RESPONSES_READONLY_SCOPE = 'https://www.googleapis.com/auth/forms.responses.readonly';
export const GMAIL_TOKEN_CHANGED_EVENT = 'ahu:gmail-token-changed';

export const memberGoogleProvider = new GoogleAuthProvider();
memberGoogleProvider.setCustomParameters({ prompt: 'select_account' });

// Least-privilege provider for Gmail sending (avoids triggering extra Forms consent screens)
export const gmailProvider = new GoogleAuthProvider();
gmailProvider.addScope(GMAIL_SEND_SCOPE);
gmailProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

// Full Workspace provider for Google Forms sync + Gmail sending
export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(GMAIL_SEND_SCOPE);
googleProvider.addScope(FORMS_BODY_READONLY_SCOPE);
googleProvider.addScope(FORMS_RESPONSES_READONLY_SCOPE);
googleProvider.setCustomParameters({
  prompt: 'select_account',
  include_granted_scopes: 'true',
});

// Security requirement: store Google OAuth access token strictly in memory only.
let cachedGmailAccessToken: string | null = null;
let cachedGmailConnectedEmail: string | null = null;
let isConnectingGoogle = false;

function emitGmailTokenChanged(): void {
  if (typeof window === 'undefined') return;
  try {
    window.dispatchEvent(
      new CustomEvent(GMAIL_TOKEN_CHANGED_EVENT, {
        detail: {
          hasToken: Boolean(cachedGmailAccessToken),
          email: cachedGmailConnectedEmail,
        },
      })
    );
  } catch {
    // ignore event dispatch errors in restricted environments
  }
}

function setCachedGmailSession(token: string | null, email?: string | null): void {
  cachedGmailAccessToken = token || null;
  cachedGmailConnectedEmail = token ? email || cachedGmailConnectedEmail : null;
  emitGmailTokenChanged();
}

function buildProviderWithHint(
  scopes: readonly string[],
  loginHint?: string | null,
  includeGrantedScopes = false
): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of scopes) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = { prompt: 'select_account' };
  if (includeGrantedScopes) {
    params.include_granted_scopes = 'true';
  }
  const cleanHint = String(loginHint || '').trim();
  if (cleanHint && cleanHint.includes('@')) {
    params.login_hint = cleanHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

onAuthStateChanged(auth, (user) => {
  if (!user && !isConnectingGoogle) {
    if (cachedGmailAccessToken || cachedGmailConnectedEmail) {
      setCachedGmailSession(null, null);
    }
  }
});

export function getCachedGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getCachedGmailConnectedEmail(): string | null {
  return cachedGmailConnectedEmail;
}

export function clearCachedGmailAccessToken(): void {
  setCachedGmailSession(null, null);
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

export type GoogleWorkspaceConnectOutcome =
  | { status: 'connected'; user: User; accessToken: string }
  | { status: 'redirecting' };

export async function consumeGoogleRedirectSignIn(): Promise<User | null> {
  const result = await getRedirectResult(auth);
  if (result) {
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setCachedGmailSession(credential.accessToken, result.user.email || null);
    }
  }
  return result?.user ?? null;
}

export async function signInWithGoogleRedirect(): Promise<void> {
  await signInWithRedirect(auth, memberGoogleProvider);
}

export async function signInWithGoogle(options?: {
  loginHint?: string;
}): Promise<GoogleSignInOutcome> {
  const inIframe = isEmbeddedIframe();
  const hostname =
    typeof window !== 'undefined' ? window.location?.hostname || '' : '';
  const provider = options?.loginHint
    ? buildProviderWithHint([], options.loginHint, false)
    : memberGoogleProvider;

  isConnectingGoogle = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      setCachedGmailSession(credential.accessToken, result.user.email || null);
    }
    return { status: 'signed_in', user: result.user };
  } catch (error) {
    if (shouldFallbackToRedirect(error, inIframe)) {
      await signInWithRedirect(auth, provider);
      return { status: 'redirecting' };
    }
    throw new Error(
      formatGoogleAuthError(error, {
        inIframe,
        hostname,
        projectId: firebaseConfig.projectId,
      })
    );
  } finally {
    isConnectingGoogle = false;
  }
}

async function connectGoogleWithScopes(
  scopes: readonly string[],
  defaultProvider: GoogleAuthProvider,
  options?: { loginHint?: string; permissionLabel?: string }
): Promise<GoogleWorkspaceConnectOutcome> {
  const inIframe = isEmbeddedIframe();
  const hostname =
    typeof window !== 'undefined' ? window.location?.hostname || '' : '';
  const provider = options?.loginHint
    ? buildProviderWithHint(scopes, options.loginHint, true)
    : defaultProvider;

  isConnectingGoogle = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        `Google connected, but the ${options?.permissionLabel || 'Workspace'} permission token was not granted. Please allow access when prompted.`
      );
    }
    setCachedGmailSession(credential.accessToken, result.user.email || null);
    return {
      status: 'connected',
      user: result.user,
      accessToken: credential.accessToken,
    };
  } catch (error) {
    if (shouldFallbackToRedirect(error, inIframe)) {
      await signInWithRedirect(auth, provider);
      return { status: 'redirecting' };
    }
    throw new Error(
      formatGoogleAuthError(error, {
        inIframe,
        hostname,
        projectId: firebaseConfig.projectId,
      })
    );
  } finally {
    isConnectingGoogle = false;
  }
}

export async function connectGoogleWithGmail(options?: {
  loginHint?: string;
}): Promise<GoogleWorkspaceConnectOutcome> {
  return connectGoogleWithScopes([GMAIL_SEND_SCOPE], gmailProvider, {
    loginHint: options?.loginHint,
    permissionLabel: 'Gmail Send',
  });
}

export async function connectGoogleWithWorkspace(options?: {
  loginHint?: string;
}): Promise<GoogleWorkspaceConnectOutcome> {
  return connectGoogleWithScopes(
    [GMAIL_SEND_SCOPE, FORMS_BODY_READONLY_SCOPE, FORMS_RESPONSES_READONLY_SCOPE],
    googleProvider,
    {
      loginHint: options?.loginHint,
      permissionLabel: 'Google Workspace (Gmail & Forms)',
    }
  );
}

export async function signOutMember(): Promise<void> {
  setCachedGmailSession(null, null);
  await signOut(auth);
}
