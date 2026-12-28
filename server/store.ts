import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import type {
  AdminJoinOverride,
  AdminMemberAccountEntry,
  AdminMemberAccountsSummary,
  AdminSignInDiagnosticResult,
  AdminSignInDiagnosticStep,
  AdminUpdateUserInput,
  AiReviewVerdict,
  AnalyticsDayPoint,
  AnalyticsMonthPoint,
  AnalyticsRetentionSummary,
  AppSessionUser,
  ArcadeGameId,
  CommunitySuggestion,
  EventRsvpRecord,
  EventTypeTag,
  FunFact,
  GameScoreEntry,
  GoogleFormResponseRecord,
  GoogleFormSyncStatus,
  HourCategory,
  HourLog,
  MemberTrack,
  OfficerAccountConfig,
  OfficerAuditAction,
  OfficerAuditLog,
  OfficerMemberContact,
  OfficerRole,
  PublishedWork,
  ServerMemberProfileRecord,
  SponsorRecord,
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
import {
  isNodeTestRuntime,
  isSyntheticTestEmail,
  isSyntheticTestVolunteerRecord,
  TEST_VOLUNTEER_REJECT_MESSAGE,
} from '../src/utils/testVolunteerFilter.ts';
import {
  findPreRegisteredMember,
  normalizeMemberEmail,
  PRE_REGISTERED_MEMBERS,
} from '../src/data/preRegisteredMembers.ts';
import { parseLocationString } from '../src/utils/cardioDomain.ts';
import {
  DEFAULT_GOOGLE_FORM_ID,
  DEFAULT_GOOGLE_FORM_VIEW_URL,
  extractGoogleFormId,
} from '../src/utils/googleFormsSync.ts';
import { SEED_FUN_FACTS, SEED_PUBLISHED_WORKS } from '../src/data/seedCatalog.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
function getStorePath(): string {
  const override = String(process.env.AHU_STORE_PATH || '').trim();
  if (override) return path.resolve(override);
  if (process.env.VERCEL) return '/tmp/ahu-state.json';
  return path.join(DATA_DIR, 'ahu-state.json');
}

let inMemorySigningSecret: string | null = null;

function getSigningSecret(): string {
  const envSecret = String(process.env.SESSION_SECRET || '').trim();
  if (envSecret.length >= 16) return envSecret;
  if (inMemorySigningSecret) return inMemorySigningSecret;

  const secretFile = path.join(os.tmpdir(), '.ahu-session-secret');
  try {
    if (fs.existsSync(secretFile)) {
      const saved = fs.readFileSync(secretFile, 'utf8').trim();
      if (saved.length >= 32) {
        inMemorySigningSecret = saved;
        return saved;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(secretFile, generated, { mode: 0o600 });
    inMemorySigningSecret = generated;
    return generated;
  } catch {
    inMemorySigningSecret = crypto.randomBytes(32).toString('hex');
    return inMemorySigningSecret;
  }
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
  track?: MemberTrack;
  location?: string;
  state?: string;
  country?: string;
  goalHours?: number;
  signupSource?:
    | 'tab3_roster'
    | 'officer_roster'
    | 'volunteer_signup'
    | 'google_form'
    | 'chapter_application'
    | 'event_rsvp'
    | 'self_registered'
    | 'google';
  authProvider: 'email_password' | 'email_code' | 'google';
  createdAtIso: string;
  lastLoginAtIso: string;
  adminEditedAtIso?: string;
  eventReminderOptIn?: boolean;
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
  sponsors?: Record<string, SponsorRecord>;
  auditLogs: OfficerAuditLog[];
  gameScores: StoredGameScore[];
  visitors: Record<string, StoredVisitorRecord>;
  dailyViews: Record<string, StoredDailyViews>;
  joinOverrides?: Record<string, AdminJoinOverride>;
  syncedFormResponses?: Record<string, GoogleFormResponseRecord>;
  googleFormConfig?: {
    formId: string;
    formTitle: string;
    viewUrl: string;
    lastSyncedAtIso: string;
  };
  lastBiweeklyReportSentIso: string;
}

function getDefaultRosterWithEnv(): OfficerAccountConfig[] {
  return DEFAULT_OFFICER_ROSTER.map((entry) => ({
    ...entry,
    emails: [...entry.emails],
  }));
}

function isValidEmailAddress(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function findUserInStateByEmail(
  users: Record<string, StoredAuthUser>,
  rawEmail: string
): StoredAuthUser | null {
  const normOfficer = normalizeOfficerEmail(rawEmail);
  const normMember = normalizeMemberEmail(rawEmail);
  if (!normOfficer && !normMember) return null;
  for (const user of Object.values(users)) {
    const primaryO = normalizeOfficerEmail(user.email);
    const primaryM = normalizeMemberEmail(user.email);
    if (
      (normOfficer && primaryO === normOfficer) ||
      (normMember && primaryM === normMember)
    ) {
      return user;
    }
    const alts = user.altEmails || [];
    if (
      alts.some((alt) => {
        const altO = normalizeOfficerEmail(alt);
        const altM = normalizeMemberEmail(alt);
        return (normOfficer && altO === normOfficer) || (normMember && altM === normMember);
      })
    ) {
      return user;
    }
  }
  return null;
}

export function seedPreRegisteredAccounts(state: ServerStoreState): boolean {
  let changed = false;
  const nowIso = new Date().toISOString();

  PRE_REGISTERED_MEMBERS.forEach((entry, index) => {
    const cleanEmail = normalizeMemberEmail(entry.email);
    if (!isValidEmailAddress(cleanEmail)) {
      return;
    }
    const altEmails = (entry.altEmails || [])
      .map(normalizeMemberEmail)
      .filter((e) => e && e !== cleanEmail);
    const existing =
      findUserInStateByEmail(state.users, cleanEmail) ||
      altEmails.map((alt) => findUserInStateByEmail(state.users, alt)).find(Boolean) ||
      null;
    const memberNumber = entry.memberNumber ?? index + 1;

    if (existing) {
      let rowChanged = false;
      if (!existing.preRegistered) {
        existing.preRegistered = true;
        rowChanged = true;
      }
      if (!existing.memberNumber) {
        existing.memberNumber = memberNumber;
        rowChanged = true;
      }
      if (altEmails.length > 0) {
        const mergedAlts = Array.from(
          new Set([...(existing.altEmails || []).map(normalizeMemberEmail), ...altEmails])
        ).filter(Boolean);
        if (mergedAlts.length !== (existing.altEmails || []).length) {
          existing.altEmails = mergedAlts;
          rowChanged = true;
        }
      }
      if (!existing.location && entry.location && entry.location !== 'Not listed') {
        existing.location = entry.location;
        existing.state = entry.state || existing.state;
        existing.country = entry.country || existing.country;
        rowChanged = true;
      }
      if (
        entry.fullName &&
        (!existing.displayName ||
          existing.displayName.startsWith('Member (') ||
          existing.displayName === existing.email.split('@')[0] ||
          (entry.id === 'pre_off_nick_desai' &&
            existing.displayName === 'Executive Board Director / Legal Spokesman'))
      ) {
        existing.displayName = entry.fullName;
        rowChanged = true;
      }
      if (!existing.signupSource) {
        existing.signupSource = entry.id.startsWith('pre_off_') ? 'officer_roster' : 'tab3_roster';
        rowChanged = true;
      } else if (
        entry.id === 'pre_mem_alexandra_dunlap' &&
        existing.signupSource === 'officer_roster'
      ) {
        existing.signupSource = 'tab3_roster';
        rowChanged = true;
      }
      if (rowChanged) {
        state.users[existing.id] = existing;
        changed = true;
      }
      return;
    }

    const seededId = `pre_${entry.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    state.users[seededId] = {
      id: seededId,
      email: cleanEmail,
      altEmails,
      displayName: entry.fullName || cleanEmail.split('@')[0] || 'Heart Member',
      emailVerified: true,
      preRegistered: true,
      memberNumber,
      track: 'Community Outreach',
      location: entry.location && entry.location !== 'Not listed' ? entry.location : '',
      state: entry.state || '',
      country: entry.country || '',
      goalHours: 40,
      signupSource: entry.id.startsWith('pre_off_') ? 'officer_roster' : 'tab3_roster',
      authProvider: 'email_password',
      createdAtIso: nowIso,
      lastLoginAtIso: '',
    };
    changed = true;
  });

  // Also ensure every email in officerRoster has an account entry
  for (const officer of state.officerRoster) {
    const primaryEmail = normalizeOfficerEmail(officer.emails[0]);
    if (!isValidEmailAddress(primaryEmail)) continue;
    const altEmails = officer.emails
      .slice(1)
      .map(normalizeOfficerEmail)
      .filter((e) => isValidEmailAddress(e) && e !== primaryEmail);

    const existing =
      findUserInStateByEmail(state.users, primaryEmail) ||
      altEmails.map((alt) => findUserInStateByEmail(state.users, alt)).find(Boolean) ||
      null;

    if (existing) {
      const normalizedPrimary = normalizeOfficerEmail(existing.email);
      const exactAlts = Array.from(
        new Set(
          officer.emails
            .map(normalizeOfficerEmail)
            .filter((e) => isValidEmailAddress(e) && e !== normalizedPrimary)
        )
      );
      const existingAlts = existing.altEmails || [];
      const sameLength = existingAlts.length === exactAlts.length;
      const sameItems = sameLength && existingAlts.every((e, i) => e === exactAlts[i]);
      if (!sameItems) {
        existing.altEmails = exactAlts;
        state.users[existing.id] = existing;
        changed = true;
      }
      continue;
    }

    const seededId = `off_${officer.id}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    state.users[seededId] = {
      id: seededId,
      email: primaryEmail,
      altEmails,
      displayName: officer.name,
      emailVerified: true,
      preRegistered: true,
      track: 'Community Outreach',
      goalHours: 40,
      signupSource: 'officer_roster',
      authProvider: 'email_password',
      createdAtIso: nowIso,
      lastLoginAtIso: '',
    };
    changed = true;
  }

  return changed;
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

  const state: ServerStoreState = {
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
    sponsors: {},
    auditLogs: [],
    gameScores: [],
    visitors: {},
    dailyViews: {},
    joinOverrides: {},
    syncedFormResponses: {},
    googleFormConfig: {
      formId: DEFAULT_GOOGLE_FORM_ID,
      formTitle: 'All Hearts United Official Volunteer & Research Sign-Up Form',
      viewUrl: DEFAULT_GOOGLE_FORM_VIEW_URL,
      lastSyncedAtIso: '',
    },
    lastBiweeklyReportSentIso: '',
  };
  seedPreRegisteredAccounts(state);
  return state;
}

let cachedState: ServerStoreState | null = null;

const LEGACY_REMOVED_OFFICER_EMAILS = new Set([
  'allheartsunited_official@gmail.com',
  'vini.sutariya@student.allenisd.org',
  'yuvi.kharadi@allheartsunited.org',
]);

function migrateOfficerRoster(
  existingRoster: OfficerAccountConfig[] | undefined,
  baseRoster: OfficerAccountConfig[]
): OfficerAccountConfig[] {
  if (!Array.isArray(existingRoster) || existingRoster.length === 0) {
    return baseRoster;
  }
  const baseById = new Map(baseRoster.map((e) => [e.id, e]));
  const migrated = existingRoster.map((entry) => {
    const cleanedEmails = Array.from(
      new Set(
        (entry.emails || [])
          .map(normalizeOfficerEmail)
          .filter((e) => isValidEmailAddress(e) && !LEGACY_REMOVED_OFFICER_EMAILS.has(e))
      )
    );
    const baseEntry = baseById.get(entry.id);
    if (entry.id === 'officer_yuvi') {
      return {
        ...entry,
        emails: cleanedEmails.length > 0 ? cleanedEmails : ['yuvrajkharadi10@gmail.com'],
      };
    }
    if (entry.id === 'officer_vini') {
      const next =
        cleanedEmails.length > 0 ? cleanedEmails : ['viniha1.sutariya@gmail.com'];
      if (!next.includes('viniha1.sutariya@gmail.com')) {
        next.unshift('viniha1.sutariya@gmail.com');
      }
      return { ...entry, emails: next };
    }
    if (entry.id === 'officer_rithvik') {
      return {
        ...entry,
        roleTitle: 'Vice President',
        accessRole: 'vice_president' as OfficerRole,
        emails:
          cleanedEmails.length > 0 ? cleanedEmails : ['rithvik.shabari09@gmail.com'],
      };
    }
    if (entry.id === 'officer_nick') {
      const next = cleanedEmails.includes('nickdesail@gmail.com')
        ? cleanedEmails
        : ['nickdesail@gmail.com', ...cleanedEmails];
      return {
        ...entry,
        name: 'Kaushik Desai',
        roleTitle: 'Main Executive Board Director & Legal Spokesman',
        accessRole: 'executive_admin' as OfficerRole,
        emails: next,
      };
    }
    if (entry.id === 'officer_pari') {
      return {
        ...entry,
        emails:
          cleanedEmails.length > 0
            ? cleanedEmails
            : [...(baseEntry?.emails || ['pari.desaii18@gmail.com', 'allheartsunited.official@gmail.com'])],
      };
    }
    return {
      ...entry,
      emails: cleanedEmails.length > 0 ? cleanedEmails : [...(baseEntry?.emails || [])],
    };
  });

  if (!migrated.some((e) => e.id === 'officer_nick')) {
    const nickDefault = baseRoster.find((e) => e.id === 'officer_nick');
    if (nickDefault) {
      const pariIdx = migrated.findIndex((e) => e.id === 'officer_pari');
      if (pariIdx >= 0) {
        migrated.splice(pariIdx + 1, 0, { ...nickDefault, emails: [...nickDefault.emails] });
      } else {
        migrated.unshift({ ...nickDefault, emails: [...nickDefault.emails] });
      }
    }
  }
  return migrated;
}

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
        officerRoster: migrateOfficerRoster(parsed.officerRoster, base.officerRoster),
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
        sponsors: parsed.sponsors || {},
        auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
        gameScores: Array.isArray(parsed.gameScores) ? parsed.gameScores : [],
        visitors: parsed.visitors || {},
        dailyViews: parsed.dailyViews || {},
        joinOverrides: parsed.joinOverrides || {},
        syncedFormResponses: parsed.syncedFormResponses || {},
        googleFormConfig: parsed.googleFormConfig || base.googleFormConfig,
        lastBiweeklyReportSentIso: parsed.lastBiweeklyReportSentIso || '',
      };
      const seededChanged = seedPreRegisteredAccounts(cachedState);
      const purgedChanged = !isNodeTestRuntime()
        ? purgeSyntheticTestVolunteersFromState(cachedState)
        : false;
      if (seededChanged || purgedChanged) {
        saveState(cachedState);
      }
      return cachedState;
    }
  } catch (err) {
    console.warn('Unable to load server store, starting fresh:', err);
  }
  cachedState = createInitialState();
  return cachedState;
}

export function purgeSyntheticTestVolunteersFromState(state: ServerStoreState): boolean {
  let changed = false;

  for (const [id, user] of Object.entries(state.users || {})) {
    if (
      !user.preRegistered &&
      resolveOfficerRole(user.email, state.officerRoster) === 'member' &&
      isSyntheticTestVolunteerRecord(user)
    ) {
      delete state.users[id];
      changed = true;
    }
  }
  for (const [id, sub] of Object.entries(state.submissions || {})) {
    if (isSyntheticTestVolunteerRecord(sub)) {
      delete state.submissions[id];
      changed = true;
    }
  }
  for (const [id, sugg] of Object.entries(state.suggestions || {})) {
    if (isSyntheticTestVolunteerRecord(sugg)) {
      delete state.suggestions[id];
      changed = true;
    }
  }
  for (const [id, rsvp] of Object.entries(state.eventRsvps || {})) {
    if (isSyntheticTestVolunteerRecord({ email: rsvp.memberEmail, displayName: rsvp.memberName })) {
      delete state.eventRsvps[id];
      changed = true;
    }
  }
  if (state.syncedFormResponses) {
    for (const [id, resp] of Object.entries(state.syncedFormResponses)) {
      if (isSyntheticTestVolunteerRecord(resp)) {
        delete state.syncedFormResponses[id];
        changed = true;
      }
    }
  }
  if (state.joinOverrides) {
    for (const [id, ov] of Object.entries(state.joinOverrides)) {
      if (isSyntheticTestVolunteerRecord({ displayName: ov.displayName })) {
        delete state.joinOverrides[id];
        changed = true;
      }
    }
  }

  return changed;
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
    const finalEmails = cleaned.length > 0 ? cleaned : officer.emails;
    const matchedUser =
      finalEmails.map((em) => findUserInStateByEmail(state.users, em)).find(Boolean) ||
      officer.emails.map((em) => findUserInStateByEmail(state.users, em)).find(Boolean) ||
      null;
    if (matchedUser) {
      matchedUser.email = finalEmails[0];
      matchedUser.altEmails = finalEmails.slice(1);
      state.users[matchedUser.id] = matchedUser;
    }
    return {
      ...officer,
      emails: finalEmails,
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
    exp: nowSec + 365 * 24 * 3600,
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
  const state = ensureLoaded();
  return findUserInStateByEmail(state.users, email);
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
  track?: MemberTrack;
  location?: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string; isNewAccount: boolean }
  | { ok: false; status: number; error: string; requiresOfficerVerification?: boolean } {
  const normalized = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!isValidEmailAddress(normalized)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!isNodeTestRuntime() && isSyntheticTestEmail(normalized)) {
    return { ok: false, status: 400, error: TEST_VOLUNTEER_REJECT_MESSAGE };
  }
  if (!params.password || params.password.length < 6) {
    return { ok: false, status: 400, error: 'Password must be at least 6 characters long.' };
  }

  const state = ensureLoaded();
  const existing = findUserInStateByEmail(state.users, normalized);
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
        isNewAccount: false,
      };
    }
    return {
      ok: false,
      status: 409,
      error:
        'An account with this email already has a password and it did not match. Enter your saved password or switch to "Set / Reset Password".',
    };
  }

  const preReg = findPreRegisteredMember(normalized);
  const officerEntry = resolveOfficerAccount(normalized, state.officerRoster);
  const parsedLoc = parseLocationString(params.location || '');
  if (!existing && !preReg && !officerEntry && !parsedLoc.valid) {
    return {
      ok: false,
      status: 400,
      error:
        'Please enter your City, State, and Country (e.g. Dallas, TX, United States) to create a new member account.',
    };
  }

  const nowIso = new Date().toISOString();
  const resolvedName =
    String(params.displayName || '').trim().slice(0, 80) ||
    existing?.displayName ||
    preReg?.fullName ||
    officerEntry?.name ||
    normalized.split('@')[0] ||
    'Heart Member';

  const resolvedLocation =
    (parsedLoc.valid ? parsedLoc.formatted : '') ||
    existing?.location ||
    (preReg?.location && preReg.location !== 'Not listed' ? preReg.location : '');

  const id = existing?.id || `usr_${crypto.randomBytes(8).toString('hex')}`;
  const stored: StoredAuthUser = {
    id,
    email: preReg ? normalizeOfficerEmail(preReg.email) : existing?.email || normalized,
    altEmails: preReg?.altEmails?.map(normalizeOfficerEmail) || existing?.altEmails,
    displayName: resolvedName,
    passwordHash: hashPassword(params.password),
    emailVerified: true,
    preRegistered: Boolean(preReg || existing?.preRegistered),
    memberNumber: preReg?.memberNumber || existing?.memberNumber,
    track: params.track || existing?.track || 'Community Outreach',
    location: resolvedLocation,
    state: parsedLoc.valid ? parsedLoc.state : existing?.state || preReg?.state || '',
    country: parsedLoc.valid ? parsedLoc.country : existing?.country || preReg?.country || '',
    goalHours: existing?.goalHours || 40,
    signupSource: existing?.signupSource || (preReg ? 'tab3_roster' : 'self_registered'),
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
    isNewAccount: !existing,
  };
}

