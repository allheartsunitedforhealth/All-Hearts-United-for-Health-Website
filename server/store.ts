import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import type {
  AiReviewVerdict,
  AnalyticsDayPoint,
  AnalyticsRetentionSummary,
  AppSessionUser,
  ArcadeGameId,
  CommunitySuggestion,
  EventRsvpRecord,
  EventTypeTag,
  FunFact,
  GameScoreEntry,
  HourCategory,
  HourLog,
  OfficerAccountConfig,
  OfficerAuditAction,
  OfficerAuditLog,
  OfficerRole,
  PublishedWork,
  SuggestionCategory,
  UpcomingEvent,
} from '../src/types.ts';
import {
  DEFAULT_OFFICER_ROSTER,
  getExecutiveAdminEmails,
  getOfficerRoleDisplayLabel,
  isResearchReviewCategory,
  normalizeOfficerEmail,
  resolveOfficerAccount,
  resolveOfficerRole,
} from '../src/utils/rbac.ts';
import { findPreRegisteredMember } from '../src/data/preRegisteredMembers.ts';
import { SEED_FUN_FACTS, SEED_PUBLISHED_WORKS } from '../src/data/seedCatalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
function getStorePath(): string {
  const override = String(process.env.AHU_STORE_PATH || '').trim();
  return override ? path.resolve(override) : path.join(DATA_DIR, 'ahu-state.json');
}

let inMemorySigningSecret: string | null = null;

function getSigningSecret(): string {
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  if (!inMemorySigningSecret) {
    inMemorySigningSecret = crypto.randomBytes(32).toString('hex');
  }
  return inMemorySigningSecret;
}

export interface StoredAuthUser {
  id: string;
  email: string;
  altEmails?: string[];
  displayName: string;
  passwordHash?: string;
  emailVerified: boolean;
  preRegistered: boolean;
  memberNumber?: number;
  authProvider: 'email_password' | 'email_code' | 'google';
  createdAtIso: string;
  lastLoginAtIso: string;
}

interface StoredVerificationCode {
  email: string;
  codeHash: string;
  expiresAtMs: number;
  attempts: number;
  createdAtMs: number;
}

export interface StoredOfficerInvite {
  codeHash: string;
  codePreview: string;
  targetEmail: string;
  createdByEmail: string;
  createdAtIso: string;
  expiresAtMs: number;
  usedAtIso?: string;
}

interface StoredVisitorRecord {
  visitorId: string;
  firstSeenIso: string;
  lastSeenIso: string;
  visitCount: number;
  daysActive: string[];
  everSignedIn: boolean;
  lastSignedIn: boolean;
}

interface StoredDailyViews {
  date: string;
  views: number;
  visitorIds: string[];
  signedInVisitorIds: string[];
}

export interface StoredGameScore extends GameScoreEntry {}

export interface ServerStoreState {
  version: number;
  users: Record<string, StoredAuthUser>;
  verificationCodes: Record<string, StoredVerificationCode>;
  officerInvites: StoredOfficerInvite[];
  officerRoster: OfficerAccountConfig[];
  submissions: Record<string, HourLog>;
  suggestions: Record<string, CommunitySuggestion>;
  publishedWorks: Record<string, PublishedWork>;
  funFacts: Record<string, FunFact>;
  events: Record<string, UpcomingEvent>;
  eventRsvps: Record<string, EventRsvpRecord>;
  auditLogs: OfficerAuditLog[];
  gameScores: StoredGameScore[];
  visitors: Record<string, StoredVisitorRecord>;
  dailyViews: Record<string, StoredDailyViews>;
  lastBiweeklyReportSentIso: string;
}

function getDefaultRosterWithEnv(): OfficerAccountConfig[] {
  const yuvrajEnv = normalizeOfficerEmail(process.env.YUVRAJ_EMAIL);
  return DEFAULT_OFFICER_ROSTER.map((entry) => {
    if (entry.id === 'officer_yuvi' && yuvrajEnv && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(yuvrajEnv)) {
      const mergedEmails = Array.from(new Set([yuvrajEnv, ...entry.emails.map(normalizeOfficerEmail)]));
      return { ...entry, emails: mergedEmails };
    }
    return { ...entry, emails: [...entry.emails] };
  });
}

function createInitialState(): ServerStoreState {
  const publishedWorks: Record<string, PublishedWork> = {};
  for (const work of SEED_PUBLISHED_WORKS) {
    publishedWorks[work.id] = { ...work };
  }
  const funFacts: Record<string, FunFact> = {};
  for (const fact of SEED_FUN_FACTS) {
    funFacts[fact.id] = { ...fact };
  }

  return {
    version: 1,
    users: {},
    verificationCodes: {},
    officerInvites: [],
    officerRoster: getDefaultRosterWithEnv(),
    submissions: {},
    suggestions: {},
    publishedWorks,
    funFacts,
    events: {},
    eventRsvps: {},
    auditLogs: [],
    gameScores: [],
    visitors: {},
    dailyViews: {},
    lastBiweeklyReportSentIso: '',
  };
}

let cachedState: ServerStoreState | null = null;

