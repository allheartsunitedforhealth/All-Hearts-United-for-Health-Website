import type {
  AdminJoinOverride,
  AdminMemberAccountEntry,
  AdminMemberAccountsSummary,
  AdminUpdateUserInput,
  AppSessionUser,
  MemberTrack,
} from '../types';
import {
  findPreRegisteredMember,
  normalizeMemberEmail,
  PRE_REGISTERED_MEMBERS,
} from '../data/preRegisteredMembers';
import {
  DEFAULT_OFFICER_ROSTER,
  normalizeOfficerEmail,
  resolveOfficerAccount,
  resolveOfficerRole,
} from './rbac';
import { parseLocationString } from './cardioDomain';
import {
  isSyntheticTestEmail,
  isSyntheticTestName,
  isSyntheticTestVolunteerRecord,
  TEST_VOLUNTEER_REJECT_MESSAGE,
} from './testVolunteerFilter';

let inMemoryServerSessionToken: string | null = null;
const SERVER_SESSION_TOKEN_KEY = 'ahu_server_session_token_v1';
const VISITOR_ID_STORAGE_KEY = 'ahu_visitor_id_v1';
const LOCAL_ACCOUNTS_STORAGE_KEY = 'ahu_static_accounts_v1';
const LOCAL_SESSION_STORAGE_KEY = 'ahu_static_session_v1';
const LOCAL_JOIN_OVERRIDES_KEY = 'ahu_static_join_overrides_v1';

interface LocalStaticAccount {
  id: string;
  email: string;
  altEmails?: string[];
  displayName: string;
  passwordDigest?: string;
  preRegistered: boolean;
  memberNumber?: number;
  track?: MemberTrack;
  goalHours?: number;
  location?: string;
  createdAtIso?: string;
  lastLoginAtIso?: string;
  adminEditedAtIso?: string;
}

export function setServerSessionToken(token: string | null): void {
  const clean = token && token.trim() ? token.trim() : null;
  inMemoryServerSessionToken = clean;
  if (typeof window !== 'undefined') {
    try {
      if (clean && !clean.startsWith('local_')) {
        window.localStorage?.setItem(SERVER_SESSION_TOKEN_KEY, clean);
      } else if (!clean) {
        window.localStorage?.removeItem(SERVER_SESSION_TOKEN_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }
}

export function getServerSessionToken(): string | null {
  if (inMemoryServerSessionToken && !inMemoryServerSessionToken.startsWith('local_')) {
    return inMemoryServerSessionToken;
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage?.getItem(SERVER_SESSION_TOKEN_KEY);
      if (saved && saved.trim() && !saved.startsWith('local_')) {
        inMemoryServerSessionToken = saved.trim();
        return inMemoryServerSessionToken;
      }
    } catch {
      // ignore storage errors
    }
  }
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
  options?: { inIframe?: boolean; hostname?: string; projectId?: string }
): string {
  const code = extractFirebaseAuthCode(error);
  const inIframe = Boolean(options?.inIframe);
  const hostname = options?.hostname || '';
  const projectId = options?.projectId || 'heroic-visitor-cpd8p';

  switch (code) {
    case 'auth/popup-blocked':
      return inIframe
        ? 'Your browser blocked the Google sign-in popup inside this preview. Open the site in a new tab or use Email + Password sign-in right below.'
        : 'Your browser blocked the Google sign-in popup. Use Email + Password sign-in below, or click "Try Google Redirect Sign-In Instead".';
    case 'auth/popup-closed-by-user':
      return 'The Google sign-in window was closed before finishing. Try again, or sign in instantly with Email + Password below.';
    case 'auth/cancelled-popup-request':
      return 'Another sign-in popup was already open. Please wait a moment or sign in with Email + Password below.';
    case 'auth/unauthorized-domain':
      return `Google Sign-In is blocked on "${hostname || 'this domain'}" until it is added under Firebase Console → Authentication → Settings → Authorized domains (project: ${projectId}). Sign in immediately using Email + Password below in the meantime.`;
    case 'auth/operation-not-allowed':
      return `Google Sign-In is disabled in Firebase Console (project: ${projectId}). Sign in immediately using Email + Password below.`;
    case 'auth/operation-not-supported-in-this-environment':
      return 'Google popups are restricted in this embedded browser view. Open the site in a new tab or use Email + Password sign-in below.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Google Sign-In. Check your connection or use Email + Password sign-in below.';
    case 'auth/user-disabled':
      return 'This Google account has been disabled in Firebase Authentication.';
    case 'auth/access-denied':
      return `Google OAuth denied access. Make sure your Gmail address is added as a Test User on the Google Cloud OAuth consent screen (project: ${projectId}), or sign in immediately with Email + Password below.`;
    default: {
      if (error instanceof Error && error.message.trim()) {
        if (/verification process|access blocked|access_denied/i.test(error.message)) {
          return `Google OAuth is restricted to approved Test Users on the Google Cloud OAuth consent screen (project: ${projectId}). Add your Gmail address as a Test User or use Email + Password below.`;
        }
        return error.message;
      }
      return 'Google sign-in could not be completed. Use Email + Password sign-in below for instant access.';
    }
  }
}

export function isNonJsonBackendFallback(res: Response | null): boolean {
  if (!res) return true;
  if (res.status === 404 || res.status === 405) return true;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (contentType && !contentType.includes('application/json')) return true;
  return false;
}

async function hashLocalPassword(password: string, salt?: string): Promise<string> {
  const useSalt =
    salt ||
    (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).slice(2, 18));
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(`${useSalt}:${password}`);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return `${useSalt}:${hex}`;
  }
  // Minimal deterministic fallback if crypto.subtle unavailable in non-HTTPS contexts
  let hash = 0;
  const input = `${useSalt}:${password}`;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return `${useSalt}:${hash.toString(16)}`;
}