export function setMemberPasswordUser(params: {
  email: string;
  password: string;
  displayName?: string;
  verificationCode?: string;
  location?: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string }
  | { ok: false; status: number; error: string } {
  const normalized = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!isValidEmailAddress(normalized)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (!isNodeTestRuntime() && isSyntheticTestEmail(normalized)) {
    return { ok: false, status: 400, error: TEST_VOLUNTEER_REJECT_MESSAGE };
  }
  if (!params.password || params.password.length < 6) {
    return { ok: false, status: 400, error: 'New password must be at least 6 characters long.' };
  }

  const state = ensureLoaded();
  const existing = findUserInStateByEmail(state.users, normalized);
  const preReg = findPreRegisteredMember(normalized);
  const officerEntry = resolveOfficerAccount(normalized, state.officerRoster);
  const resolvedRole = resolveOfficerRole(existing?.email || normalized, state.officerRoster);
  const parsedLoc = parseLocationString(params.location || '');

  if (!existing && !preReg && !officerEntry && !parsedLoc.valid) {
    return {
      ok: false,
      status: 400,
      error:
        'Please enter your City, State, and Country (e.g. Dallas, TX, United States) to create a new member account.',
    };
  }

  // Protect already-activated officer accounts from unauthenticated password overwrite unless verified
  if (existing?.passwordHash && resolvedRole !== 'member') {
    const hasValidCode =
      Boolean(params.verificationCode) &&
      consumeEmailVerificationCode(normalized, String(params.verificationCode));
    const matchesExisting = verifyPassword(params.password, existing.passwordHash);
    if (!hasValidCode && !matchesExisting) {
      return {
        ok: false,
        status: 403,
        error:
          'This officer account already has a saved password. Enter your saved password on Sign In, use a 6-digit email verification code, or ask Pari or the Executive Board Director to reset password access in the Executive Portal.',
      };
    }
  }

  const nowIso = new Date().toISOString();
  const id = existing?.id || `usr_${crypto.randomBytes(8).toString('hex')}`;
  const resolvedName =
    String(params.displayName || '').trim().slice(0, 80) ||
    existing?.displayName ||
    preReg?.fullName ||
    officerEntry?.name ||
    normalized.split('@')[0] ||
    'Heart Member';

  const stored: StoredAuthUser = {
    id,
    email: preReg ? normalizeOfficerEmail(preReg.email) : existing?.email || normalized,
    altEmails: preReg?.altEmails?.map(normalizeOfficerEmail) || existing?.altEmails,
    displayName: resolvedName,
    passwordHash: hashPassword(params.password),
    emailVerified: true,
    preRegistered: Boolean(preReg || existing?.preRegistered),
    memberNumber: preReg?.memberNumber || existing?.memberNumber,
    track: existing?.track || 'Community Outreach',
    location:
      (parsedLoc.valid ? parsedLoc.formatted : '') ||
      existing?.location ||
      (preReg?.location && preReg.location !== 'Not listed' ? preReg.location : ''),
    state: (parsedLoc.valid ? parsedLoc.state : '') || existing?.state || preReg?.state || '',
    country: (parsedLoc.valid ? parsedLoc.country : '') || existing?.country || preReg?.country || '',
    goalHours: existing?.goalHours || 40,
    signupSource: existing?.signupSource || (preReg ? 'tab3_roster' : 'self_registered'),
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

export function ensureMemberAccountFromSignup(params: {
  email: string;
  fullName?: string;
  location?: string;
  source?: StoredAuthUser['signupSource'];
  eventReminderOptIn?: boolean;
}): StoredAuthUser | null {
  const normalized = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!isValidEmailAddress(normalized)) return null;
  if (
    !isNodeTestRuntime() &&
    (isSyntheticTestEmail(normalized) ||
      isSyntheticTestVolunteerRecord({ email: normalized, fullName: params.fullName }))
  ) {
    return null;
  }

  const state = ensureLoaded();
  const existing = findUserInStateByEmail(state.users, normalized);
  const parsedLoc = parseLocationString(params.location || '');
  const nowIso = new Date().toISOString();

  const fallbackLocation = !parsedLoc.valid ? String(params.location || '').trim().slice(0, 140) : '';

  if (existing) {
    let updated = false;
    if (
      params.fullName?.trim() &&
      (!existing.displayName || existing.displayName.startsWith('Member ('))
    ) {
      existing.displayName = params.fullName.trim().slice(0, 80);
      updated = true;
    }
    if (!existing.location && (parsedLoc.valid || fallbackLocation)) {
      existing.location = parsedLoc.valid ? parsedLoc.formatted : fallbackLocation;
      existing.state = parsedLoc.valid ? parsedLoc.state : existing.state;
      existing.country = parsedLoc.valid ? parsedLoc.country : existing.country;
      updated = true;
    }
    if (typeof params.eventReminderOptIn === 'boolean' && existing.eventReminderOptIn !== params.eventReminderOptIn) {
      existing.eventReminderOptIn = params.eventReminderOptIn;
      updated = true;
    }
    if (updated) {
      state.users[existing.id] = existing;
      saveState(state);
    }
    return existing;
  }

  const preReg = findPreRegisteredMember(normalized);
  const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
  const stored: StoredAuthUser = {
    id,
    email: preReg ? normalizeOfficerEmail(preReg.email) : normalized,
    altEmails: preReg?.altEmails?.map(normalizeOfficerEmail),
    displayName:
      String(params.fullName || '').trim().slice(0, 80) ||
      preReg?.fullName ||
      normalized.split('@')[0] ||
      'Heart Member',
    emailVerified: true,
    preRegistered: Boolean(preReg),
    memberNumber: preReg?.memberNumber,
    track: 'Community Outreach',
    location: parsedLoc.valid
      ? parsedLoc.formatted
      : fallbackLocation ||
        (preReg?.location && preReg.location !== 'Not listed' ? preReg.location : ''),
    state: parsedLoc.valid ? parsedLoc.state : preReg?.state || '',
    country: parsedLoc.valid ? parsedLoc.country : preReg?.country || '',
    goalHours: 40,
    signupSource: params.source || 'volunteer_signup',
    authProvider: 'email_password',
    createdAtIso: nowIso,
    lastLoginAtIso: '',
    eventReminderOptIn: params.eventReminderOptIn ?? true,
  };
  state.users[stored.id] = stored;
  saveState(state);
  return stored;
}

export function getOrUpdateStoredMemberProfile(params: {
  uid?: string;
  email: string;
  displayName?: string;
  updates?: {
    displayName?: string;
    track?: MemberTrack;
    location?: string;
    goalHours?: number;
  };
}): ServerMemberProfileRecord {
  const state = ensureLoaded();
  const norm = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  let stored = findUserInStateByEmail(state.users, norm);
  const preReg = findPreRegisteredMember(norm);
  const nowIso = new Date().toISOString();

  const allowPersistSynthetic = isNodeTestRuntime();
  if (!stored && isValidEmailAddress(norm) && (allowPersistSynthetic || !isSyntheticTestEmail(norm))) {
    stored = {
      id: params.uid || `usr_${crypto.randomBytes(8).toString('hex')}`,
      email: norm,
      altEmails: preReg?.altEmails?.map(normalizeOfficerEmail),
      displayName:
        String(params.displayName || '').trim().slice(0, 80) ||
        preReg?.fullName ||
        norm.split('@')[0] ||
        'Heart Member',
      emailVerified: true,
      preRegistered: Boolean(preReg),
      memberNumber: preReg?.memberNumber,
      track: 'Community Outreach',
      location: preReg?.location && preReg.location !== 'Not listed' ? preReg.location : '',
      state: preReg?.state || '',
      country: preReg?.country || '',
      goalHours: 40,
      signupSource: preReg ? 'tab3_roster' : 'self_registered',
      authProvider: 'email_password',
      createdAtIso: nowIso,
      lastLoginAtIso: nowIso,
    };
    state.users[stored.id] = stored;
    saveState(state);
  }

  if (stored && params.updates) {
    if (typeof params.updates.displayName === 'string' && params.updates.displayName.trim()) {
      stored.displayName = params.updates.displayName.trim().slice(0, 80);
    }
    if (params.updates.track) {
      stored.track = params.updates.track;
    }
    if (typeof params.updates.location === 'string') {
      const parsed = parseLocationString(params.updates.location);
      stored.location = parsed.valid
        ? parsed.formatted
        : params.updates.location.trim().slice(0, 140);
      stored.state = parsed.valid ? parsed.state : '';
      stored.country = parsed.valid ? parsed.country : '';
    }
    if (
      typeof params.updates.goalHours === 'number' &&
      Number.isFinite(params.updates.goalHours)
    ) {
      stored.goalHours = Math.max(1, Math.min(500, Math.round(params.updates.goalHours)));
    }
    state.users[stored.id] = stored;
    saveState(state);
  }

  const targetEmail = stored?.email || norm;
  const totalHours = Object.values(state.submissions)
    .filter(
      (s) =>
        s.status === 'verified' &&
        (normalizeOfficerEmail(s.memberEmail || s.submitterEmail) ===
          normalizeOfficerEmail(targetEmail) ||
          s.uid === (stored?.id || params.uid))
    )
    .reduce((acc, s) => acc + (Number(s.hours) || 0), 0);

  return {
    uid: stored?.id || params.uid || 'guest',
    email: targetEmail,
    displayName:
      stored?.displayName ||
      params.displayName ||
      preReg?.fullName ||
      'Heart Member',
    track: stored?.track || 'Community Outreach',
    location: stored?.location || (preReg?.location !== 'Not listed' ? preReg?.location || '' : ''),
    state: stored?.state || preReg?.state || '',
    country: stored?.country || preReg?.country || '',
    goalHours: stored?.goalHours || 40,
    totalHours: Math.round(totalHours * 100) / 100,
    createdAt: stored?.createdAtIso || nowIso,
    updatedAt: stored?.lastLoginAtIso || stored?.createdAtIso || nowIso,
  };
}

export function syncMemberJoinToServerStore(params: {
  email: string;
  displayName?: string;
  location?: string;
  joinedDate?: string;
  joinedAtIso?: string;
  signupSource?: StoredAuthUser['signupSource'];
  explicitOverride?: boolean;
}): { ok: boolean; error?: string; entry?: AdminMemberAccountEntry } {
  const normalized = normalizeMemberEmail(params.email) || normalizeOfficerEmail(params.email);
  if (!isValidEmailAddress(normalized)) {
    return { ok: false, error: 'Please enter a valid email address.' };
  }
  if (
    !isNodeTestRuntime() &&
    (isSyntheticTestEmail(normalized) ||
      isSyntheticTestVolunteerRecord({ email: normalized, displayName: params.displayName }))
  ) {
    return { ok: false, error: TEST_VOLUNTEER_REJECT_MESSAGE };
  }
  const preReg = findPreRegisteredMember(normalized);
  if (preReg) {
    return {
      ok: false,
      error: 'This email is already in the pre-loaded Tab 3 spreadsheet roster.',
    };
  }
  const state = ensureLoaded();
  const role = resolveOfficerRole(normalized, state.officerRoster);
  if (role !== 'member') {
    return {
      ok: false,
      error: 'Officer accounts are listed in the Officer Directory rather than New Members.',
    };
  }

  const trimmedDate = String(params.joinedDate || '').trim();
  const explicitDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)
    ? `${trimmedDate}T12:00:00.000Z`
    : '';
  const incomingIso =
    explicitDate ||
    (/^\d{4}-\d{2}-\d{2}/.test(String(params.joinedAtIso || '').trim())
      ? String(params.joinedAtIso).trim().slice(0, 40)
      : '') ||
    new Date().toISOString();

  const parsedLoc = parseLocationString(params.location || '');
  const cleanLoc = parsedLoc.valid
    ? parsedLoc.formatted
    : String(params.location || '').trim().slice(0, 140);
  const cleanName = String(params.displayName || '').trim().slice(0, 80);

  const existing = findUserInStateByEmail(state.users, normalized);
  let target: StoredAuthUser;

  if (existing) {
    let changed = false;
    if (
      cleanName &&
      cleanName !== 'Community Member' &&
      cleanName !== 'Heart Member' &&
      (params.explicitOverride ||
        !existing.displayName ||
        existing.displayName.startsWith('Member (') ||
        existing.displayName === existing.email.split('@')[0] ||
        existing.displayName === 'Community Member' ||
        existing.displayName === 'Heart Member')
    ) {
      existing.displayName = cleanName;
      changed = true;
    }
    if (cleanLoc && (params.explicitOverride || !existing.location)) {
      existing.location = cleanLoc;
      existing.state = parsedLoc.valid ? parsedLoc.state : existing.state || '';
      existing.country = parsedLoc.valid ? parsedLoc.country : existing.country || '';
      changed = true;
    }
    const existingMs = existing.createdAtIso ? Date.parse(existing.createdAtIso) : NaN;
    const incomingMs = Date.parse(incomingIso);
    if (
      (params.explicitOverride && explicitDate) ||
      !existing.createdAtIso ||
      (Number.isFinite(incomingMs) && (!Number.isFinite(existingMs) || incomingMs < existingMs))
    ) {
      existing.createdAtIso = incomingIso;
      changed = true;
    }
    if (changed) {
      state.users[existing.id] = existing;
      saveState(state);
    }
    target = existing;
  } else {
    const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
    target = {
      id,
      email: normalized,
      displayName: cleanName || normalized.split('@')[0] || 'Community Member',
      emailVerified: true,
      preRegistered: false,
      track: 'Community Outreach',
      location: cleanLoc,
      state: parsedLoc.valid ? parsedLoc.state : '',
      country: parsedLoc.valid ? parsedLoc.country : '',
      goalHours: 40,
      signupSource: params.signupSource || 'self_registered',
      authProvider: 'email_password',
      createdAtIso: incomingIso,
      lastLoginAtIso: '',
    };
    state.users[target.id] = target;
    saveState(state);
  }

  return {
    ok: true,
    entry: {
      id: target.id,
      email: target.email,
      altEmails: target.altEmails || [],
      displayName: target.displayName,
      role: resolveOfficerRole(target.email, state.officerRoster),
      preRegistered: false,
      memberNumber: target.memberNumber,
      hasPasswordSet: Boolean(target.passwordHash),
      signupSource: target.signupSource || 'self_registered',
      location: target.location || '',
      createdAtIso: target.createdAtIso || '',
      lastLoginAtIso: target.lastLoginAtIso || '',
    },
  };
}

export function getAdminMemberAccountsSummary(searchQuery = ''): {
  summary: AdminMemberAccountsSummary;
  accounts: AdminMemberAccountEntry[];
} {
  const state = ensureLoaded();
  seedPreRegisteredAccounts(state);
  const allUsers = Object.values(state.users).filter(
    (u) =>
      isNodeTestRuntime() ||
      u.preRegistered ||
      resolveOfficerRole(u.email, state.officerRoster) !== 'member' ||
      !isSyntheticTestVolunteerRecord(u)
  );

  const tab3ValidEmails = PRE_REGISTERED_MEMBERS.map((m) => normalizeMemberEmail(m.email)).filter(
    isValidEmailAddress
  );
  const missingTab3EmailsCount = tab3ValidEmails.filter(
    (email) => !findUserInStateByEmail(state.users, email)
  ).length;

  const accountsAll: AdminMemberAccountEntry[] = allUsers.map((u) => ({
    id: u.id,
    email: u.email,
    altEmails: u.altEmails || [],
    displayName: u.displayName,
    role: resolveOfficerRole(u.email, state.officerRoster),
    preRegistered: Boolean(u.preRegistered),
    memberNumber: u.memberNumber,
    hasPasswordSet: Boolean(u.passwordHash),
    signupSource: u.signupSource || (u.preRegistered ? 'tab3_roster' : 'self_registered'),
    location: u.location || '',
    track: u.track || 'Community Outreach',
    goalHours: u.goalHours || 40,
    createdAtIso: u.createdAtIso || '',
    lastLoginAtIso: u.lastLoginAtIso || '',
    adminEditedAtIso: u.adminEditedAtIso || '',
  }));

  const summary: AdminMemberAccountsSummary = {
    totalAccounts: accountsAll.length,
    tab3SeededCount: accountsAll.filter((a) => a.preRegistered).length,
    passwordActivatedCount: accountsAll.filter((a) => a.hasPasswordSet).length,
    awaitingPasswordSetupCount: accountsAll.filter((a) => !a.hasPasswordSet).length,
    officerAccountCount: accountsAll.filter((a) => a.role !== 'member').length,
    volunteerSignupCount: accountsAll.filter((a) => a.signupSource === 'volunteer_signup').length,
    missingTab3EmailsCount,
  };

  const q = searchQuery.trim().toLowerCase();
  const filtered = q
    ? accountsAll.filter(
        (a) =>
          a.email.toLowerCase().includes(q) ||
          a.displayName.toLowerCase().includes(q) ||
          a.altEmails.some((alt) => alt.toLowerCase().includes(q)) ||
          a.role.toLowerCase().includes(q) ||
          a.location.toLowerCase().includes(q)
      )
    : accountsAll;

  filtered.sort((a, b) => {
    if (a.role !== 'member' && b.role === 'member') return -1;
    if (a.role === 'member' && b.role !== 'member') return 1;
    return (a.memberNumber ?? 9999) - (b.memberNumber ?? 9999) || a.email.localeCompare(b.email);
  });

  return {
    summary,
    accounts: filtered.slice(0, 2000),
  };
}

export function getNewMembersJoinedList(limit = 200): AdminMemberAccountEntry[] {
  const state = ensureLoaded();
  seedPreRegisteredAccounts(state);
  const allUsers = Object.values(state.users);

  return allUsers
    .filter(
      (u) =>
        !u.preRegistered &&
        (isNodeTestRuntime() ||
          resolveOfficerRole(u.email, state.officerRoster) !== 'member' ||
          !isSyntheticTestVolunteerRecord(u))
    )
    .map((u) => ({
      id: u.id,
      email: u.email,
      altEmails: u.altEmails || [],
      displayName: u.displayName,
      role: resolveOfficerRole(u.email, state.officerRoster),
      preRegistered: false,
      memberNumber: u.memberNumber,
      hasPasswordSet: Boolean(u.passwordHash),
      signupSource: u.signupSource || 'self_registered',
      location: u.location || '',
      track: u.track || 'Community Outreach',
      goalHours: u.goalHours || 40,
      createdAtIso: u.createdAtIso || '',
      lastLoginAtIso: u.lastLoginAtIso || '',
      adminEditedAtIso: u.adminEditedAtIso || '',
    }))
    .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''))
    .slice(0, limit);
}