function ensureLoaded(): ServerStoreState {
  if (cachedState) return cachedState;
  try {
    const storePath = getStorePath();
    if (fs.existsSync(storePath)) {
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ServerStoreState>;
      const base = createInitialState();
      cachedState = {
        ...base,
        ...parsed,
        officerRoster:
          Array.isArray(parsed.officerRoster) && parsed.officerRoster.length > 0
            ? parsed.officerRoster.map((entry) => {
                if (entry.id === 'officer_yuvi') {
                  const hasPlaceholderOnly =
                    entry.emails.length === 1 &&
                    normalizeOfficerEmail(entry.emails[0]) === 'yuvi.kharadi@allheartsunited.org';
                  if (hasPlaceholderOnly || entry.emails.length === 0) {
                    return { ...entry, emails: ['yuvrajkharadi10@gmail.com'] };
                  }
                }
                if (
                  entry.id === 'officer_vini' &&
                  !entry.emails.some((e) => normalizeOfficerEmail(e) === 'viniha1.sutariya@gmail.com')
                ) {
                  return {
                    ...entry,
                    emails: ['viniha1.sutariya@gmail.com', ...entry.emails],
                  };
                }
                return entry;
              })
            : base.officerRoster,
        users: parsed.users || {},
        verificationCodes: parsed.verificationCodes || {},
        officerInvites: Array.isArray(parsed.officerInvites) ? parsed.officerInvites : [],
        submissions: parsed.submissions || {},
        suggestions: parsed.suggestions || {},
        publishedWorks:
          parsed.publishedWorks && Object.keys(parsed.publishedWorks).length > 0
            ? parsed.publishedWorks
            : base.publishedWorks,
        funFacts:
          parsed.funFacts && Object.keys(parsed.funFacts).length > 0
            ? parsed.funFacts
            : base.funFacts,
        events: parsed.events || {},
        eventRsvps: parsed.eventRsvps || {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        gameScores: Array.isArray(parsed.gameScores) ? parsed.gameScores : [],
        visitors: parsed.visitors || {},
        dailyViews: parsed.dailyViews || {},
        lastBiweeklyReportSentIso: parsed.lastBiweeklyReportSentIso || '',
      };
      return cachedState;
    }
  } catch (err) {
    console.warn('Unable to load server store, starting fresh:', err);
  }
  cachedState = createInitialState();
  return cachedState;
}

function saveState(state: ServerStoreState): void {
  cachedState = state;
  try {
    const storePath = getStorePath();
    const dir = path.dirname(storePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const tmpPath = `${storePath}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpPath, storePath);
  } catch (err) {
    console.error('Failed to persist server store:', err);
  }
}

export function resetServerStoreForTests(): void {
  cachedState = createInitialState();
}

export function getOfficerRoster(): OfficerAccountConfig[] {
  const state = ensureLoaded();
  return state.officerRoster.map((o) => ({ ...o, emails: [...o.emails] }));
}

export function updateOfficerRosterConfig(
  updates: Array<{ id: string; emails: string[] }>
): OfficerAccountConfig[] {
  const state = ensureLoaded();
  const updateMap = new Map(updates.map((u) => [u.id, u.emails]));
  state.officerRoster = state.officerRoster.map((officer) => {
    const nextEmails = updateMap.get(officer.id);
    if (!nextEmails) return officer;
    const cleaned = Array.from(
      new Set(
        nextEmails
          .map((e) => normalizeOfficerEmail(e))
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
      )
    );
    return {
      ...officer,
      emails: cleaned.length > 0 ? cleaned : officer.emails,
    };
  });
  saveState(state);
  return getOfficerRoster();
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, hexHash] = parts;
  if (!salt || !hexHash) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function signBase64Payload(payload: object): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyBase64Payload<T>(token: string): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(encoded)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    return JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

export interface SessionTokenPayload {
  kind: 'session';
  uid: string;
  email: string;
  iat: number;
  exp: number;
}

export function issueSessionToken(user: { id: string; email: string }): string {
  const nowSec = Math.floor(Date.now() / 1000);
  return signBase64Payload({
    kind: 'session',
    uid: user.id,
    email: normalizeOfficerEmail(user.email),
    iat: nowSec,
    exp: nowSec + 14 * 24 * 3600,
  });
}

export function verifySessionToken(token: string): AppSessionUser | null {
  const payload = verifyBase64Payload<SessionTokenPayload>(token);
  if (!payload || payload.kind !== 'session') return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) return null;
  const state = ensureLoaded();
  const stored = Object.values(state.users).find(
    (u) => u.id === payload.uid || normalizeOfficerEmail(u.email) === normalizeOfficerEmail(payload.email)
  );
  const email = normalizeOfficerEmail(stored?.email || payload.email);
  const role = resolveOfficerRole(email, state.officerRoster);
  return {
    uid: stored?.id || payload.uid,
    email,
    displayName: stored?.displayName || email.split('@')[0] || 'Heart Member',
    role,
    authProvider: stored?.authProvider || 'email_password',
    preRegistered: Boolean(stored?.preRegistered || findPreRegisteredMember(email)),
    memberNumber: stored?.memberNumber,
    emailVerified: Boolean(stored?.emailVerified ?? true),
  };
}

export type SignedEmailActionPayload =
  | {
      kind: 'review_decision';
      submissionId: string;
      decision: 'verified' | 'denied';
      recipientEmail: string;
      iat: number;
      exp: number;
    }
  | {
      kind: 'rsvp_confirm';
      eventId: string;
      rsvpId: string;
      email: string;
      iat: number;
      exp: number;
    };

export function issueActionToken(
  payload:
    | {
        kind: 'review_decision';
        submissionId: string;
        decision: 'verified' | 'denied';
        recipientEmail: string;
      }
    | {
        kind: 'rsvp_confirm';
        eventId: string;
        rsvpId: string;
        email: string;
      }
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = payload.kind === 'rsvp_confirm' ? 21 * 24 * 3600 : 14 * 24 * 3600;
  return signBase64Payload({
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSec,
  });
}

export function verifyActionToken(token: string): SignedEmailActionPayload | null {
  const payload = verifyBase64Payload<SignedEmailActionPayload>(token);
  if (!payload || !payload.exp || payload.exp <= Math.floor(Date.now() / 1000)) {
    return null;
  }
  return payload;
}

export function findStoredUserByEmail(email: string): StoredAuthUser | null {
  const norm = normalizeOfficerEmail(email);
  if (!norm) return null;
  const state = ensureLoaded();
  return (
    Object.values(state.users).find(
      (u) =>
        normalizeOfficerEmail(u.email) === norm ||
        (u.altEmails || []).some((alt) => normalizeOfficerEmail(alt) === norm)
    ) || null
  );
}

export function toAppSessionUser(
  user: StoredAuthUser,
  roster: OfficerAccountConfig[] = getOfficerRoster()
): AppSessionUser {
  const role = resolveOfficerRole(user.email, roster);
  return {
    uid: user.id,
    email: user.email,
    displayName: user.displayName,
    role,
    authProvider: user.authProvider,
    preRegistered: user.preRegistered,
    memberNumber: user.memberNumber,
    emailVerified: user.emailVerified,
  };
}

export function countActiveExecutiveAdminAccounts(): number {
  const state = ensureLoaded();
  return Object.values(state.users).filter(
    (u) => Boolean(u.passwordHash) && resolveOfficerRole(u.email, state.officerRoster) === 'executive_admin'
  ).length;
}

export function createEmailVerificationCode(email: string): string {
  const norm = normalizeOfficerEmail(email);
  const state = ensureLoaded();
  const code = String(crypto.randomInt(100000, 999999));
  state.verificationCodes[norm] = {
    email: norm,
    codeHash: sha256Hex(`${norm}:${code}`),
    expiresAtMs: Date.now() + 15 * 60 * 1000,
    attempts: 0,
    createdAtMs: Date.now(),
  };
  saveState(state);
  return code;
}

export function consumeEmailVerificationCode(email: string, code: string): boolean {
  const norm = normalizeOfficerEmail(email);
  const cleanCode = String(code || '').trim();
  const state = ensureLoaded();
  const record = state.verificationCodes[norm];
  if (!record) return false;
  if (Date.now() > record.expiresAtMs || record.attempts >= 5) {
    delete state.verificationCodes[norm];
    saveState(state);
    return false;
  }
  const actualBuf = Buffer.from(sha256Hex(`${norm}:${cleanCode}`), 'hex');
  const expectedBuf = Buffer.from(record.codeHash, 'hex');
  if (actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf)) {
    delete state.verificationCodes[norm];
    saveState(state);
    return true;
  }
  record.attempts += 1;
  saveState(state);
  return false;
}

export function createOfficerInviteCode(params: {
  targetEmail: string;
  createdByEmail: string;
}): { code: string; preview: string; expiresAtIso: string } {
  const normTarget = normalizeOfficerEmail(params.targetEmail);
  const state = ensureLoaded();
  const rawCode = `AHU-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const expiresAtMs = Date.now() + 7 * 24 * 3600 * 1000;
  state.officerInvites.unshift({
    codeHash: sha256Hex(rawCode),
    codePreview: `${rawCode.slice(0, 6)}••••`,
    targetEmail: normTarget,
    createdByEmail: normalizeOfficerEmail(params.createdByEmail),
    createdAtIso: new Date().toISOString(),
    expiresAtMs,
  });
  state.officerInvites = state.officerInvites.slice(0, 50);
  saveState(state);
  return {
    code: rawCode,
    preview: `${rawCode.slice(0, 6)}••••`,
    expiresAtIso: new Date(expiresAtMs).toISOString(),
  };
}

function consumeOfficerInviteOrBootstrap(email: string, suppliedCode?: string): boolean {
  const code = String(suppliedCode || '').trim();
  if (!code) return false;

  const envBootstrap = String(process.env.OFFICER_BOOTSTRAP_CODE || '').trim();
  if (envBootstrap.length >= 6) {
    const a = Buffer.from(code);
    const b = Buffer.from(envBootstrap);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
      return true;
    }
  }

  const state = ensureLoaded();
  const normEmail = normalizeOfficerEmail(email);
  const codeDigest = sha256Hex(code);
  const idx = state.officerInvites.findIndex(
    (inv) =>
      !inv.usedAtIso &&
      inv.expiresAtMs > Date.now() &&
      (!inv.targetEmail || inv.targetEmail === normEmail) &&
      inv.codeHash === codeDigest
  );
  if (idx >= 0) {
    state.officerInvites[idx].usedAtIso = new Date().toISOString();
    saveState(state);
    return true;
  }
  return false;
}

export function registerEmailPasswordUser(params: {
  email: string;
  password: string;
  displayName?: string;
  verificationCode?: string;
  officerInviteCode?: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string }
  | { ok: false; status: number; error: string; requiresOfficerVerification?: boolean } {
  const email = normalizeOfficerEmail(params.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!params.password || params.password.length < 6) {
    return { ok: false, status: 400, error: 'Password must be at least 6 characters long.' };
  }

  const state = ensureLoaded();
  const existing = findStoredUserByEmail(email);
  if (existing && existing.passwordHash) {
    // If the user already registered and entered their matching password on the Sign Up tab, sign them straight in
    if (verifyPassword(params.password, existing.passwordHash)) {
      existing.lastLoginAtIso = new Date().toISOString();
      state.users[existing.id] = existing;
      saveState(state);
      return {
        ok: true,
        user: toAppSessionUser(existing, state.officerRoster),
        sessionToken: issueSessionToken({ id: existing.id, email: existing.email }),
      };
    }
    return {
      ok: false,
      status: 409,
      error: 'An account with this email already exists and that password did not match. Please enter your saved password to sign in.',
    };
  }

  const preReg = findPreRegisteredMember(email);
  const officerEntry = resolveOfficerAccount(email, state.officerRoster);
  const nowIso = new Date().toISOString();
  const resolvedName =
    String(params.displayName || '').trim().slice(0, 80) ||
    preReg?.fullName ||
    officerEntry?.name ||
    email.split('@')[0] ||
    'Heart Member';

  const id = existing?.id || `usr_${crypto.randomBytes(8).toString('hex')}`;
  const stored: StoredAuthUser = {
    id,
    email: preReg ? normalizeOfficerEmail(preReg.email) : email,
    altEmails: preReg?.altEmails?.map(normalizeOfficerEmail) || existing?.altEmails,
    displayName: resolvedName,
    passwordHash: hashPassword(params.password),
    emailVerified: true,
    preRegistered: Boolean(preReg || existing?.preRegistered),
    memberNumber: preReg?.memberNumber || existing?.memberNumber,
    authProvider: 'email_password',
    createdAtIso: existing?.createdAtIso || nowIso,
    lastLoginAtIso: nowIso,
  };

  state.users[stored.id] = stored;
  saveState(state);

  const sessionUser = toAppSessionUser(stored, state.officerRoster);
  return {
    ok: true,
    user: sessionUser,
    sessionToken: issueSessionToken({ id: stored.id, email: stored.email }),
  };
}

export function loginWithEmailPasswordUser(params: {
  email: string;
  password: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string }
  | { ok: false; status: number; error: string; needsActivation?: boolean } {
  const email = normalizeOfficerEmail(params.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!params.password || params.password.length < 6) {
    return { ok: false, status: 400, error: 'Password must be at least 6 characters long.' };
  }

  const state = ensureLoaded();
  const stored = findStoredUserByEmail(email);
  const preReg = findPreRegisteredMember(email);

  if (!stored || !stored.passwordHash) {
    return {
      ok: false,
      status: 404,
      needsActivation: true,
      error: preReg
        ? `Welcome back, ${preReg.fullName}! Your pre-registered record (#${preReg.memberNumber}) is ready—setting up your password now.`
        : 'No password has been set for this email yet—creating your login now.',
    };
  }

  if (!verifyPassword(params.password, stored.passwordHash)) {
    return {
      ok: false,
      status: 401,
      error: 'Incorrect password. Please double-check your password and try again.',
    };
  }

  stored.lastLoginAtIso = new Date().toISOString();
  state.users[stored.id] = stored;
  saveState(state);

  const sessionUser = toAppSessionUser(stored, state.officerRoster);
  return {
    ok: true,
    user: sessionUser,
    sessionToken: issueSessionToken({ id: stored.id, email: stored.email }),
  };
}

export function loginOrActivateWithEmailCode(params: {
  email: string;
  code: string;
  displayName?: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string }
  | { ok: false; status: number; error: string } {
  const email = normalizeOfficerEmail(params.email);
  if (!consumeEmailVerificationCode(email, params.code)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired 6-digit verification code. Please request a fresh code.',
    };
  }

  const state = ensureLoaded();
  const existing = findStoredUserByEmail(email);
  const preReg = findPreRegisteredMember(email);
  const officerEntry = resolveOfficerAccount(email, state.officerRoster);
  const nowIso = new Date().toISOString();

  if (existing) {
    existing.emailVerified = true;
    existing.lastLoginAtIso = nowIso;
    if (params.displayName?.trim() && !existing.displayName) {
      existing.displayName = params.displayName.trim().slice(0, 80);
    }
    state.users[existing.id] = existing;
    saveState(state);
    const sessionUser = toAppSessionUser(existing, state.officerRoster);
    return {
      ok: true,
      user: sessionUser,
      sessionToken: issueSessionToken({ id: existing.id, email: existing.email }),
    };
  }

  const stored: StoredAuthUser = {
    id: `usr_${crypto.randomBytes(8).toString('hex')}`,
    email: preReg ? normalizeOfficerEmail(preReg.email) : email,
    altEmails: preReg?.altEmails?.map(normalizeOfficerEmail),
    displayName:
      String(params.displayName || '').trim().slice(0, 80) ||
      preReg?.fullName ||
      officerEntry?.name ||
      email.split('@')[0] ||
      'Heart Member',
    emailVerified: true,
    preRegistered: Boolean(preReg),
    memberNumber: preReg?.memberNumber,
    authProvider: 'email_code',
    createdAtIso: nowIso,
    lastLoginAtIso: nowIso,
  };
  state.users[stored.id] = stored;
  saveState(state);

  const sessionUser = toAppSessionUser(stored, state.officerRoster);
  return {
    ok: true,
    user: sessionUser,
    sessionToken: issueSessionToken({ id: stored.id, email: stored.email }),
  };
}

export function saveOrUpdateSubmission(log: HourLog): HourLog {
  const state = ensureLoaded();
  state.submissions[log.id] = { ...log };
  saveState(state);
  return state.submissions[log.id];
}

export function getSubmissionById(id: string): HourLog | null {
  const state = ensureLoaded();
  return state.submissions[id] || null;
}

export function getAllSubmissions(options?: {
  researchOnly?: boolean;
  nonResearchOnly?: boolean;
  memberEmail?: string;
}): HourLog[] {
  const state = ensureLoaded();
  let items = Object.values(state.submissions);
  if (options?.memberEmail) {
    const norm = normalizeOfficerEmail(options.memberEmail);
    items = items.filter((s) => normalizeOfficerEmail(s.memberEmail) === norm);
  }
  if (options?.researchOnly) {
    items = items.filter((s) => isResearchReviewCategory(s.category));
  } else if (options?.nonResearchOnly) {
    items = items.filter((s) => !isResearchReviewCategory(s.category));
  }
  return items.sort((a, b) => (b.loggedAtIso || b.date).localeCompare(a.loggedAtIso || a.date));
}

export function appendAuditLog(entry: {
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
  action: OfficerAuditAction;
  targetType: OfficerAuditLog['targetType'];
  targetId: string;
  targetTitle: string;
  memberName?: string;
  memberEmail?: string;
  reason?: string;
  source: OfficerAuditLog['source'];
}): OfficerAuditLog {
  const state = ensureLoaded();
  const record: OfficerAuditLog = {
    id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    createdAtIso: new Date().toISOString(),
    summary: entry.targetTitle,
    ...entry,
  };
  state.auditLogs.unshift(record);
  state.auditLogs = state.auditLogs.slice(0, 500);
  saveState(state);
  return record;
}

export function getAuditLogs(limit = 150): OfficerAuditLog[] {
  const state = ensureLoaded();
  return state.auditLogs.slice(0, limit);
}

export function applySubmissionOfficerDecision(params: {
  submissionId: string;
  decision: 'verified' | 'denied';
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
  reason?: string;
  source: OfficerAuditLog['source'];
}): { submission: HourLog; audit: OfficerAuditLog } | null {
  const state = ensureLoaded();
  const sub = state.submissions[params.submissionId];
  if (!sub) return null;

  const nowIso = new Date().toISOString();
  const cleanReason = String(params.reason || '').trim().slice(0, 500);

  const updated: HourLog = {
    ...sub,
    status: params.decision,
    reviewedByOfficerName: params.officerName,
    reviewedByOfficerEmail: normalizeOfficerEmail(params.officerEmail),
    reviewedByOfficerRole: params.officerRole,
    reviewedAtIso: nowIso,
    officerDecisionNote: cleanReason || sub.officerDecisionNote,
    aiFeedback: cleanReason
      ? `${cleanReason}${sub.aiFeedback ? ` (AI note: ${sub.aiFeedback})` : ''}`.slice(0, 600)
      : sub.aiFeedback,
  };

  state.submissions[updated.id] = updated;
  saveState(state);

  const action: OfficerAuditAction =
    params.decision === 'verified' ? 'approved_hours' : 'denied_hours';

  const audit = appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action,
    targetType: 'submission',
    targetId: updated.id,
    targetTitle: `${updated.opportunityTitle} (${updated.category}, ${updated.hours.toFixed(2)} hrs)`,
    memberName: updated.memberName,
    memberEmail: updated.memberEmail,
    reason: cleanReason || (params.decision === 'verified' ? 'Officer approved hours' : 'Officer denied request'),
    source: params.source,
  });

  return { submission: updated, audit };
}

export function publishWorkFromSubmission(params: {
  submissionId?: string;
  workInput?: Partial<PublishedWork>;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): PublishedWork {
  const state = ensureLoaded();
  const sub = params.submissionId ? state.submissions[params.submissionId] : undefined;
  const nowIso = new Date().toISOString();
  const datePart = nowIso.slice(0, 10);

  const id =
    (params.workInput?.id && String(params.workInput.id).trim()) ||
    (sub ? `pub_${sub.id}` : `pub_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`);

  const category =
    params.workInput?.category ||
    (sub?.category === 'Short Research Article' ||
    sub?.category === 'Long Research Essay' ||
    sub?.category === 'Personal Story Essay' ||
    sub?.category === 'Cardiovascular Disease Impact Statement' ||
    sub?.category === 'Digital Graphic Design'
      ? sub.category
      : 'Short Research Article');

  const work: PublishedWork = {
    id,
    sourceHourLogId: sub?.id || String(params.workInput?.sourceHourLogId || ''),
    title: String(params.workInput?.title || sub?.opportunityTitle || 'Published Work').trim().slice(0, 140),
    category,
    authorDisplay: String(params.workInput?.authorDisplay || sub?.memberName || 'Youth Contributor')
      .trim()
      .slice(0, 80),
    content: String(
      params.workInput?.content ||
        sub?.submissionText ||
        sub?.notes ||
        sub?.aiOverview ||
        'Reviewed and published by the All Hearts United editorial team.'
    )
      .trim()
      .slice(0, 12000),
    projectUrl: String(params.workInput?.projectUrl || sub?.projectUrl || '').trim().slice(0, 300),
    publicationConsent:
      sub?.publicationConsent === 'anonymous' ||
      sub?.publicationConsent === 'first_name' ||
      sub?.publicationConsent === 'full_name'
        ? sub.publicationConsent
        : params.workInput?.publicationConsent === 'anonymous' ||
            params.workInput?.publicationConsent === 'first_name' ||
            params.workInput?.publicationConsent === 'full_name'
          ? params.workInput.publicationConsent
          : 'full_name',
    copyrightTermsAccepted: true,
    publishedAtIso: String(params.workInput?.publishedAtIso || nowIso),
  };

  state.publishedWorks[work.id] = work;
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'published_work',
    targetType: 'published_work',
    targetId: work.id,
    targetTitle: work.title,
    memberName: work.authorDisplay,
    memberEmail: sub?.memberEmail || sub?.submitterEmail,
    source: 'officer_portal',
  });

  return work;
}

export function deletePublishedWork(params: {
  workId: string;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): boolean {
  const state = ensureLoaded();
  const existing = state.publishedWorks[params.workId];
  if (!existing) return false;
  delete state.publishedWorks[params.workId];
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'unpublished_work',
    targetType: 'published_work',
    targetId: params.workId,
    targetTitle: existing.title,
    memberName: existing.authorDisplay,
    source: 'officer_portal',
  });
  return true;
}