async function verifyLocalPassword(password: string, storedDigest: string): Promise<boolean> {
  const [salt] = storedDigest.split(':');
  if (!salt) return false;
  const computed = await hashLocalPassword(password, salt);
  return computed === storedDigest;
}

function loadSeededLocalAccounts(): Record<string, LocalStaticAccount> {
  let map: Record<string, LocalStaticAccount> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage?.getItem(LOCAL_ACCOUNTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, LocalStaticAccount>;
        if (parsed && typeof parsed === 'object') map = parsed;
      }
    } catch {
      map = {};
    }
  }

  let changed = false;
  for (const [key, acc] of Object.entries(map)) {
    if (!acc.preRegistered && isSyntheticTestVolunteerRecord(acc)) {
      delete map[key];
      changed = true;
    }
  }
  PRE_REGISTERED_MEMBERS.forEach((entry, idx) => {
    const email = normalizeMemberEmail(entry.email);
    if (!email || !email.includes('@')) return;
    const alts = entry.altEmails?.map(normalizeMemberEmail).filter(Boolean) || [];
    const cleanLocation = entry.location && entry.location !== 'Not listed' ? entry.location : '';
    const existing = map[email];
    if (!existing) {
      map[email] = {
        id: `pre_${entry.id}`,
        email,
        altEmails: alts,
        displayName: entry.fullName,
        preRegistered: true,
        memberNumber: entry.memberNumber ?? idx + 1,
        location: cleanLocation,
      };
      changed = true;
    } else {
      if (!existing.location && cleanLocation) {
        existing.location = cleanLocation;
        changed = true;
      }
      if (
        entry.fullName &&
        (!existing.displayName || existing.displayName.startsWith('Member ('))
      ) {
        existing.displayName = entry.fullName;
        changed = true;
      }
      if (alts.length > 0) {
        const mergedAlts = Array.from(new Set([...(existing.altEmails || []), ...alts]));
        if (mergedAlts.length !== (existing.altEmails || []).length) {
          existing.altEmails = mergedAlts;
          changed = true;
        }
      }
    }
  });

  DEFAULT_OFFICER_ROSTER.forEach((off) => {
    const primary = normalizeOfficerEmail(off.emails[0]);
    if (!primary) return;
    const alts = Array.from(new Set(off.emails.slice(1).map(normalizeOfficerEmail))).filter(
      (e) => e && e !== primary
    );
    if (!map[primary]) {
      map[primary] = {
        id: `off_${off.id}`,
        email: primary,
        altEmails: alts,
        displayName: off.name,
        preRegistered: true,
      };
      changed = true;
    } else {
      const existingAlts = map[primary].altEmails || [];
      const sameLength = existingAlts.length === alts.length;
      const sameOrder = sameLength && existingAlts.every((e, i) => e === alts[i]);
      if (!sameOrder) {
        map[primary].altEmails = alts;
        changed = true;
      }
    }
  });

  if (changed && typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(LOCAL_ACCOUNTS_STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage quota errors
    }
  }
  return map;
}