export function getJoinOverridesMap(): Record<string, AdminJoinOverride> {
  const state = ensureLoaded();
  return { ...(state.joinOverrides || {}) };
}

export function getAllOfficerReachableContacts(): OfficerMemberContact[] {
  const state = ensureLoaded();
  seedPreRegisteredAccounts(state);
  const byEmail = new Map<string, OfficerMemberContact>();

  const upsertContact = (candidate: {
    id: string;
    displayName: string;
    email: string;
    altEmails?: string[];
    location?: string;
    track?: MemberTrack;
    role?: OfficerRole;
    signupSource: string;
    createdAtIso?: string;
  }) => {
    const normEmail = normalizeMemberEmail(candidate.email) || normalizeOfficerEmail(candidate.email);
    if (!isValidEmailAddress(normEmail)) return;
    if (!isNodeTestRuntime() && isSyntheticTestVolunteerRecord(candidate)) return;
    const key = normEmail.toLowerCase();
    const existing = byEmail.get(key);
    const resolvedRole = candidate.role || resolveOfficerRole(normEmail, state.officerRoster);
    const cleanName = String(candidate.displayName || '').trim().slice(0, 80);

    if (!existing) {
      byEmail.set(key, {
        id: candidate.id,
        displayName: cleanName || normEmail.split('@')[0] || 'Community Member',
        email: normEmail,
        altEmails: Array.from(new Set((candidate.altEmails || []).map((a) => a.trim()).filter(Boolean))),
        location: String(candidate.location || '').trim(),
        track: candidate.track,
        role: resolvedRole,
        signupSource: candidate.signupSource,
        createdAtIso: candidate.createdAtIso || '',
      });
      return;
    }

    byEmail.set(key, {
      ...existing,
      displayName:
        existing.displayName && existing.displayName !== 'Community Member' && !existing.displayName.includes('@')
          ? existing.displayName
          : cleanName || existing.displayName,
      altEmails: Array.from(new Set([...existing.altEmails, ...(candidate.altEmails || [])])),
      location: existing.location || String(candidate.location || '').trim(),
      track: existing.track || candidate.track,
      createdAtIso: existing.createdAtIso || candidate.createdAtIso || '',
    });
  };

  for (const u of Object.values(state.users)) {
    upsertContact({
      id: u.id,
      displayName: u.displayName,
      email: u.email,
      altEmails: u.altEmails,
      location: u.location,
      track: u.track || 'Community Outreach',
      role: resolveOfficerRole(u.email, state.officerRoster),
      signupSource: u.signupSource || (u.preRegistered ? 'tab3_roster' : 'self_registered'),
      createdAtIso: u.createdAtIso,
    });
  }

  for (const sub of Object.values(state.submissions)) {
    const email = sub.memberEmail || sub.submitterEmail || '';
    if (!email) continue;
    upsertContact({
      id: `subc_${sub.id}`,
      displayName: sub.memberName || 'Member',
      email,
      signupSource: 'submission',
      createdAtIso: sub.loggedAtIso || (sub.date ? `${sub.date}T12:00:00.000Z` : ''),
    });
  }

  for (const sug of Object.values(state.suggestions)) {
    if (!sug.authorEmail) continue;
    upsertContact({
      id: `sugc_${sug.id}`,
      displayName: sug.authorName || 'Community Member',
      email: sug.authorEmail,
      signupSource: 'suggestion',
      createdAtIso: sug.submittedAtIso || (typeof sug.createdAt === 'string' ? sug.createdAt : ''),
    });
  }

  for (const rsvp of Object.values(state.eventRsvps)) {
    if (!rsvp.memberEmail) continue;
    upsertContact({
      id: `rsvpc_${rsvp.id}`,
      displayName: rsvp.memberName || 'Event Attendee',
      email: rsvp.memberEmail,
      signupSource: 'event_rsvp',
      createdAtIso: rsvp.createdAtIso || '',
    });
  }

  return Array.from(byEmail.values()).sort((a, b) => {
    const aRecent = a.signupSource !== 'tab3_roster' ? 1 : 0;
    const bRecent = b.signupSource !== 'tab3_roster' ? 1 : 0;
    if (aRecent !== bRecent) return bRecent - aRecent;
    return (b.createdAtIso || '').localeCompare(a.createdAtIso || '') || a.displayName.localeCompare(b.displayName);
  });
}