export function getPublishedWorks(): PublishedWork[] {
  const state = ensureLoaded();
  return Object.values(state.publishedWorks).sort((a, b) =>
    (b.publishedAtIso || '').localeCompare(a.publishedAtIso || '')
  );
}

export function saveSuggestionRecord(input: {
  id?: string;
  authorName: string;
  authorEmail: string;
  category: SuggestionCategory;
  title: string;
  details: string;
}): CommunitySuggestion {
  const state = ensureLoaded();
  const id = input.id || `sug_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const record: CommunitySuggestion = {
    id,
    authorName: input.authorName.trim().slice(0, 80) || 'Community Member',
    authorEmail: normalizeOfficerEmail(input.authorEmail),
    category: input.category,
    title: input.title.trim().slice(0, 140),
    details: input.details.trim().slice(0, 1600),
    submittedAtIso: new Date().toISOString(),
    status: 'new',
  };
  state.suggestions[record.id] = record;
  saveState(state);
  return record;
}

export function getSuggestions(): CommunitySuggestion[] {
  const state = ensureLoaded();
  return Object.values(state.suggestions).sort((a, b) =>
    (b.submittedAtIso || '').localeCompare(a.submittedAtIso || '')
  );
}

export function updateSuggestionDecision(params: {
  suggestionId: string;
  status: 'reviewed' | 'adopted' | 'archived';
  note?: string;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): CommunitySuggestion | null {
  const state = ensureLoaded();
  const existing = state.suggestions[params.suggestionId];
  if (!existing) return null;
  const updated: CommunitySuggestion = {
    ...existing,
    status: params.status,
    reviewedByOfficerName: params.officerName,
    reviewedByOfficerEmail: normalizeOfficerEmail(params.officerEmail),
    reviewedAtIso: new Date().toISOString(),
    officerNote: params.note ? params.note.trim().slice(0, 400) : existing.officerNote,
  };
  state.suggestions[updated.id] = updated;
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'reviewed_suggestion',
    targetType: 'suggestion',
    targetId: updated.id,
    targetTitle: `${updated.title} -> ${params.status}`,
    memberName: updated.authorName,
    memberEmail: updated.authorEmail,
    reason: params.note,
    source: 'officer_portal',
  });
  return updated;
}

export function promoteFunFact(params: {
  fact: string;
  sourceCitation: string;
  category: string;
  suggestionId?: string;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): FunFact {
  const state = ensureLoaded();
  const nowIso = new Date().toISOString();
  const entry: FunFact = {
    id: `fact_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    fact: params.fact.trim().slice(0, 600),
    sourceCitation: params.sourceCitation.trim().slice(0, 200),
    category: params.category.trim().slice(0, 80) || 'Cardiovascular Science',
    activeDate: nowIso.slice(0, 10),
    isFeatured: true,
    promotedByOfficerName: params.officerName,
  };
  state.funFacts[entry.id] = entry;

  if (params.suggestionId && state.suggestions[params.suggestionId]) {
    state.suggestions[params.suggestionId] = {
      ...state.suggestions[params.suggestionId],
      status: 'adopted',
      reviewedByOfficerName: params.officerName,
      reviewedByOfficerEmail: normalizeOfficerEmail(params.officerEmail),
      reviewedAtIso: nowIso,
      officerNote: 'Promoted to Live Daily Heart Fun Facts',
    };
  }
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'promoted_fun_fact',
    targetType: 'fun_fact',
    targetId: entry.id,
    targetTitle: entry.fact.slice(0, 100),
    source: 'officer_portal',
  });

  return entry;
}