function saveLocalAccounts(map: Record<string, LocalStaticAccount>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage?.setItem(LOCAL_ACCOUNTS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function findLocalAccountByEmail(
  map: Record<string, LocalStaticAccount>,
  rawEmail: string
): LocalStaticAccount | null {
  const normMember = normalizeMemberEmail(rawEmail);
  const normOfficer = normalizeOfficerEmail(rawEmail);
  if (!normMember && !normOfficer) return null;
  if (normMember && map[normMember]) return map[normMember];
  if (normOfficer && map[normOfficer]) return map[normOfficer];
  for (const acc of Object.values(map)) {
    const alts = acc.altEmails || [];
    if (
      alts.some(
        (alt) =>
          normalizeMemberEmail(alt) === normMember ||
          normalizeOfficerEmail(alt) === normOfficer
      )
    ) {
      return acc;
    }
  }
  return null;
}

function toLocalSessionUser(acc: LocalStaticAccount): AppSessionUser {
  return {
    uid: acc.id,
    email: acc.email,
    displayName: acc.displayName,
    emailVerified: true,
    authProvider: 'email_password',
    role: resolveOfficerRole(acc.email, DEFAULT_OFFICER_ROSTER),
    preRegistered: acc.preRegistered,
    memberNumber: acc.memberNumber,
    sessionToken: `local_${acc.id}`,
  };
}

function saveLocalSession(user: AppSessionUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.localStorage?.setItem(LOCAL_SESSION_STORAGE_KEY, JSON.stringify(user));
      setServerSessionToken(user.sessionToken || `local_${user.uid}`);
    } else {
      window.localStorage?.removeItem(LOCAL_SESSION_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadLocalSession(): AppSessionUser | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(LOCAL_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AppSessionUser;
    if (parsed && parsed.email) return parsed;
  } catch {
    return null;
  }
  return null;
}

export async function fetchCurrentServerSession(): Promise<AppSessionUser | null> {
  try {
    const headers: Record<string, string> = {};
    const token = getServerSessionToken();
    if (token && !token.startsWith('local_')) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch('/api/auth/me', { headers, credentials: 'same-origin' });
    if (isNonJsonBackendFallback(res)) {
      return loadLocalSession();
    }
    if (!res.ok) return loadLocalSession();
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
    return loadLocalSession();
  }
}

export async function checkEmailRosterStatus(email: string): Promise<{
  hasPasswordAccount: boolean;
  accountExists?: boolean;
  isPreRegisteredMember: boolean;
  preRegisteredName: string | null;
  isOfficerEmail: boolean;
  firstRunAdminClaimOpen: boolean;
} | null> {
  const trimmed = email.trim();
  if (!trimmed.includes('@') && normalizeMemberEmail(trimmed) !== 'arjunallu0605@gmail.com') {
    return null;
  }
  try {
    const res = await fetch(`/api/auth/check-roster?email=${encodeURIComponent(trimmed)}`);
    if (!isNonJsonBackendFallback(res)) {
      if (!res.ok) return null;
      const json = (await res.json()) as {
        ok?: boolean;
        hasPasswordAccount?: boolean;
        accountExists?: boolean;
        isPreRegisteredMember?: boolean;
        preRegisteredName?: string | null;
        isOfficerEmail?: boolean;
        firstRunAdminClaimOpen?: boolean;
      };
      if (!json.ok) return null;
      return {
        hasPasswordAccount: Boolean(json.hasPasswordAccount),
        accountExists: Boolean(json.accountExists ?? json.isPreRegisteredMember),
        isPreRegisteredMember: Boolean(json.isPreRegisteredMember),
        preRegisteredName: json.preRegisteredName || null,
        isOfficerEmail: Boolean(json.isOfficerEmail),
        firstRunAdminClaimOpen: Boolean(json.firstRunAdminClaimOpen),
      };
    }
  } catch {
    // Fall through to local static roster lookup
  }

  const localMap = loadSeededLocalAccounts();
  const localAcc = findLocalAccountByEmail(localMap, trimmed);
  const preMatch = findPreRegisteredMember(trimmed);
  const officerMatch = resolveOfficerAccount(trimmed, DEFAULT_OFFICER_ROSTER);
  const role = resolveOfficerRole(trimmed, DEFAULT_OFFICER_ROSTER);
  return {
    hasPasswordAccount: Boolean(localAcc?.passwordDigest),
    accountExists: Boolean(localAcc || preMatch || officerMatch),
    isPreRegisteredMember: Boolean(preMatch || localAcc?.preRegistered),
    preRegisteredName:
      localAcc?.displayName || preMatch?.fullName || officerMatch?.name || null,
    isOfficerEmail: role !== 'member',
    firstRunAdminClaimOpen: false,
  };
}

export async function registerServerEmailUser(params: {
  email: string;
  password: string;
  displayName?: string;
  verificationCode?: string;
  officerInviteCode?: string;
  track?: MemberTrack;
  location?: string;
}): Promise<AppSessionUser> {
  if (isSyntheticTestEmail(params.email)) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  let res: Response | null = null;
  try {
    res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  } catch {
    res = null;
  }

  if (!isNonJsonBackendFallback(res) && res) {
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

  // Static hosting / offline fallback
  const norm = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!norm.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('Password must be at least 6 characters long.');
  }
  const map = loadSeededLocalAccounts();
  const existing = findLocalAccountByEmail(map, norm);
  if (existing && existing.passwordDigest) {
    const matched = await verifyLocalPassword(params.password, existing.passwordDigest);
    if (!matched) {
      throw new Error(
        'An account with this email already has a password and it did not match. Enter your saved password or use "Returning Member? Set / Reset Password".'
      );
    }
    existing.lastLoginAtIso = new Date().toISOString();
    map[existing.email] = existing;
    saveLocalAccounts(map);
    const sessionUser = toLocalSessionUser(existing);
    saveLocalSession(sessionUser);
    return sessionUser;
  }

  const preMatch = findPreRegisteredMember(norm);
  const officerMatch = resolveOfficerAccount(norm, DEFAULT_OFFICER_ROSTER);
  const parsedLoc = parseLocationString(params.location || '');
  if (!existing && !preMatch && !officerMatch && !parsedLoc.valid) {
    throw new Error(
      'Please enter your City, State, and Country (e.g. Dallas, TX, United States) to create a new member account.'
    );
  }
  const passwordDigest = await hashLocalPassword(params.password);
  const acc: LocalStaticAccount = {
    id: existing?.id || `loc_${Date.now().toString(36)}`,
    email: preMatch ? normalizeOfficerEmail(preMatch.email) : existing?.email || norm,
    altEmails: preMatch?.altEmails?.map(normalizeMemberEmail) || existing?.altEmails,
    displayName:
      params.displayName?.trim() ||
      existing?.displayName ||
      preMatch?.fullName ||
      officerMatch?.name ||
      norm.split('@')[0] ||
      'Heart Member',
    passwordDigest,
    preRegistered: Boolean(preMatch || existing?.preRegistered),
    memberNumber: preMatch?.memberNumber || existing?.memberNumber,
    track: params.track || existing?.track || 'Community Outreach',
    location:
      (parsedLoc.valid ? parsedLoc.formatted : '') ||
      existing?.location ||
      preMatch?.location ||
      '',
    createdAtIso: existing?.createdAtIso || new Date().toISOString(),
    lastLoginAtIso: new Date().toISOString(),
  };
  map[acc.email] = acc;
  saveLocalAccounts(map);
  const sessionUser = toLocalSessionUser(acc);
  saveLocalSession(sessionUser);
  return sessionUser;
}

export async function setServerMemberPassword(params: {
  email: string;
  password: string;
  displayName?: string;
  verificationCode?: string;
  location?: string;
}): Promise<AppSessionUser> {
  if (isSyntheticTestEmail(params.email)) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  let res: Response | null = null;
  try {
    res = await fetch('/api/auth/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  } catch {
    res = null;
  }

  if (!isNonJsonBackendFallback(res) && res) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: AppSessionUser;
      sessionToken?: string;
      error?: string;
    };
    if (!res.ok || !json.user || !json.sessionToken) {
      throw new Error(json.error || 'Could not update password.');
    }
    setServerSessionToken(json.sessionToken);
    return json.user;
  }

  // Static hosting / offline fallback
  const norm = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!norm.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!params.password || params.password.length < 6) {
    throw new Error('New password must be at least 6 characters long.');
  }
  const map = loadSeededLocalAccounts();
  const existing = findLocalAccountByEmail(map, norm);
  const preMatch = findPreRegisteredMember(norm);
  const officerMatch = resolveOfficerAccount(norm, DEFAULT_OFFICER_ROSTER);
  const role = resolveOfficerRole(existing?.email || norm, DEFAULT_OFFICER_ROSTER);
  const parsedLoc = parseLocationString(params.location || '');
  if (!existing && !preMatch && !officerMatch && !parsedLoc.valid) {
    throw new Error(
      'Please enter your City, State, and Country (e.g. Dallas, TX, United States) to create a new member account.'
    );
  }
  if (existing?.passwordDigest && role !== 'member') {
    const matched = await verifyLocalPassword(params.password, existing.passwordDigest);
    if (!matched) {
      throw new Error(
        'This officer account already has a saved password. Sign in with that password on the Sign In tab.'
      );
    }
  }
  const passwordDigest = await hashLocalPassword(params.password);
  const acc: LocalStaticAccount = {
    id: existing?.id || `loc_${Date.now().toString(36)}`,
    email: preMatch ? normalizeOfficerEmail(preMatch.email) : existing?.email || norm,
    altEmails: preMatch?.altEmails?.map(normalizeMemberEmail) || existing?.altEmails,
    displayName:
      params.displayName?.trim() ||
      existing?.displayName ||
      preMatch?.fullName ||
      officerMatch?.name ||
      norm.split('@')[0] ||
      'Heart Member',
    passwordDigest,
    preRegistered: Boolean(preMatch || existing?.preRegistered),
    memberNumber: preMatch?.memberNumber || existing?.memberNumber,
    track: existing?.track || 'Community Outreach',
    location:
      (parsedLoc.valid ? parsedLoc.formatted : '') ||
      existing?.location ||
      preMatch?.location ||
      '',
    createdAtIso: existing?.createdAtIso || new Date().toISOString(),
    lastLoginAtIso: new Date().toISOString(),
  };
  map[acc.email] = acc;
  saveLocalAccounts(map);
  const sessionUser = toLocalSessionUser(acc);
  saveLocalSession(sessionUser);
  return sessionUser;
}

export async function loginServerEmailUser(params: {
  email: string;
  password: string;
}): Promise<AppSessionUser> {
  let res: Response | null = null;
  try {
    res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  } catch {
    res = null;
  }

  if (!isNonJsonBackendFallback(res) && res) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      user?: AppSessionUser;
      sessionToken?: string;
      error?: string;
      needsActivation?: boolean;
    };
    if (!res.ok || !json.user || !json.sessionToken) {
      const err = new Error(json.error || 'Unable to sign in.') as Error & {
        needsActivation?: boolean;
      };
      err.needsActivation = Boolean(json.needsActivation);
      throw err;
    }
    setServerSessionToken(json.sessionToken);
    return json.user;
  }

  // Static hosting fallback
  const norm = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  const map = loadSeededLocalAccounts();
  const existing = findLocalAccountByEmail(map, norm);
  if (!existing || !existing.passwordDigest) {
    const err = new Error(
      'No password has been set for this email yet—activating your login now.'
    ) as Error & { needsActivation?: boolean };
    err.needsActivation = true;
    throw err;
  }
  const ok = await verifyLocalPassword(params.password, existing.passwordDigest);
  if (!ok) {
    throw new Error(
      'Incorrect password. Double-check your password or use "Returning Member? Set / Reset Password" to set a new one.'
    );
  }
  existing.lastLoginAtIso = new Date().toISOString();
  map[existing.email] = existing;
  saveLocalAccounts(map);
  const sessionUser = toLocalSessionUser(existing);
  saveLocalSession(sessionUser);
  return sessionUser;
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
  location?: string;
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
  saveLocalSession(null);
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