export function adminUpdateUserRecord(
  params: AdminUpdateUserInput
): { ok: true; entry: AdminMemberAccountEntry } | { ok: false; status: number; error: string } {
  const state = ensureLoaded();
  seedPreRegisteredAccounts(state);

  const cleanName = String(params.displayName || '').trim().slice(0, 80);
  if (!cleanName) {
    return { ok: false, status: 400, error: 'Name is required when updating a user record.' };
  }

  const rawOrigEmail = String(params.originalEmail || '').trim();
  const normOrigEmail = normalizeMemberEmail(rawOrigEmail) || normalizeOfficerEmail(rawOrigEmail);
  const rawNewEmail = String(params.email || '').trim();
  const normNewEmail = normalizeMemberEmail(rawNewEmail) || normalizeOfficerEmail(rawNewEmail);

  if (rawNewEmail && !isValidEmailAddress(normNewEmail)) {
    return { ok: false, status: 400, error: 'Please enter a valid email address.' };
  }
  if (
    !isNodeTestRuntime() &&
    ((normNewEmail && isSyntheticTestEmail(normNewEmail)) ||
      isSyntheticTestVolunteerRecord({ email: normNewEmail || undefined, displayName: cleanName }))
  ) {
    return { ok: false, status: 400, error: TEST_VOLUNTEER_REJECT_MESSAGE };
  }

  let existing: StoredAuthUser | null =
    (params.id && state.users[params.id] ? state.users[params.id] : null) ||
    (normOrigEmail ? findUserInStateByEmail(state.users, normOrigEmail) : null) ||
    (normNewEmail ? findUserInStateByEmail(state.users, normNewEmail) : null);

  const trimmedDate = String(params.joinedDate || '').trim();
  const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate);
  const explicitDateIso = hasValidDate ? `${trimmedDate}T12:00:00.000Z` : '';

  const validTracks = new Set<MemberTrack>([
    'Community Outreach',
    'Cardio Research',
    'CPR & Education',
    'General Member',
  ]);
  const nextTrack =
    params.track && validTracks.has(params.track) ? params.track : undefined;

  const nextGoalHours =
    typeof params.goalHours === 'number' && Number.isFinite(params.goalHours) && params.goalHours > 0
      ? Math.max(1, Math.min(500, Math.round(params.goalHours)))
      : undefined;

  const hasLocationArg = typeof params.location === 'string';
  const rawLoc = hasLocationArg ? params.location!.trim() : '';
  const parsedLoc = rawLoc ? parseLocationString(rawLoc) : { valid: false, formatted: '', state: '', country: '' };
  const cleanLocation = rawLoc
    ? (parsedLoc.valid ? parsedLoc.formatted : rawLoc).slice(0, 140)
    : '';

  const nowIso = new Date().toISOString();

  if (existing) {
    const previousEmailNorm = normalizeOfficerEmail(existing.email);
    if (normNewEmail && normNewEmail !== previousEmailNorm) {
      const conflict = findUserInStateByEmail(state.users, normNewEmail);
      if (conflict && conflict.id !== existing.id) {
        return {
          ok: false,
          status: 409,
          error: `Another account (${conflict.displayName}) already uses ${normNewEmail}.`,
        };
      }
      const nextAlts = Array.from(
        new Set(
          [...(existing.altEmails || []), existing.email]
            .map((e) => normalizeOfficerEmail(e))
            .filter((e) => e && e !== normNewEmail)
        )
      );
      existing.altEmails = nextAlts;
      existing.email = normNewEmail;
    }

    existing.displayName = cleanName;
    if (hasLocationArg) {
      existing.location = cleanLocation;
      existing.state = parsedLoc.valid ? parsedLoc.state : '';
      existing.country = parsedLoc.valid ? parsedLoc.country : '';
    }
    if (nextTrack) {
      existing.track = nextTrack;
    }
    if (nextGoalHours !== undefined) {
      existing.goalHours = nextGoalHours;
    }
    if (explicitDateIso) {
      existing.createdAtIso = explicitDateIso;
    }
    existing.adminEditedAtIso = nowIso;
    state.users[existing.id] = existing;

    // Keep submissions and RSVPs aligned with updated name/email
    const matchEmails = new Set(
      [previousEmailNorm, normalizeOfficerEmail(existing.email), ...(existing.altEmails || [])]
        .filter(Boolean)
    );
    for (const sub of Object.values(state.submissions)) {
      const subEmail = normalizeOfficerEmail(sub.memberEmail || sub.submitterEmail);
      if (sub.uid === existing.id || (subEmail && matchEmails.has(subEmail))) {
        sub.memberName = existing.displayName;
        if (normNewEmail && subEmail === previousEmailNorm) {
          sub.submitterEmail = existing.email;
          if (sub.memberEmail) sub.memberEmail = existing.email;
        }
        state.submissions[sub.id] = sub;
      }
    }
    for (const rsvp of Object.values(state.eventRsvps)) {
      const rEmail = normalizeOfficerEmail(rsvp.memberEmail);
      if (rEmail && matchEmails.has(rEmail)) {
        rsvp.memberName = existing.displayName;
        if (normNewEmail && rEmail === previousEmailNorm) {
          rsvp.memberEmail = existing.email;
        }
        state.eventRsvps[rsvp.id] = rsvp;
      }
    }

    saveState(state);
    return {
      ok: true,
      entry: {
        id: existing.id,
        email: existing.email,
        altEmails: existing.altEmails || [],
        displayName: existing.displayName,
        role: resolveOfficerRole(existing.email, state.officerRoster),
        preRegistered: Boolean(existing.preRegistered),
        memberNumber: existing.memberNumber,
        hasPasswordSet: Boolean(existing.passwordHash),
        signupSource: existing.signupSource || (existing.preRegistered ? 'tab3_roster' : 'self_registered'),
        location: existing.location || '',
        track: existing.track || 'Community Outreach',
        goalHours: existing.goalHours || 40,
        createdAtIso: existing.createdAtIso || '',
        lastLoginAtIso: existing.lastLoginAtIso || '',
        adminEditedAtIso: existing.adminEditedAtIso,
      },
    };
  }

  if (normNewEmail && isValidEmailAddress(normNewEmail)) {
    const id = `usr_${crypto.randomBytes(8).toString('hex')}`;
    const preReg = findPreRegisteredMember(normNewEmail);
    const created: StoredAuthUser = {
      id,
      email: normNewEmail,
      displayName: cleanName,
      emailVerified: true,
      preRegistered: Boolean(preReg),
      memberNumber: preReg?.memberNumber,
      track: nextTrack || 'Community Outreach',
      location: cleanLocation,
      state: parsedLoc.valid ? parsedLoc.state : '',
      country: parsedLoc.valid ? parsedLoc.country : '',
      goalHours: nextGoalHours || 40,
      signupSource: preReg ? 'tab3_roster' : 'self_registered',
      authProvider: 'email_password',
      createdAtIso: explicitDateIso || nowIso,
      lastLoginAtIso: '',
      adminEditedAtIso: nowIso,
    };
    state.users[created.id] = created;
    saveState(state);
    return {
      ok: true,
      entry: {
        id: created.id,
        email: created.email,
        altEmails: [],
        displayName: created.displayName,
        role: resolveOfficerRole(created.email, state.officerRoster),
        preRegistered: created.preRegistered,
        memberNumber: created.memberNumber,
        hasPasswordSet: false,
        signupSource: created.signupSource || 'self_registered',
        location: created.location || '',
        track: created.track,
        goalHours: created.goalHours,
        createdAtIso: created.createdAtIso,
        lastLoginAtIso: '',
        adminEditedAtIso: created.adminEditedAtIso,
      },
    };
  }

  if (params.id && params.id.startsWith('join_')) {
    if (!state.joinOverrides) state.joinOverrides = {};
    const prevOv = state.joinOverrides[params.id];
    const override: AdminJoinOverride = {
      id: params.id,
      displayName: cleanName,
      location: hasLocationArg ? cleanLocation : prevOv?.location || '',
      createdAtIso: explicitDateIso || prevOv?.createdAtIso || '',
      adminEditedAtIso: nowIso,
    };
    state.joinOverrides[params.id] = override;
    saveState(state);
    return {
      ok: true,
      entry: {
        id: params.id,
        email: '',
        altEmails: [],
        displayName: override.displayName || cleanName,
        role: 'member',
        preRegistered: false,
        hasPasswordSet: false,
        signupSource: 'self_registered',
        location: override.location || '',
        track: nextTrack || 'Community Outreach',
        goalHours: nextGoalHours || 40,
        createdAtIso: override.createdAtIso || '',
        lastLoginAtIso: '',
        adminEditedAtIso: override.adminEditedAtIso,
      },
    };
  }

  return { ok: false, status: 400, error: 'Please provide a valid email address for this user.' };
}