export function getFunFacts(): FunFact[] {
  const state = ensureLoaded();
  return Object.values(state.funFacts).sort((a, b) =>
    (b.activeDate || '').localeCompare(a.activeDate || '')
  );
}

export function saveServerEvent(input: UpcomingEvent): UpcomingEvent {
  const state = ensureLoaded();
  const eventType: EventTypeTag =
    input.eventType === 'Competition' ? 'Competition' : 'Social Event';
  const normalized: UpcomingEvent = {
    ...input,
    eventType,
  };
  state.events[normalized.id] = normalized;
  saveState(state);
  return normalized;
}

export function deleteServerEvent(eventId: string): boolean {
  const state = ensureLoaded();
  if (!state.events[eventId]) return false;
  delete state.events[eventId];
  saveState(state);
  return true;
}

export function getServerEvents(): UpcomingEvent[] {
  const state = ensureLoaded();
  return Object.values(state.events).map((ev) => ({
    ...ev,
    eventType: ev.eventType || 'Social Event',
  }));
}

export function getActiveCompetitions(eventsList?: UpcomingEvent[]): UpcomingEvent[] {
  const events = eventsList || getServerEvents();
  const nowMs = Date.now();
  return events.filter((ev) => {
    if ((ev.eventType || 'Social Event') !== 'Competition') return false;
    if (ev.status === 'coming_soon') return true;
    if (ev.status === 'scheduled') {
      const t = new Date(ev.eventDateTime).getTime();
      return !Number.isFinite(t) || t > nowMs;
    }
    return false;
  });
}