export function getStaticAdminMemberAccounts(searchQuery?: string): {
  summary: AdminMemberAccountsSummary;
  accounts: AdminMemberAccountEntry[];
} {
  const map = loadSeededLocalAccounts();
  const q = (searchQuery || '').trim().toLowerCase();
  const entries: AdminMemberAccountEntry[] = Object.values(map).map((acc) => ({
    id: acc.id,
    email: acc.email,
    altEmails: acc.altEmails || [],
    displayName: acc.displayName,
    role: resolveOfficerRole(acc.email, DEFAULT_OFFICER_ROSTER),
    preRegistered: Boolean(acc.preRegistered),
    memberNumber: acc.memberNumber,
    hasPasswordSet: Boolean(acc.passwordDigest),
    signupSource: acc.preRegistered ? 'Spreadsheet Tab 3' : 'Direct Sign Up',
    location: acc.location || '',
    track: acc.track || 'Community Outreach',
    goalHours: acc.goalHours || 40,
    createdAtIso: acc.createdAtIso || '',
    lastLoginAtIso: acc.lastLoginAtIso || '',
    adminEditedAtIso: acc.adminEditedAtIso || '',
  }));

  const tab3Seeded = entries.filter((a) => a.preRegistered && typeof a.memberNumber === 'number');
  const expectedTab3Emails = new Set(
    PRE_REGISTERED_MEMBERS.map((m) => normalizeMemberEmail(m.email)).filter(Boolean)
  );
  const presentEmails = new Set<string>();
  for (const acc of entries) {
    presentEmails.add(normalizeMemberEmail(acc.email));
    for (const alt of acc.altEmails) {
      presentEmails.add(normalizeMemberEmail(alt));
    }
  }
  let missingTab3EmailsCount = 0;
  for (const em of expectedTab3Emails) {
    if (!presentEmails.has(em)) missingTab3EmailsCount += 1;
  }

  const summary: AdminMemberAccountsSummary = {
    totalAccounts: entries.length,
    tab3SeededCount: tab3Seeded.length,
    passwordActivatedCount: entries.filter((a) => a.hasPasswordSet).length,
    awaitingPasswordSetupCount: entries.filter((a) => !a.hasPasswordSet).length,
    officerAccountCount: entries.filter((a) => a.role !== 'member').length,
    volunteerSignupCount: entries.filter((a) => !a.preRegistered).length,
    missingTab3EmailsCount,
  };

  const filtered = q
    ? entries.filter(
        (a) =>
          a.email.toLowerCase().includes(q) ||
          a.displayName.toLowerCase().includes(q) ||
          a.altEmails.some((alt) => alt.toLowerCase().includes(q))
      )
    : entries;

  filtered.sort((a, b) => {
    const numA = a.memberNumber ?? 999999;
    const numB = b.memberNumber ?? 999999;
    if (numA !== numB) return numA - numB;
    return a.displayName.localeCompare(b.displayName);
  });

  return { summary, accounts: filtered.slice(0, 300) };
}