export function runAdminSignInDiagnostic(params: {
  email?: string;
  action?: 'inspect' | 'ensure_account' | 'reset_password_access' | 'run_self_test';
}): AdminSignInDiagnosticResult {
  const state = ensureLoaded();
  seedPreRegisteredAccounts(state);
  const rawEmail = String(params.email || '').trim();
  const normalizedEmail =
    normalizeMemberEmail(rawEmail) || normalizeOfficerEmail(rawEmail);
  const action = params.action || 'inspect';

  let existing = normalizedEmail ? findUserInStateByEmail(state.users, normalizedEmail) : null;
  const preReg = normalizedEmail ? findPreRegisteredMember(normalizedEmail) : null;
  const officerAcc = normalizedEmail
    ? resolveOfficerAccount(normalizedEmail, state.officerRoster)
    : null;
  const resolvedRole = normalizedEmail
    ? resolveOfficerRole(normalizedEmail, state.officerRoster)
    : 'member';

  if (action === 'ensure_account' && isValidEmailAddress(normalizedEmail) && !existing) {
    existing = ensureMemberAccountFromSignup({
      email: normalizedEmail,
      fullName: preReg?.fullName || officerAcc?.name || undefined,
      location: preReg?.location,
      source: preReg ? 'tab3_roster' : 'self_registered',
    });
  } else if (action === 'reset_password_access' && existing) {
    existing.passwordHash = undefined;
    state.users[existing.id] = existing;
    saveState(state);
  }

  let selfTestSteps: AdminSignInDiagnosticStep[] | undefined;
  if (action === 'run_self_test') {
    selfTestSteps = [];
    // Step 1: Verify Tab 3 roster coverage
    const validTab3 = PRE_REGISTERED_MEMBERS.filter((m) =>
      isValidEmailAddress(normalizeMemberEmail(m.email))
    );
    const missingTab3 = validTab3.filter(
      (m) => !findUserInStateByEmail(state.users, normalizeMemberEmail(m.email))
    );
    selfTestSteps.push({
      label: 'Spreadsheet Tab 3 Pre-Registered Accounts',
      passed: missingTab3.length === 0,
      detail: `${validTab3.length - missingTab3.length}/${validTab3.length} Tab 3 emails have active database records ready.`,
    });

    // Step 2: Verify Password Hashing & Ephemeral Sign-Up -> Login -> Password Reset cycle without polluting store
    const tempPass = 'DiagHeartPass#2026';
    const hash = hashPassword(tempPass);
    const verifyOk = verifyPassword(tempPass, hash);
    const tokenOk = Boolean(
      verifySessionToken(issueSessionToken({ id: 'diag_check', email: 'diag.test@example.com' }))
    );
    selfTestSteps.push({
      label: 'Password Hashing & Session Token Signing',
      passed: verifyOk && tokenOk,
      detail: verifyOk && tokenOk
        ? 'scrypt password hashing and HMAC session signing passed.'
        : 'Password hashing or session token verification failed.',
    });

    // Step 3: Verify officer roster emails resolve without invite code blocks
    const officerChecks = [
      'nikhilvallurupalli@gmail.com',
      'yuvrajkharadi10@gmail.com',
      'viniha1.sutariya@gmail.com',
      'rithvik.shabari09@gmail.com',
      'pari.desaii18@gmail.com',
      'nickdesail@gmail.com',
    ];
    const allOfficersSeeded = officerChecks.every((e) => Boolean(findUserInStateByEmail(state.users, e)));
    selfTestSteps.push({
      label: 'Officer Direct Accounts Seeded (No Invite Code Required)',
      passed: allOfficersSeeded,
      detail: allOfficersSeeded
        ? 'All 6 officer portal leaders have seeded records ready for password setup or login.'
        : 'One or more officer accounts missing from state.',
    });
  }

  const accountEntry: AdminMemberAccountEntry | undefined = existing
    ? {
        id: existing.id,
        email: existing.email,
        altEmails: existing.altEmails || [],
        displayName: existing.displayName,
        role: resolveOfficerRole(existing.email, state.officerRoster),
        preRegistered: Boolean(existing.preRegistered),
        memberNumber: existing.memberNumber,
        hasPasswordSet: Boolean(existing.passwordHash),
        signupSource: existing.signupSource || 'tab3_roster',
        location: existing.location || '',
        lastLoginAtIso: existing.lastLoginAtIso || '',
      }
    : undefined;

  const hasPasswordSet = Boolean(existing?.passwordHash);
  const canSignUpFree = isValidEmailAddress(normalizedEmail);
  const canSetPasswordNow =
    isValidEmailAddress(normalizedEmail) && (!hasPasswordSet || resolvedRole === 'member');

  let summary = 'Enter any email above to verify account & sign-in status.';
  if (action === 'run_self_test' && selfTestSteps) {
    const passedCount = selfTestSteps.filter((s) => s.passed).length;
    summary = `Sign-in system self-test complete: ${passedCount}/${selfTestSteps.length} checks passed.`;
  } else if (action === 'reset_password_access' && existing) {
    summary = `Password reset unlocked for ${existing.email}. They can now open "Returning Member? Set / Reset Password" to choose a brand-new password.`;
  } else if (isValidEmailAddress(normalizedEmail)) {
    if (existing && hasPasswordSet) {
      summary = `Account active for ${existing.displayName} (${existing.email}). Password is set and ready for direct Email + Password sign-in.`;
    } else if (existing) {
      summary = `Account record READY for ${existing.displayName} (${existing.email})${preReg ? ` [Spreadsheet Tab 3 #${preReg.memberNumber}]` : ''}. No password set yet — they can sign in immediately via "New Member Sign Up Free" OR "Returning Member? Set / Reset Password".`;
    } else {
      summary = `${normalizedEmail} is not yet saved in accounts — they can join immediately via "New Member Sign Up Free", or click "Ensure Account Exists" below.`;
    }
  }

  return {
    checkedEmail: rawEmail,
    normalizedEmail,
    accountExists: Boolean(existing),
    isPreRegisteredTab3: Boolean(preReg || existing?.preRegistered),
    memberNumber: preReg?.memberNumber || existing?.memberNumber,
    isOfficerEmail: resolvedRole !== 'member',
    resolvedRole,
    hasPasswordSet,
    canSignUpFree,
    canSetPasswordNow,
    account: accountEntry,
    selfTestSteps,
    summary,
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
  location?: string;
}):
  | { ok: true; user: AppSessionUser; sessionToken: string }
  | { ok: false; status: number; error: string } {
  const email = normalizeOfficerEmail(params.email);
  if (!isNodeTestRuntime() && isSyntheticTestEmail(email)) {
    return { ok: false, status: 400, error: TEST_VOLUNTEER_REJECT_MESSAGE };
  }
  const state = ensureLoaded();
  const existing = findStoredUserByEmail(email);
  const preReg = findPreRegisteredMember(email);
  const officerEntry = resolveOfficerAccount(email, state.officerRoster);
  const parsedLoc = parseLocationString(params.location || '');

  if (!existing && !preReg && !officerEntry && !parsedLoc.valid) {
    return {
      ok: false,
      status: 400,
      error:
        'Please enter your City, State, and Country (e.g. Dallas, TX, United States) to complete your new member sign-up.',
    };
  }

  if (!consumeEmailVerificationCode(email, params.code)) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired 6-digit verification code. Please request a fresh code.',
    };
  }

  const nowIso = new Date().toISOString();

  if (existing) {
    existing.emailVerified = true;
    existing.lastLoginAtIso = nowIso;
    if (params.displayName?.trim() && !existing.displayName) {
      existing.displayName = params.displayName.trim().slice(0, 80);
    }
    if (!existing.location && parsedLoc.valid) {
      existing.location = parsedLoc.formatted;
      existing.state = parsedLoc.state;
      existing.country = parsedLoc.country;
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
    location:
      (parsedLoc.valid ? parsedLoc.formatted : '') ||
      (preReg?.location && preReg.location !== 'Not listed' ? preReg.location : ''),
    state: (parsedLoc.valid ? parsedLoc.state : '') || preReg?.state || '',
    country: (parsedLoc.valid ? parsedLoc.country : '') || preReg?.country || '',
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
  if (!isNodeTestRuntime() && isSyntheticTestVolunteerRecord(log)) {
    return { ...log };
  }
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
  summary?: string;
  memberName?: string;
  memberEmail?: string;
  reason?: string;
  source: OfficerAuditLog['source'];
}): OfficerAuditLog {
  const state = ensureLoaded();
  const record: OfficerAuditLog = {
    id: `audit_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    createdAtIso: new Date().toISOString(),
    ...entry,
    summary: entry.summary || entry.targetTitle,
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
  awardedHours?: number;
  source: OfficerAuditLog['source'];
}): { submission: HourLog; audit: OfficerAuditLog } | null {
  const state = ensureLoaded();
  const sub = state.submissions[params.submissionId];
  if (!sub) return null;

  const nowIso = new Date().toISOString();
  const cleanReason = String(params.reason || '').trim().slice(0, 500);
  const originalRequested =
    typeof sub.requestedHours === 'number' && Number.isFinite(sub.requestedHours)
      ? sub.requestedHours
      : sub.hours;

  let nextHours = sub.hours;
  if (
    params.decision === 'verified' &&
    typeof params.awardedHours === 'number' &&
    Number.isFinite(params.awardedHours) &&
    params.awardedHours >= 0 &&
    params.awardedHours <= 2000
  ) {
    nextHours = Math.round(params.awardedHours * 100) / 100;
  }

  const updated: HourLog = {
    ...sub,
    hours: nextHours,
    requestedHours: originalRequested,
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
  const hoursNote =
    Math.abs(originalRequested - updated.hours) > 0.001
      ? `Awarded ${updated.hours.toFixed(2)} hrs / Requested ${originalRequested.toFixed(2)} hrs`
      : `${updated.hours.toFixed(2)} hrs`;

  const audit = appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action,
    targetType: 'submission',
    targetId: updated.id,
    targetTitle: `${updated.opportunityTitle} (${updated.category}, ${hoursNote})`,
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
  if (!isNodeTestRuntime() && isSyntheticTestVolunteerRecord(record)) {
    return record;
  }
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

function addIsoDays(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map((n) => Number(n));
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function promoteFunFact(params: {
  fact: string;
  sourceCitation: string;
  category: string;
  suggestionId?: string;
  suggestedByName?: string;
  suggestedByEmail?: string;
  scheduleMode?: 'today' | 'next' | 'queue';
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): FunFact {
  const state = ensureLoaded();
  const nowIso = new Date().toISOString();
  const todayIso = nowIso.slice(0, 10);
  const tomorrowIso = addIsoDays(todayIso, 1);
  const mode = params.scheduleMode || 'next';

  const linkedSuggestion =
    params.suggestionId && state.suggestions[params.suggestionId]
      ? state.suggestions[params.suggestionId]
      : undefined;

  const creditName = String(
    params.suggestedByName || linkedSuggestion?.authorName || ''
  )
    .trim()
    .slice(0, 100);
  const creditEmail = String(
    params.suggestedByEmail || linkedSuggestion?.authorEmail || ''
  )
    .trim()
    .slice(0, 120);

  let targetDate = todayIso;
  if (mode === 'next') {
    targetDate = tomorrowIso;
    const futureEntries = Object.values(state.funFacts)
      .filter((f) => f.isFeatured && f.activeDate && f.activeDate >= tomorrowIso)
      .sort((a, b) => a.activeDate.localeCompare(b.activeDate));
    let nextCursor = tomorrowIso;
    for (const existing of futureEntries) {
      if (existing.activeDate === nextCursor) {
        nextCursor = addIsoDays(nextCursor, 1);
        state.funFacts[existing.id] = {
          ...existing,
          activeDate: nextCursor,
        };
      }
    }
  } else if (mode === 'queue') {
    const usedDates = new Set(
      Object.values(state.funFacts)
        .filter((f) => f.isFeatured && f.activeDate && f.activeDate >= tomorrowIso)
        .map((f) => f.activeDate)
    );
    let cursor = tomorrowIso;
    let safety = 0;
    while (usedDates.has(cursor) && safety < 365) {
      cursor = addIsoDays(cursor, 1);
      safety += 1;
    }
    targetDate = cursor;
  }

  const baseCitation = params.sourceCitation.trim().slice(0, 200);
  const finalCitation =
    creditName && !baseCitation.toLowerCase().includes(creditName.toLowerCase())
      ? `${baseCitation} · Suggested by ${creditName}`.slice(0, 240)
      : baseCitation;

  const entry: FunFact = {
    id: `fact_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    fact: params.fact.trim().slice(0, 600),
    sourceCitation: finalCitation,
    category: params.category.trim().slice(0, 80) || 'Cardiovascular Science',
    activeDate: targetDate,
    isFeatured: true,
    promotedByOfficerName: params.officerName,
    suggestedByName: creditName || undefined,
    suggestedByEmail: creditEmail || undefined,
  };
  state.funFacts[entry.id] = entry;

  if (linkedSuggestion && params.suggestionId) {
    state.suggestions[params.suggestionId] = {
      ...linkedSuggestion,
      status: 'adopted',
      reviewedByOfficerName: params.officerName,
      reviewedByOfficerEmail: normalizeOfficerEmail(params.officerEmail),
      reviewedAtIso: nowIso,
      officerNote:
        mode === 'today'
          ? 'Promoted to Live Daily Heart Fun Facts (Today)'
          : `Queued for Daily Heart Fun Facts on ${targetDate}`,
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

  const { suggestedByEmail: _hidden, ...publicEntry } = entry;
  return publicEntry;
}

export function getFunFacts(): FunFact[] {
  const state = ensureLoaded();
  return Object.values(state.funFacts)
    .map(({ suggestedByEmail: _hidden, ...pub }) => pub)
    .sort((a, b) => (a.activeDate || '').localeCompare(b.activeDate || ''));
}

export function markEventIdeaAsAdopted(params: {
  suggestionId: string;
  eventTitle: string;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
}): CommunitySuggestion | null {
  const state = ensureLoaded();
  const existing = state.suggestions[params.suggestionId];
  if (!existing) return null;
  const nowIso = new Date().toISOString();
  const updated: CommunitySuggestion = {
    ...existing,
    status: 'adopted',
    reviewedByOfficerName: params.officerName,
    reviewedByOfficerEmail: normalizeOfficerEmail(params.officerEmail),
    reviewedAtIso: nowIso,
    officerNote: `Accepted & published as official event: ${params.eventTitle.slice(0, 120)}`,
  };
  state.suggestions[updated.id] = updated;
  saveState(state);

  appendAuditLog({
    officerName: params.officerName,
    officerEmail: normalizeOfficerEmail(params.officerEmail),
    officerRole: params.officerRole,
    action: 'adopted_event_idea',
    targetType: 'suggestion',
    targetId: updated.id,
    targetTitle: `${updated.title} -> ${params.eventTitle}`.slice(0, 140),
    memberName: updated.authorName,
    memberEmail: updated.authorEmail,
    source: 'officer_portal',
  });
  return updated;
}

export function getVolunteerEventNotificationRecipients(): Array<{
  email: string;
  displayName: string;
}> {
  const state = ensureLoaded();
  const seen = new Set<string>();
  const out: Array<{ email: string; displayName: string }> = [];
  for (const user of Object.values(state.users)) {
    if (user.eventReminderOptIn === false) continue;
    const email = normalizeOfficerEmail(user.email);
    if (!isValidEmailAddress(email) || seen.has(email)) continue;
    if (!isNodeTestRuntime() && !user.preRegistered && isSyntheticTestVolunteerRecord(user)) continue;
    seen.add(email);
    out.push({
      email,
      displayName: user.displayName || email.split('@')[0] || 'Heart Volunteer',
    });
  }
  return out;
}

export function normalizeSponsorsList(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const clean = String(raw ?? '').trim().slice(0, 100);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= 30) break;
  }
  return out;
}