export function upsertEventRsvp(params: {
  eventId: string;
  eventTitle: string;
  eventType: EventTypeTag;
  memberName: string;
  memberEmail: string;
  notes?: string;
}): EventRsvpRecord {
  const state = ensureLoaded();
  const normEmail = normalizeOfficerEmail(params.memberEmail);
  const existing = Object.values(state.eventRsvps).find(
    (r) => r.eventId === params.eventId && normalizeOfficerEmail(r.memberEmail) === normEmail
  );

  const nowIso = new Date().toISOString();
  const record: EventRsvpRecord = existing
    ? {
        ...existing,
        memberName: params.memberName.trim().slice(0, 80) || existing.memberName,
        notes: params.notes?.trim().slice(0, 300) || existing.notes,
      }
    : {
        id: `rsvp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
        eventId: params.eventId,
        eventTitle: params.eventTitle.trim().slice(0, 140),
        eventType: params.eventType,
        memberName: params.memberName.trim().slice(0, 80),
        memberEmail: normEmail,
        status: 'pending_confirmation',
        createdAtIso: nowIso,
        notes: params.notes?.trim().slice(0, 300) || undefined,
      };

  state.eventRsvps[record.id] = record;
  saveState(state);
  return record;
}

export function confirmEventRsvpById(rsvpId: string): EventRsvpRecord | null {
  const state = ensureLoaded();
  const record = state.eventRsvps[rsvpId];
  if (!record) return null;
  if (record.status === 'pending_confirmation') {
    record.status = 'confirmed';
    record.confirmedAtIso = new Date().toISOString();
    state.eventRsvps[record.id] = record;
    saveState(state);
  }
  return record;
}

export function updateEventRsvpStatusByOfficer(params: {
  rsvpId: string;
  status: 'confirmed' | 'attended' | 'cancelled';
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): EventRsvpRecord | null {
  const state = ensureLoaded();
  const existing = state.eventRsvps[params.rsvpId];
  if (!existing) return null;
  const nowIso = new Date().toISOString();
  const updated: EventRsvpRecord = {
    ...existing,
    status: params.status,
    confirmedAtIso:
      params.status === 'confirmed' || params.status === 'attended'
        ? existing.confirmedAtIso || nowIso
        : existing.confirmedAtIso,
    checkedInByOfficerName: params.officerName,
    checkedInAtIso: params.status === 'attended' ? nowIso : existing.checkedInAtIso,
  };
  state.eventRsvps[updated.id] = updated;
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'confirmed_attendance',
    targetType: 'event_rsvp',
    targetId: updated.id,
    targetTitle: `${updated.eventTitle} -> ${params.status}`,
    memberName: updated.memberName,
    memberEmail: updated.memberEmail,
    source: 'officer_portal',
  });
  return updated;
}

export function getEventRsvps(eventId?: string): EventRsvpRecord[] {
  const state = ensureLoaded();
  let list = Object.values(state.eventRsvps);
  if (eventId) {
    list = list.filter((r) => r.eventId === eventId);
  }
  return list.sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
}

export function submitArcadeScore(params: {
  playerName: string;
  gameId: ArcadeGameId;
  score: number;
}): { saved: GameScoreEntry; leaderboard: GameScoreEntry[]; isPersonalBest: boolean } {
  const state = ensureLoaded();
  const cleanName = params.playerName.trim().replace(/\s+/g, ' ').slice(0, 40) || 'Heart Player';
  const cleanScore = Math.max(0, Math.min(1_000_000, Math.round(Number(params.score) || 0)));
  const nowIso = new Date().toISOString();

  const existingIdx = state.gameScores.findIndex(
    (s) => s.gameId === params.gameId && s.playerName.toLowerCase() === cleanName.toLowerCase()
  );

  let isPersonalBest = true;
  let saved: GameScoreEntry;

  if (existingIdx >= 0) {
    const prev = state.gameScores[existingIdx];
    if (cleanScore >= prev.score) {
      saved = {
        ...prev,
        playerName: cleanName,
        score: cleanScore,
        updatedAtIso: nowIso,
      };
      state.gameScores[existingIdx] = saved;
    } else {
      isPersonalBest = false;
      saved = prev;
    }
  } else {
    saved = {
      id: `score_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      playerName: cleanName,
      gameId: params.gameId,
      score: cleanScore,
      updatedAtIso: nowIso,
    };
    state.gameScores.push(saved);
  }

  // Sort highest first and cap per leaderboard store size cleanly
  state.gameScores.sort((a, b) => b.score - a.score || b.updatedAtIso.localeCompare(a.updatedAtIso));
  state.gameScores = state.gameScores.slice(0, 400);
  saveState(state);

  return {
    saved,
    leaderboard: getArcadeLeaderboard(params.gameId),
    isPersonalBest,
  };
}

