import type { AppSessionUser } from '../types';

let inMemoryServerSessionToken: string | null = null;
const VISITOR_ID_STORAGE_KEY = 'ahu_visitor_id_v1';

export function setServerSessionToken(token: string | null): void {
  inMemoryServerSessionToken = token && token.trim() ? token.trim() : null;
}

export function getServerSessionToken(): string | null {
  return inMemoryServerSessionToken;
}

export function getOrCreateVisitorId(): string {
  if (typeof window === 'undefined') return 'ssr_visitor';
  try {
    const existing = window.localStorage?.getItem(VISITOR_ID_STORAGE_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
      return existing;
    }
    const created = `vis_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage?.setItem(VISITOR_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return `vis_${Math.random().toString(36).slice(2, 12)}`;
  }
}

export function isEmbeddedIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function extractFirebaseAuthCode(error: unknown): string {
  if (!error || typeof error !== 'object') return '';
  const maybeCode = (error as { code?: unknown }).code;
  if (typeof maybeCode === 'string' && maybeCode.trim()) {
    return maybeCode.trim();
  }
  const msg = error instanceof Error ? error.message : String(error);
  const match = /\((auth\/[a-z0-9-]+)\)/i.exec(msg);
  return match ? match[1].toLowerCase() : '';
}

export function shouldFallbackToRedirect(
  error: unknown,
  inIframe: boolean
): boolean {
  if (inIframe) return false;
  const code = extractFirebaseAuthCode(error);
  return (
    code === 'auth/popup-blocked' ||
    code === 'auth/operation-not-supported-in-this-environment'
  );
}

export function formatGoogleAuthError(
  error: unknown,
  options?: { inIframe?: boolean; hostname?: string }
): string {
  const code = extractFirebaseAuthCode(error);
  const inIframe = Boolean(options?.inIframe);
  const hostname = options?.hostname || '';

  switch (code) {
    case 'auth/popup-blocked':
      return inIframe
        ? 'Your browser blocked the Google sign-in popup inside this preview. Use Email + Password sign-in above (no domain setup needed), or allow popups.'
        : 'Your browser blocked the Google sign-in popup. Use Email + Password sign-in above, or click "Try Redirect Sign-In".';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before finishing. Try again, or sign in instantly with Email + Password above.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in popup was already open. Please wait a moment or sign in with Email + Password above.';
    case 'auth/unauthorized-domain':
      return `Google Sign-In is waiting on Firebase domain allowlisting for "${hostname || 'this domain'}". Use Email + Password or 6-Digit Email Code right above to sign in or activate your account immediately.`;
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in Firebase Console. Sign in immediately using Email + Password above.';
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google popups are restricted in this embedded browser view. Use Email + Password sign-in right above.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Google Sign-In. You can use Email + Password sign-in above instead.';
    case 'auth/user-disabled':
      return 'This Google account has been disabled in Firebase Authentication.';
    default: {
      if (error instanceof Error && error.message.trim()) {
        return error.message;
      }
      return 'Google sign-in could not be completed. Use Email + Password sign-in above for instant access.';
    }
  }
}

export async function fetchCurrentServerSession(): Promise<AppSessionUser | null> {
  try {
    const headers: Record<string, string> = {};
    if (inMemoryServerSessionToken) {
      headers.Authorization = `Bearer ${inMemoryServerSessionToken}`;
    }
    const res = await fetch('/api/auth/me', { headers, credentials: 'same-origin' });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ok?: boolean;
      user?: AppSessionUser | null;
      sessionToken?: string;
    };
    if (json.sessionToken) {
      setServerSessionToken(json.sessionToken);
    }
    return json.user || null;
  } catch {
    return null;
  }
}

export async function checkEmailRosterStatus(email: string): Promise<{
  hasPasswordAccount: boolean;
  isPreRegisteredMember: boolean;
  preRegisteredName: string | null;
  isOfficerEmail: boolean;
  firstRunAdminClaimOpen: boolean;
} | null> {
  try {
    const res = await fetch(`/api/auth/check-roster?email=${encodeURIComponent(email.trim())}`);
    if (!res.ok) return null;
    const json = (await res.json()) as {
      ok?: boolean;
      hasPasswordAccount?: boolean;
      isPreRegisteredMember?: boolean;
      preRegisteredName?: string | null;
      isOfficerEmail?: boolean;
      firstRunAdminClaimOpen?: boolean;
    };
    if (!json.ok) return null;
    return {
      hasPasswordAccount: Boolean(json.hasPasswordAccount),
      isPreRegisteredMember: Boolean(json.isPreRegisteredMember),
      preRegisteredName: json.preRegisteredName || null,
      isOfficerEmail: Boolean(json.isOfficerEmail),
      firstRunAdminClaimOpen: Boolean(json.firstRunAdminClaimOpen),
    };
  } catch {
    return null;
  }
}

export async function registerServerEmailUser(params: {
  email: string;
  password: string;
  displayName?: string;
  verificationCode?: string;
  officerInviteCode?: string;
}): Promise<AppSessionUser> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    user?: AppSessionUser;
    sessionToken?: string;
    error?: string;
  };
  if (!res.ok || !json.user || !json.sessionToken) {
    throw new Error(json.error || 'Could not register account.');
  }
  setServerSessionToken(json.sessionToken);
  return json.user;
}

export async function loginServerEmailUser(params: {
  email: string;
  password: string;
}): Promise<AppSessionUser> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    user?: AppSessionUser;
    sessionToken?: string;
    error?: string;
    needsActivation?: boolean;
  };
  if (!res.ok || !json.user || !json.sessionToken) {
    const err = new Error(json.error || 'Unable to sign in.') as Error & { needsActivation?: boolean };
    err.needsActivation = Boolean(json.needsActivation);
    throw err;
  }
  setServerSessionToken(json.sessionToken);
  return json.user;
}

export async function requestEmailCodeLogin(email: string): Promise<string> {
  const res = await fetch('/api/auth/request-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
    body: JSON.stringify({ email }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    message?: string;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not send verification code email.');
  }
  return json.message || 'Verification code sent.';
}

export async function verifyEmailCodeLogin(params: {
  email: string;
  code: string;
  displayName?: string;
}): Promise<AppSessionUser> {
  const res = await fetch('/api/auth/verify-code', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    user?: AppSessionUser;
    sessionToken?: string;
    error?: string;
  };
  if (!res.ok || !json.user || !json.sessionToken) {
    throw new Error(json.error || 'Invalid verification code.');
  }
  setServerSessionToken(json.sessionToken);
  return json.user;
}

export async function logoutServerSession(): Promise<void> {
  setServerSessionToken(null);
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { 'X-Requested-With': 'AHU-Client' },
      credentials: 'same-origin',
    });
  } catch {
    // Ignore network failures on signout
  }
}