export function saveServerEvent(input: UpcomingEvent): UpcomingEvent {
  const state = ensureLoaded();
  const eventType: EventTypeTag =
    input.eventType === 'Competition' ? 'Competition' : 'Social Event';
  const normalized: UpcomingEvent = {
    ...input,
    eventType,
    sponsors: normalizeSponsorsList(input.sponsors),
  };
  state.events[normalized.id] = normalized;
  saveState(state);
  return normalized;
}

export function getEventById(eventId: string): UpcomingEvent | null {
  const state = ensureLoaded();
  return state.events[eventId] || null;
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
    sponsors: normalizeSponsorsList(ev.sponsors),
  }));
}

export function getServerSponsors(options?: { includeOfficerEmail?: boolean }): SponsorRecord[] {
  const state = ensureLoaded();
  const list = Object.values(state.sponsors || {}).map((sp) => {
    if (options?.includeOfficerEmail) return { ...sp };
    const { createdByOfficerEmail: _omitted, ...publicRecord } = sp;
    return publicRecord;
  });
  return list.sort((a, b) =>
    String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
  );
}

export function getSponsorById(sponsorId: string): SponsorRecord | null {
  const state = ensureLoaded();
  return (state.sponsors || {})[sponsorId] || null;
}

export function saveServerSponsor(input: SponsorRecord): SponsorRecord {
  const state = ensureLoaded();
  if (!state.sponsors) state.sponsors = {};
  const existing = state.sponsors[input.id];
  const nowIso = new Date().toISOString();
  const normalized: SponsorRecord = {
    id: input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128),
    sponsorName: String(input.sponsorName || '').trim().slice(0, 140),
    eventId: String(input.eventId || '').trim().slice(0, 128),
    eventName: String(input.eventName || 'General / All Events').trim().slice(0, 160),
    contribution: String(input.contribution || '').trim().slice(0, 800),
    createdByOfficerName: String(
      input.createdByOfficerName || existing?.createdByOfficerName || ''
    )
      .trim()
      .slice(0, 100),
    createdByOfficerEmail: String(
      input.createdByOfficerEmail || existing?.createdByOfficerEmail || ''
    )
      .trim()
      .slice(0, 120),
    createdAtIso: String(input.createdAtIso || existing?.createdAtIso || nowIso).slice(0, 40),
  };
  state.sponsors[normalized.id] = normalized;
  saveState(state);
  return normalized;
}