export function getArcadeLeaderboard(gameId?: ArcadeGameId, limit = 15): GameScoreEntry[] {
  const state = ensureLoaded();
  let list = state.gameScores;
  if (gameId) {
    list = list.filter((s) => s.gameId === gameId);
  }
  return list
    .slice()
    .sort((a, b) => b.score - a.score || b.updatedAtIso.localeCompare(a.updatedAtIso))
    .slice(0, limit);
}

export function recordAnalyticsVisit(params: {
  visitorId: string;
  signedIn: boolean;
  now?: Date;
}): AnalyticsRetentionSummary {
  const state = ensureLoaded();
  const nowDate = params.now || new Date();
  const nowIso = nowDate.toISOString();
  const dateKey = nowIso.slice(0, 10);
  const safeVisitorId =
    String(params.visitorId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64) || `anon_${crypto.randomBytes(8).toString('hex')}`;

  const existingVisitor = state.visitors[safeVisitorId];
  if (existingVisitor) {
    existingVisitor.lastSeenIso = nowIso;
    existingVisitor.visitCount += 1;
    if (!existingVisitor.daysActive.includes(dateKey)) {
      existingVisitor.daysActive.push(dateKey);
      existingVisitor.daysActive = existingVisitor.daysActive.slice(-90);
    }
    if (params.signedIn) {
      existingVisitor.everSignedIn = true;
    }
    existingVisitor.lastSignedIn = params.signedIn;
    state.visitors[safeVisitorId] = existingVisitor;
  } else {
    state.visitors[safeVisitorId] = {
      visitorId: safeVisitorId,
      firstSeenIso: nowIso,
      lastSeenIso: nowIso,
      visitCount: 1,
      daysActive: [dateKey],
      everSignedIn: params.signedIn,
      lastSignedIn: params.signedIn,
    };
  }

  const daily = state.dailyViews[dateKey] || {
    date: dateKey,
    views: 0,
    visitorIds: [],
    signedInVisitorIds: [],
  };
  daily.views += 1;
  if (!daily.visitorIds.includes(safeVisitorId)) {
    daily.visitorIds.push(safeVisitorId);
  }
  if (params.signedIn && !daily.signedInVisitorIds.includes(safeVisitorId)) {
    daily.signedInVisitorIds.push(safeVisitorId);
  }
  state.dailyViews[dateKey] = daily;

  saveState(state);
  return computeRetentionAnalytics(nowDate);
}

export function computeRetentionAnalytics(now: Date = new Date()): AnalyticsRetentionSummary {
  const state = ensureLoaded();
  const visitors = Object.values(state.visitors);
  const dailyList = Object.values(state.dailyViews);

  const totalPageViews = dailyList.reduce((acc, d) => acc + (d.views || 0), 0);
  const totalUniqueVisitors = visitors.length;
  const signedInVisitors = visitors.filter((v) => v.everSignedIn);
  const anonymousVisitors = visitors.filter((v) => !v.everSignedIn);

  const returningVisitorsTotal = visitors.filter(
    (v) => v.visitCount >= 2 || v.daysActive.length >= 2
  ).length;
  const returningSignedInVisitors = signedInVisitors.filter(
    (v) => v.visitCount >= 2 || v.daysActive.length >= 2
  ).length;
  const returningAnonymousVisitors = anonymousVisitors.filter(
    (v) => v.visitCount >= 2 || v.daysActive.length >= 2
  ).length;

  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 3600 * 1000;
  const fourteenDaysAgoMs = now.getTime() - 14 * 24 * 3600 * 1000;

  const activeLast7Days = visitors.filter(
    (v) => new Date(v.lastSeenIso).getTime() >= sevenDaysAgoMs
  ).length;
  const activeLast14Days = visitors.filter(
    (v) => new Date(v.lastSeenIso).getTime() >= fourteenDaysAgoMs
  ).length;

  const singleVisit = visitors.filter((v) => v.visitCount <= 1).length;
  const twoToThreeVisits = visitors.filter((v) => v.visitCount >= 2 && v.visitCount <= 3).length;
  const fourPlusVisits = visitors.filter((v) => v.visitCount >= 4).length;

  const dailyTrend: AnalyticsDayPoint[] = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 3600 * 1000);
    const key = d.toISOString().slice(0, 10);
    const rec = state.dailyViews[key];
    const uniqueCount = rec?.visitorIds.length || 0;
    const signedCount = rec?.signedInVisitorIds.length || 0;
    dailyTrend.push({
      date: key,
      views: rec?.views || 0,
      uniqueVisitors: uniqueCount,
      signedInVisitors: signedCount,
      anonymousVisitors: Math.max(0, uniqueCount - signedCount),
    });
  }

  return {
    totalPageViews,
    totalUniqueVisitors,
    signedInUniqueVisitors: signedInVisitors.length,
    anonymousUniqueVisitors: anonymousVisitors.length,
    returningVisitorsTotal,
    returningAnonymousVisitors,
    anonymousReturnRatePercent:
      anonymousVisitors.length > 0
        ? Math.round((returningAnonymousVisitors / anonymousVisitors.length) * 100)
        : 0,
    signedInReturnRatePercent:
      signedInVisitors.length > 0
        ? Math.round((returningSignedInVisitors / signedInVisitors.length) * 100)
        : 0,
    activeLast7Days,
    activeLast14Days,
    multiSessionBreakdown: {
      singleVisit,
      twoToThreeVisits,
      fourPlusVisits,
    },
    dailyTrend,
    lastBiweeklyReportSentIso: state.lastBiweeklyReportSentIso || undefined,
  };
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface BiweeklyReportPayload {
  periodStartIso: string;
  periodEndIso: string;
  recipients: string[];
  subject: string;
  htmlBody: string;
  plainTextBody: string;
  metrics: {
    totalPageViews: number;
    totalUniqueVisitors: number;
    anonymousUniqueVisitors: number;
    returningAnonymousVisitors: number;
    anonymousReturnRatePercent: number;
    signedInReturnRatePercent: number;
    researchSubmissionsCount: number;
    volunteerSubmissionsCount: number;
    verifiedHoursTotal: number;
    pendingCount: number;
    eventRsvpCount: number;
    confirmedAttendanceCount: number;
    suggestionsCount: number;
    auditActionsCount: number;
  };
}