export function getStaticNewMembersJoined(): AdminMemberAccountEntry[] {
  const { accounts } = getStaticAdminMemberAccounts();
  return accounts
    .filter((a) => !a.preRegistered)
    .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
}

export function upsertStaticMemberAccountRecord(params: {
  email: string;
  displayName?: string;
  location?: string;
  joinedAtIso?: string;
  explicitOverride?: boolean;
}): void {
  if (typeof window === 'undefined') return;
  const norm = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!norm || !norm.includes('@')) return;
  if (isSyntheticTestEmail(norm)) return;
  if (findPreRegisteredMember(norm)) return;
  if (resolveOfficerRole(norm, DEFAULT_OFFICER_ROSTER) !== 'member') return;

  const map = loadSeededLocalAccounts();
  const existing = findLocalAccountByEmail(map, norm);
  const incomingIso =
    params.joinedAtIso && /^\d{4}-\d{2}-\d{2}/.test(params.joinedAtIso)
      ? params.joinedAtIso.slice(0, 40)
      : new Date().toISOString();
  const cleanName = String(params.displayName || '').trim().slice(0, 80);
  const cleanLoc = String(params.location || '').trim().slice(0, 140);

  if (existing) {
    let changed = false;
    if (
      cleanName &&
      cleanName !== 'Community Member' &&
      cleanName !== 'Heart Member' &&
      (params.explicitOverride ||
        !existing.displayName ||
        existing.displayName === existing.email.split('@')[0] ||
        existing.displayName === 'Community Member' ||
        existing.displayName === 'Heart Member')
    ) {
      existing.displayName = cleanName;
      changed = true;
    }
    if (cleanLoc && (params.explicitOverride || !existing.location)) {
      existing.location = cleanLoc;
      changed = true;
    }
    const existingMs = existing.createdAtIso ? Date.parse(existing.createdAtIso) : NaN;
    const incomingMs = Date.parse(incomingIso);
    if (
      params.explicitOverride ||
      !existing.createdAtIso ||
      (Number.isFinite(incomingMs) && (!Number.isFinite(existingMs) || incomingMs < existingMs))
    ) {
      existing.createdAtIso = incomingIso;
      changed = true;
    }
    if (changed) {
      map[existing.email] = existing;
      saveLocalAccounts(map);
    }
    return;
  }

  const acc: LocalStaticAccount = {
    id: `loc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    email: norm,
    displayName: cleanName || norm.split('@')[0] || 'Community Member',
    preRegistered: false,
    track: 'Community Outreach',
    location: cleanLoc,
    createdAtIso: incomingIso,
    lastLoginAtIso: '',
  };
  map[acc.email] = acc;
  saveLocalAccounts(map);
}

export function getStaticJoinOverrides(): Record<string, AdminJoinOverride> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage?.getItem(LOCAL_JOIN_OVERRIDES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, AdminJoinOverride>;
    if (!parsed || typeof parsed !== 'object') return {};
    const cleaned: Record<string, AdminJoinOverride> = {};
    let scrubbed = false;
    for (const [id, ov] of Object.entries(parsed)) {
      if (ov && isSyntheticTestName(ov.displayName)) {
        scrubbed = true;
        continue;
      }
      if (ov) {
        cleaned[id] = ov;
      }
    }
    if (scrubbed) {
      window.localStorage?.setItem(LOCAL_JOIN_OVERRIDES_KEY, JSON.stringify(cleaned));
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function updateStaticUserAccountRecord(
  params: AdminUpdateUserInput
): AdminMemberAccountEntry | null {
  if (typeof window === 'undefined') return null;
  const cleanName = String(params.displayName || '').trim().slice(0, 80);
  if (!cleanName) return null;

  const rawOrig = String(params.originalEmail || '').trim();
  const normOrig = normalizeMemberEmail(rawOrig) || normalizeOfficerEmail(rawOrig);
  const rawNew = String(params.email || '').trim();
  const normNew = normalizeMemberEmail(rawNew) || normalizeOfficerEmail(rawNew);

  const isPreReg = Boolean(
    (normOrig && findPreRegisteredMember(normOrig)) ||
      (normNew && findPreRegisteredMember(normNew))
  );
  if (!isPreReg && ((normNew && isSyntheticTestEmail(normNew)) || isSyntheticTestName(cleanName))) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }

  const trimmedDate = String(params.joinedDate || '').trim();
  const explicitDateIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)
    ? `${trimmedDate}T12:00:00.000Z`
    : '';
  const nowIso = new Date().toISOString();

  const map = loadSeededLocalAccounts();
  let existing: LocalStaticAccount | null = null;
  if (params.id) {
    existing = Object.values(map).find((a) => a.id === params.id) || null;
  }
  if (!existing && normOrig) {
    existing = findLocalAccountByEmail(map, normOrig);
  }
  if (!existing && normNew) {
    existing = findLocalAccountByEmail(map, normNew);
  }

  if (existing) {
    const prevKey = existing.email;
    if (normNew && normNew.includes('@') && normNew !== prevKey) {
      const nextAlts = Array.from(
        new Set([...(existing.altEmails || []), prevKey].filter((e) => e && e !== normNew))
      );
      existing.altEmails = nextAlts;
      existing.email = normNew;
      if (map[prevKey] && map[prevKey].id === existing.id) {
        delete map[prevKey];
      }
    }
    existing.displayName = cleanName;
    if (typeof params.location === 'string') {
      existing.location = params.location.trim().slice(0, 140);
    }
    if (params.track) {
      existing.track = params.track;
    }
    if (typeof params.goalHours === 'number' && Number.isFinite(params.goalHours) && params.goalHours > 0) {
      existing.goalHours = Math.max(1, Math.min(500, Math.round(params.goalHours)));
    }
    if (explicitDateIso) {
      existing.createdAtIso = explicitDateIso;
    }
    existing.adminEditedAtIso = nowIso;
    map[existing.email] = existing;
    saveLocalAccounts(map);
    return {
      id: existing.id,
      email: existing.email,
      altEmails: existing.altEmails || [],
      displayName: existing.displayName,
      role: resolveOfficerRole(existing.email, DEFAULT_OFFICER_ROSTER),
      preRegistered: existing.preRegistered,
      memberNumber: existing.memberNumber,
      hasPasswordSet: Boolean(existing.passwordDigest),
      signupSource: existing.preRegistered ? 'Spreadsheet Tab 3' : 'Direct Sign Up',
      location: existing.location || '',
      track: existing.track || 'Community Outreach',
      goalHours: existing.goalHours || 40,
      createdAtIso: existing.createdAtIso || '',
      lastLoginAtIso: existing.lastLoginAtIso || '',
      adminEditedAtIso: existing.adminEditedAtIso,
    };
  }

  if (normNew && normNew.includes('@')) {
    const preMatch = findPreRegisteredMember(normNew);
    const created: LocalStaticAccount = {
      id: params.id || `loc_${Date.now().toString(36)}`,
      email: normNew,
      displayName: cleanName,
      preRegistered: Boolean(preMatch),
      memberNumber: preMatch?.memberNumber,
      track: params.track || 'Community Outreach',
      goalHours: params.goalHours || 40,
      location: typeof params.location === 'string' ? params.location.trim().slice(0, 140) : '',
      createdAtIso: explicitDateIso || nowIso,
      lastLoginAtIso: '',
      adminEditedAtIso: nowIso,
    };
    map[created.email] = created;
    saveLocalAccounts(map);
    return {
      id: created.id,
      email: created.email,
      altEmails: [],
      displayName: created.displayName,
      role: resolveOfficerRole(created.email, DEFAULT_OFFICER_ROSTER),
      preRegistered: created.preRegistered,
      memberNumber: created.memberNumber,
      hasPasswordSet: false,
      signupSource: created.preRegistered ? 'Spreadsheet Tab 3' : 'Direct Sign Up',
      location: created.location || '',
      track: created.track,
      goalHours: created.goalHours,
      createdAtIso: created.createdAtIso,
      lastLoginAtIso: '',
      adminEditedAtIso: created.adminEditedAtIso,
    };
  }

  if (params.id && params.id.startsWith('join_')) {
    const overrides = getStaticJoinOverrides();
    const prevOv = overrides[params.id];
    overrides[params.id] = {
      id: params.id,
      displayName: cleanName,
      location:
        typeof params.location === 'string'
          ? params.location.trim().slice(0, 140)
          : prevOv?.location || '',
      createdAtIso: explicitDateIso || prevOv?.createdAtIso || '',
      adminEditedAtIso: nowIso,
    };
    try {
      window.localStorage?.setItem(LOCAL_JOIN_OVERRIDES_KEY, JSON.stringify(overrides));
    } catch {
      // ignore storage errors
    }
    return {
      id: params.id,
      email: '',
      altEmails: [],
      displayName: cleanName,
      role: 'member',
      preRegistered: false,
      hasPasswordSet: false,
      signupSource: 'self_registered',
      location: overrides[params.id].location || '',
      track: params.track || 'Community Outreach',
      goalHours: params.goalHours || 40,
      createdAtIso: overrides[params.id].createdAtIso || '',
      lastLoginAtIso: '',
      adminEditedAtIso: nowIso,
    };
  }

  return null;
}