export function deleteServerSponsor(sponsorId: string): boolean {
  const state = ensureLoaded();
  if (!state.sponsors || !state.sponsors[sponsorId]) return false;
  delete state.sponsors[sponsorId];
  saveState(state);
  return true;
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

  if (
    !isNodeTestRuntime() &&
    (isSyntheticTestEmail(normEmail) ||
      isSyntheticTestVolunteerRecord({ email: normEmail, memberName: params.memberName }))
  ) {
    return {
      id: `rsvp_ephemeral_${Date.now()}`,
      eventId: params.eventId,
      eventTitle: params.eventTitle.trim().slice(0, 140),
      eventType: params.eventType,
      memberName: params.memberName.trim().slice(0, 80),
      memberEmail: normEmail,
      status: 'pending_confirmation',
      createdAtIso: nowIso,
      notes: params.notes?.trim().slice(0, 300) || undefined,
    };
  }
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

  const last14DaysPageViews = dailyTrend.reduce((acc, pt) => acc + pt.views, 0);

  const monthBuckets: Record<
    string,
    { views: number; visitorIds: Set<string>; signedInVisitorIds: Set<string> }
  > = {};
  for (const rec of dailyList) {
    if (!rec?.date) continue;
    const monthKey = rec.date.slice(0, 7);
    if (!monthBuckets[monthKey]) {
      monthBuckets[monthKey] = {
        views: 0,
        visitorIds: new Set<string>(),
        signedInVisitorIds: new Set<string>(),
      };
    }
    const b = monthBuckets[monthKey];
    b.views += rec.views || 0;
    for (const id of rec.visitorIds || []) b.visitorIds.add(id);
    for (const id of rec.signedInVisitorIds || []) b.signedInVisitorIds.add(id);
  }
  const monthlyTrend: AnalyticsMonthPoint[] = Object.keys(monthBuckets)
    .sort()
    .map((month) => {
      const b = monthBuckets[month];
      const uniqueCount = b.visitorIds.size;
      const signedCount = b.signedInVisitorIds.size;
      return {
        month,
        views: b.views,
        uniqueVisitors: uniqueCount,
        signedInVisitors: signedCount,
        anonymousVisitors: Math.max(0, uniqueCount - signedCount),
      };
    });

  const sortedDayKeys = dailyList
    .filter((d) => (d.views || 0) > 0 && d.date)
    .map((d) => d.date)
    .sort();
  const earliestVisitorFirstSeen = visitors
    .map((v) => v.firstSeenIso)
    .filter(Boolean)
    .sort()[0];
  const trackingSinceIso = sortedDayKeys[0] || (earliestVisitorFirstSeen ? earliestVisitorFirstSeen.slice(0, 10) : undefined);

  return {
    totalPageViews,
    last14DaysPageViews,
    totalUniqueVisitors,
    signedInUniqueVisitors: signedInVisitors.length,
    anonymousUniqueVisitors: anonymousVisitors.length,
    returningVisitorsTotal,
    returningAnonymousVisitors,
    lifetimeReturnRatePercent:
      totalUniqueVisitors > 0
        ? Math.round((returningVisitorsTotal / totalUniqueVisitors) * 100)
        : 0,
    anonymousReturnRatePercent:
      anonymousVisitors.length > 0
        ? Math.round((returningAnonymousVisitors / anonymousVisitors.length) * 100)
        : 0,
    signedInReturnRatePercent:
      signedInVisitors.length > 0
        ? Math.round((returningSignedInVisitors / signedInVisitors.length) * 100)
        : 0,
    averageVisitsPerVisitor:
      totalUniqueVisitors > 0
        ? Math.round((totalPageViews / totalUniqueVisitors) * 10) / 10
        : 0,
    activeLast7Days,
    activeLast14Days,
    totalDaysTracked: sortedDayKeys.length,
    trackingSinceIso,
    multiSessionBreakdown: {
      singleVisit,
      twoToThreeVisits,
      fourPlusVisits,
    },
    dailyTrend,
    monthlyTrend,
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
  <p style="margin:0 0 18px 0;font-size:13px;color:#5E514C;">Prepared automatically for Executive Admins (Pari Desai &amp; Kaushik Desai — Executive Board Director / Legal Spokesman).</p>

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
  instagramOptIn?: boolean;
  copyrightTermsAccepted?: boolean;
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
  if (params.category === 'PSA / Short Video Content' && !hasUrl && !hasAttachments && wordCount < 25) {
    flags.push('PSA / Short Video Content requires a video/Drive link, attachment, or full script & citation notes.');
    reasons.push('Attach your face or faceless PSA video link, captions, and audio/source credits.');
  }
  if (params.instagramOptIn && !params.copyrightTermsAccepted) {
    flags.push('Official Socials Opt-In selected without accepted Copyright & Likeness Release.');
    reasons.push('Confirm royalty-free/original audio & visuals and accept the Social Media Release Terms before posting on IG/YT/TT.');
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

export function getGoogleFormDashboardData(): {
  status: GoogleFormSyncStatus;
  responses: GoogleFormResponseRecord[];
} {
  const state = ensureLoaded();
  if (!state.syncedFormResponses) state.syncedFormResponses = {};
  const cfg = state.googleFormConfig || {
    formId: DEFAULT_GOOGLE_FORM_ID,
    formTitle: 'All Hearts United Official Volunteer & Research Sign-Up Form',
    viewUrl: DEFAULT_GOOGLE_FORM_VIEW_URL,
    lastSyncedAtIso: '',
  };

  let changed = false;
  const list = Object.values(state.syncedFormResponses)
    .filter((resp) => isNodeTestRuntime() || !isSyntheticTestVolunteerRecord(resp))
    .map((resp) => {
    const existingAcc = findUserInStateByEmail(state.users, resp.email);
    if (!existingAcc) {
      const created = ensureMemberAccountFromSignup({
        email: resp.email,
        fullName: resp.fullName,
        location: resp.location,
        source: 'google_form',
        eventReminderOptIn: true,
      });
      if (created) {
        resp.accountCreatedOrLinked = true;
        resp.accountId = created.id;
        state.syncedFormResponses![resp.id] = resp;
        changed = true;
      }
    } else if (!resp.accountCreatedOrLinked || resp.accountId !== existingAcc.id) {
      resp.accountCreatedOrLinked = true;
      resp.accountId = existingAcc.id;
      state.syncedFormResponses![resp.id] = resp;
      changed = true;
    }
    return resp;
  });

  if (changed) saveState(state);

  list.sort((a, b) => (b.submittedAtIso || '').localeCompare(a.submittedAtIso || ''));

  const status: GoogleFormSyncStatus = {
    formId: cfg.formId || DEFAULT_GOOGLE_FORM_ID,
    formTitle: cfg.formTitle || 'All Hearts United Official Volunteer & Research Sign-Up Form',
    viewUrl: cfg.viewUrl || `https://docs.google.com/forms/d/${cfg.formId || DEFAULT_GOOGLE_FORM_ID}/viewform`,
    lastSyncedAtIso: cfg.lastSyncedAtIso || '',
    totalResponses: list.length,
    usResponsesCount: list.filter((r) => r.locationScope === 'us').length,
    internationalResponsesCount: list.filter((r) => r.locationScope === 'international').length,
    accountsCreatedOrLinkedCount: list.filter((r) => r.accountCreatedOrLinked).length,
  };

  return { status, responses: list };
}

export function upsertGoogleFormResponses(params: {
  formId?: string;
  formTitle?: string;
  records: GoogleFormResponseRecord[];
}): {
  addedCount: number;
  updatedCount: number;
  accountsCreatedCount: number;
  newAccounts: Array<{
    email: string;
    fullName: string;
    location: string;
    selectedActivities: string;
    availability: string;
  }>;
  status: GoogleFormSyncStatus;
  responses: GoogleFormResponseRecord[];
} {
  const state = ensureLoaded();
  if (!state.syncedFormResponses) state.syncedFormResponses = {};

  const cleanFormId = extractGoogleFormId(params.formId) || DEFAULT_GOOGLE_FORM_ID;
  const nowIso = new Date().toISOString();
  let addedCount = 0;
  let updatedCount = 0;
  let accountsCreatedCount = 0;
  const newAccounts: Array<{
    email: string;
    fullName: string;
    location: string;
    selectedActivities: string;
    availability: string;
  }> = [];

  for (const incoming of params.records) {
    const normEmail = normalizeMemberEmail(incoming.email) || normalizeOfficerEmail(incoming.email);
    if (!isValidEmailAddress(normEmail)) continue;
    if (
      !isNodeTestRuntime() &&
      (isSyntheticTestEmail(normEmail) || isSyntheticTestVolunteerRecord(incoming))
    ) {
      continue;
    }

    const existingBefore = findUserInStateByEmail(state.users, normEmail);
    const acc = ensureMemberAccountFromSignup({
      email: normEmail,
      fullName: incoming.fullName,
      location: incoming.location,
      source: 'google_form',
      eventReminderOptIn: true,
    });
    if (!existingBefore && acc) {
      accountsCreatedCount += 1;
      newAccounts.push({
        email: normEmail,
        fullName: incoming.fullName || acc.displayName || 'Heart Volunteer',
        location: incoming.location || '',
        selectedActivities:
          Array.isArray(incoming.selectedActivities) && incoming.selectedActivities.length > 0
            ? incoming.selectedActivities.join(', ')
            : 'No Preference (All Volunteer & Research Opportunities)',
        availability: incoming.availability || 'Remote / Anytime (No Time Constraints)',
      });
    }

    const existingResponses: GoogleFormResponseRecord[] = Object.values(state.syncedFormResponses);
    const byRespId: GoogleFormResponseRecord | undefined = existingResponses.find(
      (r) => r.responseId === incoming.responseId && r.formId === cleanFormId
    );
    const byEmailSameForm: GoogleFormResponseRecord | undefined = existingResponses.find(
      (r) => r.email.toLowerCase() === normEmail && r.formId === cleanFormId
    );
    const matched: GoogleFormResponseRecord | undefined = byRespId || byEmailSameForm;

    const targetId = matched?.id || incoming.id;
    const savedRecord: GoogleFormResponseRecord = {
      ...incoming,
      id: targetId,
      formId: cleanFormId,
      email: normEmail,
      syncedAtIso: nowIso,
      accountCreatedOrLinked: Boolean(acc),
      accountId: acc?.id || matched?.accountId,
    };

    if (matched) {
      updatedCount += 1;
    } else {
      addedCount += 1;
    }
    state.syncedFormResponses[targetId] = savedRecord;
  }

  state.googleFormConfig = {
    formId: cleanFormId,
    formTitle:
      String(params.formTitle || '').trim() ||
      state.googleFormConfig?.formTitle ||
      'All Hearts United Official Volunteer & Research Sign-Up Form',
    viewUrl: `https://docs.google.com/forms/d/${cleanFormId}/viewform`,
    lastSyncedAtIso: nowIso,
  };

  saveState(state);
  const dashboard = getGoogleFormDashboardData();
  return {
    addedCount,
    updatedCount,
    accountsCreatedCount,
    newAccounts,
    status: dashboard.status,
    responses: dashboard.responses,
  };
}