export function buildBiweeklyExecutiveReport(days = 14): BiweeklyReportPayload {
  const state = ensureLoaded();
  const now = new Date();
  const cutoff = new Date(now.getTime() - days * 24 * 3600 * 1000);
  const cutoffMs = cutoff.getTime();
  const analytics = computeRetentionAnalytics(now);

  const allSubmissions = Object.values(state.submissions);
  const periodSubs = allSubmissions.filter((s) => {
    const t = new Date(s.loggedAtIso || s.date).getTime();
    return Number.isFinite(t) ? t >= cutoffMs : true;
  });

  const researchSubs = periodSubs.filter((s) => isResearchReviewCategory(s.category));
  const volunteerSubs = periodSubs.filter((s) => !isResearchReviewCategory(s.category));
  const verifiedHoursTotal = periodSubs
    .filter((s) => s.status === 'verified')
    .reduce((acc, s) => acc + s.hours, 0);
  const pendingCount = periodSubs.filter((s) => s.status === 'pending').length;

  const rsvps = Object.values(state.eventRsvps).filter((r) => {
    const t = new Date(r.createdAtIso).getTime();
    return Number.isFinite(t) ? t >= cutoffMs : true;
  });
  const confirmedAttendanceCount = rsvps.filter(
    (r) => r.status === 'confirmed' || r.status === 'attended'
  ).length;

  const periodSuggestions = Object.values(state.suggestions).filter((s) => {
    if (!s.submittedAtIso) return true;
    const t = new Date(s.submittedAtIso).getTime();
    return Number.isFinite(t) ? t >= cutoffMs : true;
  });

  const periodAudits = state.auditLogs
    .filter((a) => new Date(a.createdAtIso).getTime() >= cutoffMs)
    .slice(0, 25);

  const recipients = getExecutiveAdminEmails(state.officerRoster);
  const maxTrendViews = Math.max(1, ...analytics.dailyTrend.map((d) => d.views));

  const trendRowsHtml = analytics.dailyTrend
    .map((d) => {
      const pct = Math.max(4, Math.round((d.views / maxTrendViews) * 100));
      return `
        <tr>
          <td style="padding:5px 8px;font-family:monospace;font-size:11px;color:#5E514C;white-space:nowrap;">${escapeHtml(d.date)}</td>
          <td style="padding:5px 8px;width:55%;">
            <div style="background:#FFF0E7;border-radius:4px;overflow:hidden;height:12px;">
              <div style="background:#C93262;height:12px;width:${d.views === 0 ? 0 : pct}%;"></div>
            </div>
          </td>
          <td style="padding:5px 8px;font-family:monospace;font-size:11px;color:#1D1716;text-align:right;">${d.views} views (${d.uniqueVisitors} uniq · ${d.anonymousVisitors} anon)</td>
        </tr>`;
    })
    .join('');

  const auditRowsHtml =
    periodAudits.length === 0
      ? `<tr><td colspan="4" style="padding:10px;font-size:12px;color:#5E514C;text-align:center;">No officer approval or denial actions recorded in this 14-day window.</td></tr>`
      : periodAudits
          .map(
            (a) => `
        <tr>
          <td style="padding:6px 8px;border-bottom:1px solid #EBD8CE;font-size:11px;color:#5E514C;">${escapeHtml(a.createdAtIso.slice(0, 10))}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #EBD8CE;font-size:12px;font-weight:600;color:#1D1716;">${escapeHtml(a.officerName)} <span style="color:#801824;font-weight:400;">(${escapeHtml(getOfficerRoleDisplayLabel(a.officerRole))})</span></td>
          <td style="padding:6px 8px;border-bottom:1px solid #EBD8CE;font-size:12px;color:#1D1716;">${escapeHtml(a.action.replace(/_/g, ' '))} · ${escapeHtml(a.targetTitle)}</td>
          <td style="padding:6px 8px;border-bottom:1px solid #EBD8CE;font-size:11px;color:#5E514C;">${escapeHtml(a.reason || '—')}</td>
        </tr>`
          )
          .join('');

  const periodStartIso = cutoff.toISOString().slice(0, 10);
  const periodEndIso = now.toISOString().slice(0, 10);
  const subject = `[Biweekly Executive Report] All Hearts United (${periodStartIso} to ${periodEndIso})`;

  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:720px;margin:0 auto;background:#FFF9F6;border:1px solid #EBD8CE;border-radius:12px;padding:24px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United for Health · Biweekly Executive Analytics</p>
  <h2 style="margin:0 0 6px 0;font-size:22px;color:#1D1716;">Executive Snapshot (${escapeHtml(periodStartIso)} — ${escapeHtml(periodEndIso)})</h2>
  <p style="margin:0 0 18px 0;font-size:13px;color:#5E514C;">Prepared automatically for Executive Admins Rithvik Shabari &amp; Pari Desai.</p>

  <table style="width:100%;border-collapse:separate;border-spacing:8px;margin-bottom:18px;">
    <tr>
      <td style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:8px;padding:12px;width:25%;">
        <div style="font-size:10px;text-transform:uppercase;color:#801824;font-weight:700;">Website Views</div>
        <div style="font-size:22px;font-weight:700;color:#1D1716;margin-top:4px;">${analytics.totalPageViews}</div>
        <div style="font-size:11px;color:#5E514C;">${analytics.totalUniqueVisitors} unique visitors</div>
      </td>
      <td style="background:#FFF5F8;border:1px solid #F0B6C9;border-radius:8px;padding:12px;width:25%;">
        <div style="font-size:10px;text-transform:uppercase;color:#801824;font-weight:700;">Guest Retention</div>
        <div style="font-size:22px;font-weight:700;color:#801824;margin-top:4px;">${analytics.anonymousReturnRatePercent}%</div>
        <div style="font-size:11px;color:#5E514C;">${analytics.returningAnonymousVisitors}/${analytics.anonymousUniqueVisitors} non-signed-in return</div>
      </td>
      <td style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:8px;padding:12px;width:25%;">
        <div style="font-size:10px;text-transform:uppercase;color:#801824;font-weight:700;">Submissions</div>
        <div style="font-size:22px;font-weight:700;color:#1D1716;margin-top:4px;">${periodSubs.length}</div>
        <div style="font-size:11px;color:#5E514C;">${researchSubs.length} research · ${volunteerSubs.length} volunteer</div>
      </td>
      <td style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:8px;padding:12px;width:25%;">
        <div style="font-size:10px;text-transform:uppercase;color:#801824;font-weight:700;">Hours &amp; Events</div>
        <div style="font-size:22px;font-weight:700;color:#14532D;margin-top:4px;">${verifiedHoursTotal.toFixed(1)} hrs</div>
        <div style="font-size:11px;color:#5E514C;">${confirmedAttendanceCount}/${rsvps.length} confirmed RSVPs</div>
      </td>
    </tr>
  </table>

  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:10px;padding:16px;margin-bottom:18px;">
    <h3 style="margin:0 0 10px 0;font-size:15px;color:#1D1716;">14-Day Visitor &amp; Non-Signed-In Retention Trend</h3>
    <p style="margin:0 0 10px 0;font-size:12px;color:#5E514C;">
      Active last 14 days: <b>${analytics.activeLast14Days}</b> · Signed-in return rate: <b>${analytics.signedInReturnRatePercent}%</b> · Multi-visit guests: <b>${analytics.multiSessionBreakdown.twoToThreeVisits + analytics.multiSessionBreakdown.fourPlusVisits}</b> (${analytics.multiSessionBreakdown.fourPlusVisits} with 4+ visits).
    </p>
    <table style="width:100%;border-collapse:collapse;">
      ${trendRowsHtml}
    </table>
  </div>

  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:10px;padding:16px;margin-bottom:18px;">
    <h3 style="margin:0 0 10px 0;font-size:15px;color:#1D1716;">Officer Decision Audit Log (Recent ${periodAudits.length})</h3>
    <table style="width:100%;border-collapse:collapse;">
      <thead>
        <tr style="background:#FFF0E7;text-align:left;">
          <th style="padding:6px 8px;font-size:11px;color:#801824;">Date</th>
          <th style="padding:6px 8px;font-size:11px;color:#801824;">Officer</th>
          <th style="padding:6px 8px;font-size:11px;color:#801824;">Decision &amp; Item</th>
          <th style="padding:6px 8px;font-size:11px;color:#801824;">Note</th>
        </tr>
      </thead>
      <tbody>
        ${auditRowsHtml}
      </tbody>
    </table>
  </div>

  <p style="margin:0;font-size:12px;color:#5E514C;">Pending queue items: <b>${pendingCount}</b> · Suggestions received in period: <b>${periodSuggestions.length}</b> · Open the Executive Officer Portal anytime to inspect full logs.</p>
</div>`.trim();

  const plainTextBody = [
    `All Hearts United for Health — Biweekly Executive Report (${periodStartIso} to ${periodEndIso})`,
    `Recipients: ${recipients.join(', ')}`,
    '',
    `Website Views: ${analytics.totalPageViews} (${analytics.totalUniqueVisitors} unique visitors)`,
    `Non-Signed-In Guest Retention: ${analytics.anonymousReturnRatePercent}% (${analytics.returningAnonymousVisitors}/${analytics.anonymousUniqueVisitors} returning)`,
    `Signed-In Member Retention: ${analytics.signedInReturnRatePercent}%`,
    `Submissions: ${periodSubs.length} (${researchSubs.length} research, ${volunteerSubs.length} volunteer, ${pendingCount} pending)`,
    `Verified Hours Accumulated: ${verifiedHoursTotal.toFixed(2)} hrs`,
    `Event RSVPs: ${rsvps.length} total, ${confirmedAttendanceCount} confirmed/attended`,
    `Suggestions Received: ${periodSuggestions.length}`,
    '',
    `Officer Audit Log (${periodAudits.length} recent decisions):`,
    ...(periodAudits.length === 0
      ? ['- No officer decisions recorded in this period.']
      : periodAudits.map(
          (a) =>
            `- [${a.createdAtIso.slice(0, 10)}] ${a.officerName} (${getOfficerRoleDisplayLabel(a.officerRole)}): ${a.action} -> ${a.targetTitle}${a.reason ? ` (${a.reason})` : ''}`
        )),
  ].join('\n');

  return {
    periodStartIso,
    periodEndIso,
    recipients,
    subject,
    htmlBody,
    plainTextBody,
    metrics: {
      totalPageViews: analytics.totalPageViews,
      totalUniqueVisitors: analytics.totalUniqueVisitors,
      anonymousUniqueVisitors: analytics.anonymousUniqueVisitors,
      returningAnonymousVisitors: analytics.returningAnonymousVisitors,
      anonymousReturnRatePercent: analytics.anonymousReturnRatePercent,
      signedInReturnRatePercent: analytics.signedInReturnRatePercent,
      researchSubmissionsCount: researchSubs.length,
      volunteerSubmissionsCount: volunteerSubs.length,
      verifiedHoursTotal,
      pendingCount,
      eventRsvpCount: rsvps.length,
      confirmedAttendanceCount,
      suggestionsCount: periodSuggestions.length,
      auditActionsCount: periodAudits.length,
    },
  };
}

export function markBiweeklyReportSent(): string {
  const state = ensureLoaded();
  const iso = new Date().toISOString();
  state.lastBiweeklyReportSentIso = iso;
  saveState(state);
  return iso;
}

export function isBiweeklyReportDue(now: Date = new Date()): boolean {
  const state = ensureLoaded();
  if (!state.lastBiweeklyReportSentIso) {
    // Only auto-trigger if there is at least some recorded activity
    const hasActivity =
      Object.keys(state.visitors).length > 0 ||
      Object.keys(state.submissions).length > 0 ||
      Object.keys(state.eventRsvps).length > 0;
    return hasActivity;
  }
  const lastMs = new Date(state.lastBiweeklyReportSentIso).getTime();
  if (!Number.isFinite(lastMs)) return true;
  return now.getTime() - lastMs >= 14 * 24 * 3600 * 1000;
}

export function buildDeterministicReviewFallback(params: {
  category: HourCategory | string;
  opportunityTitle: string;
  claimedHours: number;
  submissionText: string;
  projectUrl: string;
  attachedImagesCount: number;
  attachedPdfsCount: number;
}): {
  meritsVolunteerHours: boolean;
  officerOverview: string;
  automatedFlags: string[];
  suggestedDenialReasons: string[];
} {
  const flags: string[] = [];
  const reasons: string[] = [];
  const wordCount = params.submissionText.trim()
    ? params.submissionText.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const hasUrl = /^https?:\/\/.+/i.test(params.projectUrl.trim());
  const hasAttachments = params.attachedImagesCount > 0 || params.attachedPdfsCount > 0;
  const isResearch = isResearchReviewCategory(params.category);

  if (!hasUrl && !hasAttachments && wordCount < 40) {
    flags.push('Insufficient deliverable evidence (no link, attachment, or full written draft >= 40 words).');
    reasons.push('Missing deliverable proof, project link, or substantial written content.');
  }
  if (params.category === 'Social Event Attendance' && params.attachedImagesCount === 0) {
    flags.push('Social Event Attendance requires at least 1 verification photo.');
    reasons.push('Please attach a photo from the event space, slides, sign-in table, or meeting.');
  }
  if (params.category === 'Physical Get-Well Card Creation' && params.attachedImagesCount === 0) {
    flags.push('Physical Get-Well Cards require photo proof of completed cards for hospital safety check.');
    reasons.push('Attach a clear photo of your handmade get-well cards.');
  }
  if (params.category === 'Short Research Article' && wordCount > 0 && wordCount < 350) {
    flags.push(`Short Research Article draft is ${wordCount} words (guideline target ~400-800 words).`);
    reasons.push('Written draft appears shorter than the Short Research Article length guideline.');
  }
  if (params.category === 'Long Research Essay' && wordCount > 0 && wordCount < 850) {
    flags.push(`Long Research Essay draft is ${wordCount} words (guideline target ~1000+ words).`);
    reasons.push('Written draft appears shorter than the Long Research Essay length guideline.');
  }
  if (
    isResearch &&
    params.submissionText.trim().length > 0 &&
    !/https?:\/\/|doi|aha|cdc|nih|pubmed|journal|who/i.test(params.submissionText + ' ' + params.projectUrl)
  ) {
    flags.push('No recognizable APA/credible medical citation (AHA, CDC, NIH, PubMed, DOI) detected in draft text.');
    reasons.push('Include credible medical citations (AHA, CDC, NIH, or peer-reviewed journals).');
  }

  const meritsVolunteerHours = flags.length === 0;
  const officerOverview = meritsVolunteerHours
    ? `Initial structural check passed for "${params.opportunityTitle}" (${params.claimedHours.toFixed(2)} hrs, ${wordCount} written words, ${params.attachedImagesCount} image(s), ${params.attachedPdfsCount} PDF(s)). Ready for officer review.`
    : `Flagged ${flags.length} potential requirement issue(s) on "${params.opportunityTitle}" (${params.claimedHours.toFixed(2)} hrs): ${flags[0]}`;

  return {
    meritsVolunteerHours,
    officerOverview,
    automatedFlags: flags,
    suggestedDenialReasons: reasons,
  };
}
