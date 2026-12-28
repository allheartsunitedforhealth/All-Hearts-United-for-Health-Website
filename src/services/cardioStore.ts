import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type {
  AdminJoinOverride,
  AdminMemberAccountEntry,
  AdminMemberAccountsSummary,
  AdminSignInDiagnosticResult,
  AdminUpdateUserInput,
  AiReviewVerdict,
  AnalyticsMonthPoint,
  AnalyticsRetentionSummary,
  AppSessionUser,
  ArcadeGameId,
  ChapterApplication,
  ChapterDirectoryEntry,
  ChapterStatus,
  CommunitySuggestion,
  CourseItem,
  EmailNotification,
  EventRsvpRecord,
  EventTypeTag,
  FunFact,
  GameScoreEntry,
  GeographicReachEntry,
  GeographicReachSummary,
  GoogleFormResponseRecord,
  GoogleFormSyncStatus,
  HourCategory,
  HourLog,
  HourLogStatus,
  MemberProfile,
  MemberTrack,
  MonthlyMemberReport,
  NotificationChannel,
  OfficerAccountConfig,
  OfficerAuditLog,
  OfficerMemberContact,
  PartnershipRequest,
  PreRegisteredMember,
  PublishedWork,
  SiteMediaItem,
  SiteStats,
  SponsorRecord,
  SuggestionCategory,
  UpcomingEvent,
  VolunteerSignup,
  VolunteerTrack,
} from '../types';
import {
  findPreRegisteredMemberByEmail,
  normalizeMemberEmail,
} from '../data/preRegisteredMembers';
import {
  fetchCurrentServerSession,
  getServerSessionToken,
  getStaticAdminMemberAccounts,
  getStaticJoinOverrides,
  getStaticNewMembersJoined,
  isNonJsonBackendFallback,
  updateStaticUserAccountRecord,
  upsertStaticMemberAccountRecord,
} from '../utils/authHelpers';
import {
  canAccessExecutiveAdmin,
  canAccessFunFactPortal,
  canAccessResearchPublishingPortal,
  canManageEventAttendance,
  canReviewSuggestions,
  canReviewVolunteerHours,
  canViewMemberDirectory,
  DEFAULT_OFFICER_ROSTER,
  isAnyOfficerRole,
  resolveOfficerRole,
} from '../utils/rbac';
import {
  ADMIN_EMAIL,
  BASELINE_HOURS_LOGGED,
  BASELINE_MEMBER_COUNT,
  buildNotificationMetadata,
  canPublishHourLogWork,
  computeGeographicReach,
  getMilestoneSummary,
  hashEmailKey,
  isFounderAdminEmail,
  isWebsitePublishOptIn,
  makeMemberJoinId,
  makeReachId,
  parseLocationString,
  resolvePublishedAuthorCredit,
  roundHours,
  sanitizeId,
} from '../utils/cardioDomain';
import {
  buildCertificateContent,
  detectNewlyReachedGoalOrMilestones,
  formatCertificateDate,
  type CertificateTemplateId,
} from '../utils/certificates';
import {
  isSyntheticTestEmail,
  isSyntheticTestName,
  isSyntheticTestVolunteerRecord,
  TEST_VOLUNTEER_REJECT_MESSAGE,
} from '../utils/testVolunteerFilter';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'AHU-Client',
  };
  const firebaseToken = await auth.currentUser?.getIdToken().catch(() => null);
  const serverToken = getServerSessionToken();
  const token = firebaseToken || serverToken;
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function fetchSiteStats(): Promise<SiteStats> {
  let overviewMembers = 0;
  let overviewHours = 0;
  try {
    const snap = await getDoc(doc(db, 'site_stats', 'overview'));
    if (snap.exists()) {
      const data = snap.data() as Partial<SiteStats>;
      overviewMembers = Number(data.memberCount) || 0;
      overviewHours = Number(data.totalHoursLogged) || 0;
    }
  } catch (error) {
    console.warn('Could not read site_stats/overview:', error);
  }

  let cloudJoinedCount = 0;
  try {
    const joinSnap = await getDocs(query(collection(db, 'member_join_events'), limit(500)));
    cloudJoinedCount = joinSnap.docs.filter((d) => {
      const row = d.data() as Partial<FirestoreMemberJoinDoc>;
      return !isSyntheticTestVolunteerRecord({ displayName: row.displayName });
    }).length;
  } catch (error) {
    console.warn('Could not read member_join_events count:', error);
  }

  return {
    memberCount: BASELINE_MEMBER_COUNT + Math.max(overviewMembers, cloudJoinedCount),
    totalHoursLogged: roundHours(BASELINE_HOURS_LOGGED + overviewHours),
  };
}

export async function fetchGeographicReach(): Promise<{
  entries: GeographicReachEntry[];
  summary: GeographicReachSummary;
}> {
  try {
    const snap = await getDocs(collection(db, 'geographic_reach'));
    const entries = snap.docs.map((d) => d.data() as GeographicReachEntry);
    return {
      entries,
      summary: computeGeographicReach({ reachEntries: entries }),
    };
  } catch (error) {
    console.warn('Error loading geographic reach:', error);
    return {
      entries: [],
      summary: computeGeographicReach({}),
    };
  }
}

async function ensureGeographicReachRecorded(
  state: string,
  country: string,
  sourceType: 'member' | 'volunteer' | 'chapter'
): Promise<void> {
  if (!country) return;
  const reachId = makeReachId(state, country);
  const reachRef = doc(db, 'geographic_reach', reachId);
  try {
    const existing = await getDoc(reachRef);
    if (!existing.exists()) {
      await setDoc(reachRef, {
        id: reachId,
        state: state.slice(0, 60),
        country: country.slice(0, 60),
        sourceType,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Could not record geographic reach entry:', err);
  }
}

export async function syncMemberSignupToFirestore(params: {
  email: string;
  displayName?: string;
  signupSource: 'self_registered' | 'volunteer_signup' | 'chapter_application' | 'google';
  location?: string;
  joinedAtIso?: string;
  track?: MemberTrack;
}): Promise<void> {
  try {
    const cleanEmail = (normalizeMemberEmail(params.email) || params.email || '')
      .trim()
      .toLowerCase();
    if (!cleanEmail.includes('@')) return;
    if (isSyntheticTestEmail(cleanEmail)) return;
    if (isSyntheticTestVolunteerRecord({ email: cleanEmail, displayName: params.displayName })) return;

    // Exclude pre-loaded Tab 3 spreadsheet members and officers from "New Members" growth table
    if (findPreRegisteredMemberByEmail(cleanEmail)) return;
    if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) return;

    const emailHash = hashEmailKey(cleanEmail);
    const joinId = makeMemberJoinId(cleanEmail);

    let rawName = String(params.displayName || '').trim();
    if (rawName.includes('@')) {
      rawName = rawName.split('@')[0].trim();
    }
    const safeDisplayName = (rawName || 'Community Member').slice(0, 80);

    const parsedLoc = parseLocationString(params.location || '');
    const locationLabel = (
      parsedLoc.valid ? parsedLoc.formatted : String(params.location || '').trim()
    ).slice(0, 140);
    const joinedAtIso = (
      params.joinedAtIso && params.joinedAtIso.length >= 10
        ? params.joinedAtIso
        : new Date().toISOString()
    ).slice(0, 40);

    let alreadyRecorded = false;
    try {
      const joinRef = doc(db, 'member_join_events', joinId);
      const existingJoin = await getDoc(joinRef);
      if (existingJoin.exists()) {
        alreadyRecorded = true;
      } else {
        await setDoc(joinRef, {
          id: joinId,
          displayName: safeDisplayName,
          signupSource: params.signupSource,
          locationLabel,
          joinedAtIso,
          createdAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn('Firestore member_join_events sync skipped:', err);
    }

    const canAdminReadVreg = Boolean(
      auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)
    );
    let shouldCreateVreg =
      !alreadyRecorded &&
      params.signupSource !== 'volunteer_signup' &&
      params.signupSource !== 'chapter_application';

    if (
      !shouldCreateVreg &&
      canAdminReadVreg &&
      params.signupSource !== 'volunteer_signup' &&
      params.signupSource !== 'chapter_application'
    ) {
      try {
        const vregSnap = await getDoc(doc(db, 'volunteer_signups', `vreg_${emailHash}`));
        if (!vregSnap.exists()) {
          shouldCreateVreg = true;
        }
      } catch {
        // ignore read error
      }
    }

    if (shouldCreateVreg) {
      try {
        const vregId = `vreg_${emailHash}`;
        const effectiveTrack = (params.track || 'Community Outreach').slice(0, 200);
        await setDoc(doc(db, 'volunteer_signups', vregId), {
          id: vregId,
          uid: auth.currentUser?.emailVerified ? auth.currentUser.uid : 'guest',
          fullName: safeDisplayName.length >= 2 ? safeDisplayName.slice(0, 100) : 'Heart Member',
          email: cleanEmail.slice(0, 120),
          location: (locationLabel.length >= 3 ? locationLabel : 'Online Member').slice(0, 140),
          state: (parsedLoc.valid ? parsedLoc.state : '').slice(0, 60),
          country: (
            parsedLoc.valid && parsedLoc.country.length >= 2 ? parsedLoc.country : 'USA'
          ).slice(0, 60),
          signupType: 'Volunteer & Research',
          trackId: effectiveTrack,
          trackTitle: effectiveTrack.length >= 2 ? effectiveTrack : 'Community Outreach',
          availability: 'Remote / Member Signup',
          experienceNotes: 'Registered via website membership sign-up',
          agreedToRules: true,
          emailRoutedTo: ADMIN_EMAIL,
          notificationStatus: 'queued',
          createdAt: serverTimestamp(),
        });
      } catch {
        // Best-effort PII intake; non-PII member_join_events still syncs cross-device
      }
    }

    if (parsedLoc.valid && parsedLoc.country) {
      await ensureGeographicReachRecorded(parsedLoc.state, parsedLoc.country, 'member');
    }
  } catch (err) {
    console.warn('Non-blocking member signup Firestore sync skipped:', err);
  }
}

function ensureMemberJoinSyncedOnce(params: {
  email: string;
  displayName?: string;
  signupSource: 'self_registered' | 'volunteer_signup' | 'chapter_application' | 'google';
  location?: string;
  joinedAtIso?: string;
  track?: MemberTrack;
}): void {
  const cleanEmail = (normalizeMemberEmail(params.email) || params.email || '')
    .trim()
    .toLowerCase();
  if (!cleanEmail.includes('@')) return;
  if (isSyntheticTestEmail(cleanEmail)) return;
  if (findPreRegisteredMemberByEmail(cleanEmail)) return;
  if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) return;

  const cacheKey = `ahu_join_synced_${hashEmailKey(cleanEmail)}`;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage?.getItem(cacheKey) === '1') {
      return;
    }
  } catch {
    // ignore sessionStorage restrictions
  }

  void syncMemberSignupToFirestore({
    ...params,
    email: cleanEmail,
  }).then(() => {
    try {
      if (typeof window !== 'undefined') {
        window.sessionStorage?.setItem(cacheKey, '1');
      }
    } catch {
      // ignore sessionStorage restrictions
    }
  });
}

export async function recordMemberJoinManually(params: {
  email: string;
  displayName?: string;
  location?: string;
  joinedDate?: string;
}): Promise<{ ok: boolean; message: string }> {
  const cleanEmail = (normalizeMemberEmail(params.email) || params.email || '')
    .trim()
    .toLowerCase();
  if (!cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (isSyntheticTestEmail(cleanEmail)) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  if (findPreRegisteredMemberByEmail(cleanEmail)) {
    throw new Error('This email is already in the pre-loaded Tab 3 spreadsheet roster.');
  }
  if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) {
    throw new Error('Officer accounts are listed in the Officer Directory rather than New Members.');
  }

  const trimmedDate = (params.joinedDate || '').trim();
  const hasExplicitDate = /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate);
  const joinedAtIso = hasExplicitDate
    ? `${trimmedDate}T12:00:00.000Z`
    : new Date().toISOString();

  await syncMemberSignupToFirestore({
    email: cleanEmail,
    displayName: params.displayName?.trim() || undefined,
    signupSource: 'self_registered',
    location: params.location?.trim() || '',
    joinedAtIso,
  });

  let cloudDateDiffers = false;
  try {
    const joinId = makeMemberJoinId(cleanEmail);
    const joinRef = doc(db, 'member_join_events', joinId);
    const existingJoin = await getDoc(joinRef);
    if (existingJoin.exists()) {
      const existingData = existingJoin.data() as Partial<FirestoreMemberJoinDoc>;
      if (auth.currentUser && isFounderAdminEmail(auth.currentUser.email)) {
        const patch: Record<string, string> = {};
        if (params.displayName?.trim()) {
          patch.displayName = params.displayName.trim().slice(0, 80);
        }
        if (params.location?.trim()) {
          const parsed = parseLocationString(params.location.trim());
          patch.locationLabel = (parsed.valid ? parsed.formatted : params.location.trim()).slice(0, 140);
        }
        if (hasExplicitDate) {
          patch.joinedAtIso = joinedAtIso;
        }
        if (Object.keys(patch).length > 0) {
          await updateDoc(joinRef, patch);
        }
      } else if (
        hasExplicitDate &&
        existingData.joinedAtIso &&
        existingData.joinedAtIso.slice(0, 10) !== trimmedDate
      ) {
        cloudDateDiffers = true;
      }
    }
  } catch {
    // ignore if cloud check/update is restricted
  }

  // Always mirror into browser static store (Vercel side)
  upsertStaticMemberAccountRecord({
    email: cleanEmail,
    displayName: params.displayName?.trim() || undefined,
    location: params.location?.trim() || '',
    joinedAtIso,
    explicitOverride: true,
  });

  // Always mirror into AI Studio Express store (Server side) with exact join date
  let serverSynced = false;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/sync-member-join', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        email: cleanEmail,
        displayName: params.displayName?.trim() || undefined,
        location: params.location?.trim() || '',
        joinedDate: hasExplicitDate ? trimmedDate : undefined,
        joinedAtIso,
        signupSource: 'self_registered',
        explicitOverride: true,
      }),
    });
    if (!isNonJsonBackendFallback(res) && res.ok) {
      serverSynced = true;
    }
  } catch {
    // non-blocking on static hosting
  }

  if (!serverSynced) {
    try {
      await fetch('/api/notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          channel: 'Volunteer & Research Sign-ups',
          subject: `[Sign-up] ${params.displayName?.trim() || cleanEmail} synced by Executive Admin`,
          senderName: params.displayName?.trim() || cleanEmail.split('@')[0],
          senderEmail: cleanEmail,
          summary: `Synced to New Members list (${joinedAtIso.slice(0, 10)}).`,
          fields: {
            location: params.location?.trim() || '',
          },
        }),
      });
    } catch {
      // non-blocking on static hosting
    }
  }

  return {
    ok: true,
    message: cloudDateDiffers
      ? `Synced ${cleanEmail} (${joinedAtIso.slice(0, 10)}) to this portal & local accounts. An earlier cloud date already exists; sign in once with Google as Executive Admin if you want to overwrite the existing cloud date.`
      : `Synced ${cleanEmail} (${joinedAtIso.slice(0, 10)}) across Member, Officer, and Cloud records.`,
  };
}

export async function getOrCreateMemberProfile(params: {
  uid: string;
  displayName: string;
  email: string;
  track: MemberTrack;
  location?: string;
}): Promise<MemberProfile> {
  const preReg = findPreRegisteredMemberByEmail(params.email);
  if (!auth.currentUser) {
    const cleanEmail = (normalizeMemberEmail(params.email) || params.email || '').trim().toLowerCase();
    const parsedLoc = parseLocationString(params.location || '');
    const storageKey = 'ahu_static_profiles_v1';

    try {
      const headers = await getAuthHeaders();
      if (headers.Authorization && !headers.Authorization.startsWith('Bearer local_')) {
        const qs = new URLSearchParams();
        if (params.track) qs.set('track', params.track);
        if (params.location) qs.set('location', params.location);
        const res = await fetch(`/api/member/profile?${qs.toString()}`, {
          headers,
          credentials: 'same-origin',
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const json = (await res.json()) as {
            ok?: boolean;
            profile?: {
              uid: string;
              displayName: string;
              email: string;
              track: MemberTrack;
              location: string;
              state: string;
              country: string;
              goalHours: number;
              createdAt?: string;
              updatedAt?: string;
            };
          };
          if (json.ok && json.profile) {
            const loadedProfile: MemberProfile = {
              uid: json.profile.uid || params.uid,
              displayName: json.profile.displayName || params.displayName || preReg?.fullName || 'Heart Member',
              email: json.profile.email || cleanEmail,
              track: json.profile.track || params.track,
              location: json.profile.location || (parsedLoc.valid ? parsedLoc.formatted : preReg?.location || ''),
              state: json.profile.state || (parsedLoc.valid ? parsedLoc.state : preReg?.state || ''),
              country: json.profile.country || (parsedLoc.valid ? parsedLoc.country : preReg?.country || ''),
              totalHours: 0,
              goalHours: Number(json.profile.goalHours) || 40,
              createdAt: json.profile.createdAt || new Date().toISOString(),
              updatedAt: json.profile.updatedAt || new Date().toISOString(),
            };
            ensureMemberJoinSyncedOnce({
              email: loadedProfile.email,
              displayName: loadedProfile.displayName,
              signupSource: 'self_registered',
              location: loadedProfile.location,
              joinedAtIso: typeof loadedProfile.createdAt === 'string' ? loadedProfile.createdAt : undefined,
              track: loadedProfile.track,
            });
            return loadedProfile;
          }
        }
      }
    } catch {
      // Fallback to localStorage profile store when running statically
    }

    let storedProfiles: Record<string, MemberProfile> = {};
    if (typeof window !== 'undefined') {
      try {
        const raw = window.localStorage?.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Record<string, MemberProfile>;
          let scrubbed = false;
          for (const [k, prof] of Object.entries(parsed || {})) {
            if (prof && isSyntheticTestVolunteerRecord({ email: prof.email, displayName: prof.displayName })) {
              scrubbed = true;
              continue;
            }
            if (prof) storedProfiles[k] = prof;
          }
          if (scrubbed) {
            window.localStorage?.setItem(storageKey, JSON.stringify(storedProfiles));
          }
        }
      } catch {
        storedProfiles = {};
      }
    }
    const existingLocal = storedProfiles[cleanEmail] || storedProfiles[params.uid];
    if (existingLocal) {
      ensureMemberJoinSyncedOnce({
        email: existingLocal.email || cleanEmail,
        displayName: existingLocal.displayName || params.displayName,
        signupSource: 'self_registered',
        location: existingLocal.location || params.location,
        joinedAtIso: typeof existingLocal.createdAt === 'string' ? existingLocal.createdAt : undefined,
        track: existingLocal.track || params.track,
      });
      return existingLocal;
    }

    const fallbackProfile: MemberProfile = {
      uid: params.uid,
      displayName: params.displayName || preReg?.fullName || 'Heart Member',
      email: cleanEmail,
      track: params.track,
      location: parsedLoc.valid ? parsedLoc.formatted : preReg?.location && preReg.location !== 'Not listed' ? preReg.location : '',
      state: parsedLoc.valid ? parsedLoc.state : preReg?.state || '',
      country: parsedLoc.valid ? parsedLoc.country : preReg?.country || '',
      totalHours: 0,
      goalHours: 40,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    const isSyntheticProfile =
      !preReg &&
      (isSyntheticTestEmail(cleanEmail) || isSyntheticTestName(fallbackProfile.displayName));
    if (typeof window !== 'undefined' && !isSyntheticProfile) {
      try {
        storedProfiles[cleanEmail || params.uid] = fallbackProfile;
        window.localStorage?.setItem(storageKey, JSON.stringify(storedProfiles));
      } catch {
        // ignore storage quota errors
      }
    }
    if (!preReg && !isSyntheticProfile && cleanEmail.includes('@')) {
      void syncMemberSignupToFirestore({
        email: cleanEmail,
        displayName: fallbackProfile.displayName,
        signupSource: 'self_registered',
        location: fallbackProfile.location,
        track: params.track,
      });
    }
    return fallbackProfile;
  }
  const path = `members/${params.uid}`;
  try {
    const ref = doc(db, 'members', params.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existingData = snap.data() as MemberProfile & {
        createdAt?: { toDate?: () => Date } | string;
      };
      const existingCreatedIso =
        typeof existingData.createdAt === 'string'
          ? existingData.createdAt
          : existingData.createdAt && typeof existingData.createdAt.toDate === 'function'
            ? existingData.createdAt.toDate().toISOString()
            : undefined;
      ensureMemberJoinSyncedOnce({
        email: existingData.email || params.email,
        displayName: existingData.displayName || params.displayName,
        signupSource: 'google',
        location: existingData.location || params.location,
        joinedAtIso: existingCreatedIso,
        track: existingData.track || params.track,
      });
      return existingData;
    }

    const preRegLookup = preReg || findPreRegisteredMemberByEmail(params.email);
    const parsedInputLoc = parseLocationString(params.location || '');
    const effectiveLocation = parsedInputLoc.valid
      ? parsedInputLoc.formatted
      : preRegLookup?.location && preRegLookup.location !== 'Not listed'
        ? preRegLookup.location
        : '';
    const effectiveState = parsedInputLoc.valid
      ? parsedInputLoc.state
      : preRegLookup?.state || '';
    const effectiveCountry = parsedInputLoc.valid
      ? parsedInputLoc.country
      : preRegLookup?.country || '';

    const rawName = params.displayName.trim();
    const resolvedName =
      rawName && rawName !== 'Heart Member'
        ? rawName
        : preRegLookup && !preRegLookup.fullName.startsWith('Member (')
          ? preRegLookup.fullName
          : 'Heart Member';

    const newProfile: MemberProfile = {
      uid: params.uid,
      displayName: resolvedName.slice(0, 80),
      email: (normalizeMemberEmail(params.email) || params.email).slice(0, 120),
      track: params.track,
      location: effectiveLocation.slice(0, 140),
      state: effectiveState.slice(0, 60),
      country: effectiveCountry.slice(0, 60),
      totalHours: 0,
      goalHours: 40,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    if (preReg) {
      // Existing pre-registered member is already included in BASELINE_MEMBER_COUNT (148)
      await setDoc(ref, newProfile);
    } else {
      const statsRef = doc(db, 'site_stats', 'overview');
      const statsSnap = await getDoc(statsRef);
      const batch = writeBatch(db);
      batch.set(ref, newProfile);

      if (!statsSnap.exists()) {
        batch.set(statsRef, {
          memberCount: 1,
          totalHoursLogged: 0,
          updatedAt: serverTimestamp(),
        });
      } else {
        const current = statsSnap.data() as Partial<SiteStats>;
        batch.update(statsRef, {
          memberCount: (Number(current.memberCount) || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
    }

    if (effectiveState && effectiveCountry) {
      await ensureGeographicReachRecorded(effectiveState, effectiveCountry, 'member');
    }

    if (!preReg && newProfile.email.includes('@')) {
      void syncMemberSignupToFirestore({
        email: newProfile.email,
        displayName: newProfile.displayName,
        signupSource: 'google',
        location: effectiveLocation,
        track: params.track,
      });
    }

    // Auto-send Official Volunteer Welcome certificate to newly joined member (best effort)
    try {
      const welcomeSentKey = `ahu_welcome_cert_sent_${params.uid}`;
      const alreadySent =
        typeof window !== 'undefined' &&
        window.localStorage?.getItem(welcomeSentKey) === '1';
      if (!alreadySent && newProfile.email.includes('@')) {
        void triggerAutoCertificateEmail({
          templateId: 'volunteer_welcome',
          volunteerName: newProfile.displayName,
          triggerReason: 'new_member_join',
        }).then((sent) => {
          if (sent?.emailed && typeof window !== 'undefined') {
            try {
              window.localStorage?.setItem(welcomeSentKey, '1');
            } catch {
              // ignore storage errors
            }
          }
        });
      }
    } catch {
      // Best effort; never block sign-in flow
    }

    return { ...newProfile, totalHours: 0 };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateMemberPreferences(
  uid: string,
  updates: {
    displayName: string;
    track: MemberTrack;
    goalHours: number;
    location?: string;
  }
): Promise<{ location: string; state: string; country: string }> {
  const path = `members/${uid}`;
  const parsedLoc = parseLocationString(updates.location || '');
  const location = parsedLoc.valid
    ? parsedLoc.formatted
    : (updates.location || '').trim().slice(0, 140);
  const state = parsedLoc.valid ? parsedLoc.state : '';
  const country = parsedLoc.valid ? parsedLoc.country : '';

  if (!auth.currentUser) {
    let resolved = { location, state, country };
    try {
      const headers = await getAuthHeaders();
      if (headers.Authorization && !headers.Authorization.startsWith('Bearer local_')) {
        const res = await fetch('/api/member/profile', {
          method: 'POST',
          headers,
          credentials: 'same-origin',
          body: JSON.stringify({
            displayName: updates.displayName,
            track: updates.track,
            goalHours: updates.goalHours,
            location: updates.location || '',
          }),
        });
        if (res.ok && (res.headers.get('content-type') || '').includes('application/json')) {
          const json = (await res.json()) as {
            ok?: boolean;
            profile?: { location: string; state: string; country: string };
          };
          if (json.ok && json.profile) {
            resolved = {
              location: json.profile.location,
              state: json.profile.state,
              country: json.profile.country,
            };
          }
        }
      }
    } catch {
      // Fallback to localStorage below
    }

    if (typeof window !== 'undefined' && !isSyntheticTestName(updates.displayName)) {
      try {
        const storageKey = 'ahu_static_profiles_v1';
        const raw = window.localStorage?.getItem(storageKey);
        const map = (raw ? JSON.parse(raw) : {}) as Record<string, MemberProfile>;
        const matchKey =
          Object.keys(map).find((k) => map[k]?.uid === uid) || uid;
        const prev = map[matchKey] || {
          uid,
          email: '',
          totalHours: 0,
          createdAt: new Date().toISOString(),
        };
        if (!isSyntheticTestEmail(prev.email)) {
          map[matchKey] = {
            ...prev,
            displayName: updates.displayName.trim().slice(0, 80),
            track: updates.track,
            goalHours: Math.max(1, Math.min(500, Math.round(updates.goalHours))),
            location: resolved.location,
            state: resolved.state,
            country: resolved.country,
            updatedAt: new Date().toISOString(),
          };
          window.localStorage?.setItem(storageKey, JSON.stringify(map));
        }
      } catch {
        // ignore storage errors
      }
    }
    return resolved;
  }

  try {
    await updateDoc(doc(db, 'members', uid), {
      displayName: updates.displayName.trim().slice(0, 80),
      track: updates.track,
      location,
      state,
      country,
      goalHours: Math.max(1, Math.min(500, Math.round(updates.goalHours))),
      updatedAt: serverTimestamp(),
    });

    if (parsedLoc.valid) {
      await ensureGeographicReachRecorded(parsedLoc.state, parsedLoc.country, 'member');
    }

    return { location, state, country };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchMemberHourLogs(uid: string): Promise<HourLog[]> {
  const path = 'hour_logs';
  let firestoreRows: HourLog[] = [];
  if (auth.currentUser) {
    try {
      const q = query(collection(db, path), where('uid', '==', uid));
      const snap = await getDocs(q);
      firestoreRows = snap.docs.map((d) => d.data() as HourLog);
    } catch (error) {
      console.warn('Firestore hour_logs read fallback:', error);
    }
  }

  let serverRows: HourLog[] = [];
  try {
    const headers = await getAuthHeaders();
    if (headers.Authorization) {
      const res = await fetch('/api/member/submissions', { headers, credentials: 'same-origin' });
      if (res.ok) {
        const json = (await res.json()) as { ok?: boolean; submissions?: HourLog[] };
        serverRows = Array.isArray(json.submissions) ? json.submissions : [];
      }
    }
  } catch {
    // Ignore when server session isn't active
  }

  const byId = new Map<string, HourLog>();
  for (const r of firestoreRows) {
    byId.set(r.id, r);
  }
  for (const s of serverRows) {
    // Server rows reflect latest officer decisions (verified/denied/reviewedByOfficerName)
    byId.set(s.id, { ...byId.get(s.id), ...s });
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.loggedAtIso || b.date || '').localeCompare(a.loggedAtIso || a.date || '')
  );
}

export interface ProjectSubmissionResult {
  entry: HourLog;
  verdict: AiReviewVerdict | null;
  aiUnavailable: boolean;
  aiError?: string;
  emailSentToSubmitter: boolean;
  creditedHours: number;
  certificateTriggered?: {
    emailed: boolean;
    recipientEmail: string;
    reason: 'goal_reached' | 'milestone_reached' | 'goal_and_milestone_reached';
    hoursAwarded: number;
  } | null;
}

export async function createHourLogEntry(params: {
  uid: string;
  memberName: string;
  submitterEmail?: string;
  currentTotalHours: number;
  previousVerifiedHours?: number;
  goalHours?: number;
  opportunityTitle: string;
  category: HourCategory;
  hours: number;
  quantityOrDuration?: number;
  date: string;
  supervisor: string;
  notes: string;
  projectUrl?: string;
  submissionText?: string;
  instagramOptIn?: boolean;
  publicationConsent?: '' | 'anonymous' | 'first_name' | 'full_name' | 'internal_only';
  copyrightTermsAccepted?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
  images?: Array<{ base64: string; mimeType: string }>;
  pdfFiles?: Array<{ name: string; base64: string }>;
  attachedFileNames?: string[];
  competitionEventId?: string;
  competitionTitle?: string;
  activeTrack?: VolunteerTrack | null;
}): Promise<ProjectSubmissionResult> {
  const localId = sanitizeId('hlog');
  const submitterEmail = (
    params.submitterEmail ||
    auth.currentUser?.email ||
    ''
  )
    .trim()
    .slice(0, 120);
  if (
    isSyntheticTestEmail(submitterEmail) ||
    isSyntheticTestVolunteerRecord({
      submitterEmail,
      memberName: params.memberName,
    })
  ) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }

  let verdict: AiReviewVerdict | null = null;
  let serverEntry: HourLog | null = null;
  let aiUnavailable = false;
  let aiError: string | undefined;
  let emailSentToSubmitter = false;

  const attachedFileNames = (params.attachedFileNames || [])
    .map((n) => n.trim().slice(0, 120))
    .filter(Boolean)
    .slice(0, 20);

  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/review-submission', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        opportunityTitle: params.opportunityTitle,
        category: params.category,
        claimedHours: roundHours(params.hours),
        quantityOrDuration: params.quantityOrDuration || 1,
        projectUrl: params.projectUrl || '',
        submissionText: params.submissionText || '',
        notes: params.notes || '',
        supervisor: params.supervisor || '',
        instagramOptIn: Boolean(params.instagramOptIn),
        publicationConsent: params.publicationConsent || '',
        copyrightTermsAccepted: Boolean(params.copyrightTermsAccepted),
        competitionEventId: params.competitionEventId || '',
        competitionTitle: params.competitionTitle || '',
        imageBase64: params.imageBase64 || params.images?.[0]?.base64 || '',
        imageMimeType: params.imageMimeType || params.images?.[0]?.mimeType || '',
        images: params.images || [],
        pdfFiles: params.pdfFiles || [],
        attachedFileNames,
        trackTutorials: params.activeTrack?.tutorials || [],
        trackRules: params.activeTrack?.rules || [],
        trackRestrictions: params.activeTrack?.restrictions || [],
        memberName: params.memberName,
        isDryRun: false,
      }),
    });

    if (res.ok) {
      const json = (await res.json()) as {
        submission?: HourLog;
        verdict?: AiReviewVerdict;
        emailDelivery?: { emailed?: boolean };
      };
      if (json.submission) serverEntry = json.submission;
      if (json.verdict) {
        verdict = json.verdict;
        emailSentToSubmitter = Boolean(json.emailDelivery?.emailed);
      }
    } else {
      const errJson = (await res.json().catch(() => ({}))) as {
        aiUnavailable?: boolean;
        error?: string;
      };
      if (!isNonJsonBackendFallback(res) && !errJson.aiUnavailable && errJson.error && (res.status === 400 || res.status === 401)) {
        throw new Error(errJson.error);
      }
      aiUnavailable = true;
      aiError = errJson.error || 'Submission could not be processed.';
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('valid email') ||
        err.message.includes('Positive') ||
        err.message.includes('hour request') ||
        err.message.includes('Copyright') ||
        err.message.includes('Publishing') ||
        err.message.includes('sign in'))
    ) {
      throw err;
    }
    aiUnavailable = true;
    aiError =
      err instanceof Error ? err.message : 'Unable to reach project review server.';
  }

  const effectiveId = (serverEntry?.id || localId).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `hour_logs/${effectiveId}`;
  // All real member submissions enter Officer Review as 'pending'
  const nextStatus: HourLogStatus = serverEntry?.status || 'pending';
  const creditedHours = nextStatus === 'verified' ? roundHours(params.hours) : 0;

  const entry: HourLog = serverEntry || {
    id: effectiveId,
    uid: params.uid,
    memberName: params.memberName.trim().slice(0, 80),
    submitterEmail,
    memberEmail: submitterEmail,
    opportunityTitle: params.opportunityTitle.trim().slice(0, 120),
    category: params.category,
    hours: roundHours(params.hours),
    requestedHours: roundHours(params.hours),
    date: params.date,
    supervisor: params.supervisor.trim().slice(0, 80),
    notes: params.notes.trim().slice(0, 400),
    projectUrl: (params.projectUrl || '').trim().slice(0, 300),
    submissionText: (params.submissionText || '').trim().slice(0, 8000),
    instagramOptIn: Boolean(params.instagramOptIn),
    publicationConsent: params.publicationConsent || '',
    copyrightTermsAccepted: Boolean(params.copyrightTermsAccepted),
    competitionEventId: params.competitionEventId || undefined,
    competitionTitle: params.competitionTitle || undefined,
    aiVerdict: 'manual_pending',
    aiFeedback: (
      verdict?.officerOverview ||
      verdict?.summary ||
      aiError ||
      'Routed to designated officer for final approval.'
    )
      .trim()
      .slice(0, 1500),
    aiOverview: verdict?.officerOverview?.slice(0, 1500),
    automatedFlags: verdict?.automatedFlags?.slice(0, 15) || [],
    suggestedDenialReasons: verdict?.suggestedDenialReasons?.slice(0, 15) || [],
    meritsVolunteerHours: verdict?.meritsVolunteerHours,
    violatedRules: verdict?.violatedRules?.slice(0, 15) || [],
    attachedFileNames,
    attachmentCount: attachedFileNames.length,
    status: nextStatus,
    createdAt: new Date().toISOString(),
  };

  if (!auth.currentUser) {
    return {
      entry,
      verdict,
      aiUnavailable,
      aiError,
      emailSentToSubmitter,
      creditedHours,
      certificateTriggered: null,
    };
  }

  try {
    const firestorePayload: HourLog = {
      id: effectiveId,
      uid: params.uid,
      memberName: params.memberName.trim().slice(0, 80),
      submitterEmail,
      opportunityTitle: params.opportunityTitle.trim().slice(0, 120),
      category: params.category,
      hours: roundHours(params.hours),
      requestedHours: roundHours(params.hours),
      date: params.date,
      supervisor: params.supervisor.trim().slice(0, 80),
      notes: params.notes.trim().slice(0, 400),
      projectUrl: (params.projectUrl || '').trim().slice(0, 300),
      submissionText: (params.submissionText || '').trim().slice(0, 8000),
      instagramOptIn: Boolean(params.instagramOptIn),
      publicationConsent: params.publicationConsent || '',
      copyrightTermsAccepted: Boolean(params.copyrightTermsAccepted),
      ...(params.competitionEventId ? { competitionEventId: params.competitionEventId } : {}),
      ...(params.competitionTitle ? { competitionTitle: params.competitionTitle } : {}),
      aiVerdict: 'manual_pending',
      aiFeedback: (verdict?.officerOverview || verdict?.summary || 'Routed for officer review.').slice(0, 1500),
      ...(verdict?.officerOverview ? { aiOverview: verdict.officerOverview.slice(0, 1500) } : {}),
      ...(verdict?.automatedFlags ? { automatedFlags: verdict.automatedFlags.slice(0, 15) } : {}),
      ...(verdict?.suggestedDenialReasons ? { suggestedDenialReasons: verdict.suggestedDenialReasons.slice(0, 15) } : {}),
      ...(typeof verdict?.meritsVolunteerHours === 'boolean' ? { meritsVolunteerHours: verdict.meritsVolunteerHours } : {}),
      violatedRules: verdict?.violatedRules?.slice(0, 15) || [],
      attachedFileNames,
      attachmentCount: attachedFileNames.length,
      status: nextStatus,
      createdAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'hour_logs', effectiveId), firestorePayload);

    if (creditedHours > 0) {
      batch.update(doc(db, 'members', params.uid), {
        totalHours: roundHours(params.currentTotalHours + creditedHours),
        updatedAt: serverTimestamp(),
      });

      const statsSnap = await getDoc(doc(db, 'site_stats', 'overview'));
      if (statsSnap.exists()) {
        const statsData = statsSnap.data() as Partial<SiteStats>;
        batch.update(doc(db, 'site_stats', 'overview'), {
          totalHoursLogged: roundHours(
            (Number(statsData.totalHoursLogged) || 0) + creditedHours
          ),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();

    // Log notification audit entry for AI review outcome
    if (verdict && submitterEmail) {
      const notifId = sanitizeId('prev');
      try {
        await setDoc(doc(db, 'email_notifications', notifId), {
          id: notifId,
          channel: 'Project Review Feedback',
          subject: (
            verdict.personalizedEmailSubject ||
            `[Project Review] ${entry.opportunityTitle}`
          ).slice(0, 160),
          recipientEmail: submitterEmail,
          senderName: 'Gemini AI Project Reviewer',
          senderEmail: ADMIN_EMAIL,
          summary: `${verdict.approved ? 'APPROVED' : 'DENIED'} (${entry.category}): ${verdict.summary}`.slice(
            0,
            600
          ),
          deliveryStatus: 'queued',
          createdAt: serverTimestamp(),
        });
      } catch (notifErr) {
        console.warn('Could not log review email notification:', notifErr);
      }
    }

    let certificateTriggered: ProjectSubmissionResult['certificateTriggered'] = null;
    if (nextStatus === 'verified' && creditedHours > 0) {
      const prevVerified =
        params.previousVerifiedHours !== undefined
          ? params.previousVerifiedHours
          : params.currentTotalHours;
      const trigger = detectNewlyReachedGoalOrMilestones({
        prevVerifiedHours: prevVerified,
        nextVerifiedHours: roundHours(prevVerified + creditedHours),
        goalHours: params.goalHours,
      });
      if (trigger.shouldIssueIndividualCertificate && trigger.reason) {
        const autoRes = await triggerAutoCertificateEmail({
          templateId: 'individual_hours',
          volunteerName: entry.memberName,
          hours: trigger.awardedHoursDisplay,
          triggerReason: trigger.reason,
        });
        if (autoRes) {
          certificateTriggered = {
            emailed: autoRes.emailed,
            recipientEmail: autoRes.recipientEmail,
            reason: trigger.reason,
            hoursAwarded: trigger.awardedHoursDisplay,
          };
        }
      }
    }

    return {
      entry,
      verdict,
      aiUnavailable,
      aiError,
      emailSentToSubmitter,
      creditedHours,
      certificateTriggered,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteHourLogEntry(
  log: HourLog,
  currentTotalHours: number
): Promise<void> {
  if (!auth.currentUser) return;
  const path = `hour_logs/${log.id}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'hour_logs', log.id));
    if (log.status !== 'denied') {
      batch.update(doc(db, 'members', log.uid), {
        totalHours: Math.max(0, roundHours(currentTotalHours - log.hours)),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchCourses(): Promise<CourseItem[]> {
  try {
    const q = query(collection(db, 'courses'), orderBy('order', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CourseItem);
  } catch (error) {
    console.warn('Error loading courses:', error);
    return [];
  }
}

export async function saveCourseItem(course: Omit<CourseItem, 'updatedAt'>): Promise<void> {
  const path = `courses/${course.id}`;
  try {
    await setDoc(doc(db, 'courses', course.id), {
      ...course,
      title: course.title.trim().slice(0, 120),
      description: course.description.trim().slice(0, 500),
      level: course.level.trim().slice(0, 40),
      duration: course.duration.trim().slice(0, 40),
      externalUrl: course.externalUrl.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCourseItem(courseId: string): Promise<void> {
  const path = `courses/${courseId}`;
  try {
    await deleteDoc(doc(db, 'courses', courseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchVolunteerTracks(): Promise<VolunteerTrack[]> {
  try {
    const q = query(collection(db, 'volunteer_tracks'), orderBy('order', 'asc'));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as VolunteerTrack);
  } catch (error) {
    console.warn('Error loading volunteer tracks:', error);
    return [];
  }
}

export async function saveVolunteerTrack(
  track: Omit<VolunteerTrack, 'updatedAt'>
): Promise<void> {
  const path = `volunteer_tracks/${track.id}`;
  try {
    await setDoc(doc(db, 'volunteer_tracks', track.id), {
      ...track,
      title: track.title.trim().slice(0, 120),
      summary: track.summary.trim().slice(0, 500),
      commitment: track.commitment.trim().slice(0, 80),
      tutorials: track.tutorials.slice(0, 15).map((s) => s.trim().slice(0, 300)),
      templates: track.templates.slice(0, 15).map((s) => s.trim().slice(0, 300)),
      rules: track.rules.slice(0, 15).map((s) => s.trim().slice(0, 300)),
      restrictions: track.restrictions.slice(0, 15).map((s) => s.trim().slice(0, 300)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchFunFacts(): Promise<FunFact[]> {
  try {
    const snap = await getDocs(collection(db, 'fun_facts'));
    return snap.docs.map((d) => d.data() as FunFact);
  } catch (error) {
    console.warn('Error loading fun facts:', error);
    return [];
  }
}

export async function saveFunFact(fact: Omit<FunFact, 'createdAt'>): Promise<void> {
  const path = `fun_facts/${fact.id}`;
  try {
    await setDoc(doc(db, 'fun_facts', fact.id), {
      id: fact.id,
      fact: fact.fact.trim().slice(0, 500),
      sourceCitation: fact.sourceCitation.trim().slice(0, 240),
      category: fact.category.trim().slice(0, 60),
      activeDate: fact.activeDate.trim().slice(0, 20),
      isFeatured: Boolean(fact.isFeatured),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchChapterDirectory(): Promise<ChapterDirectoryEntry[]> {
  try {
    const snap = await getDocs(collection(db, 'chapter_directory'));
    const entries = snap.docs.map((d) => d.data() as ChapterDirectoryEntry);
    return entries.sort((a, b) => a.chapterName.localeCompare(b.chapterName));
  } catch (error) {
    console.warn('Error loading chapter directory:', error);
    return [];
  }
}

const ADMIN_ONLY_NOTIFICATION_CHANNELS = new Set<NotificationChannel>([
  'Monthly Member Reports',
  'System Test Runs',
  'Test Emails',
  'Biweekly Opportunities',
  'Event Reminders (Mon/Thu)',
  'Certificates',
]);

async function dispatchAutomatedNotification(params: {
  channel: NotificationChannel;
  senderName: string;
  senderEmail: string;
  detailTitle: string;
  summary: string;
  fields: Record<string, string | boolean>;
}): Promise<{ deliveryStatus: 'queued' | 'emailed'; welcomeEmailed?: boolean }> {
  const { subject } = buildNotificationMetadata(
    params.channel,
    params.senderName,
    params.detailTitle
  );
  const notifId = sanitizeId('notif');
  const notifDoc: EmailNotification = {
    id: notifId,
    channel: params.channel,
    subject,
    recipientEmail: ADMIN_EMAIL,
    senderName: params.senderName.trim().slice(0, 100),
    senderEmail: params.senderEmail.trim().slice(0, 120),
    summary: params.summary.trim().slice(0, 600),
    deliveryStatus: 'queued',
    createdAt: serverTimestamp(),
  };

  const isAdminOnlyChannel = ADMIN_ONLY_NOTIFICATION_CHANNELS.has(params.channel);
  const isFirebaseFounderAdmin = Boolean(
    auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)
  );

  if (!isAdminOnlyChannel || isFirebaseFounderAdmin) {
    try {
      await setDoc(doc(db, 'email_notifications', notifId), notifDoc);
    } catch (error) {
      if (isAdminOnlyChannel) {
        console.warn('Could not write admin notification audit record:', error);
      } else {
        handleFirestoreError(error, OperationType.CREATE, `email_notifications/${notifId}`);
      }
    }
  }

  try {
    const authHeaders = await getAuthHeaders();
    const response = await fetch('/api/notify', {
      method: 'POST',
      headers: authHeaders,
      credentials: 'same-origin',
      body: JSON.stringify({
        channel: params.channel,
        subject,
        senderName: params.senderName,
        senderEmail: params.senderEmail,
        summary: params.summary,
        fields: params.fields,
      }),
    });
    if (response.ok) {
      const json = (await response.json()) as {
        emailed?: boolean;
        welcomeEmailed?: boolean;
      };
      return {
        deliveryStatus: json.emailed ? 'emailed' : 'queued',
        welcomeEmailed: Boolean(json.welcomeEmailed),
      };
    }
    if (response.status === 401) {
      const errJson = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(
        errJson.error ||
          'Please sign in or join as a member to submit a fun fact or suggestion.'
      );
    }
  } catch (err) {
    if (err instanceof Error && /sign in|join as a member/i.test(err.message)) {
      throw err;
    }
    console.warn('Backend notification relay unavailable:', err);
  }

  return { deliveryStatus: 'queued', welcomeEmailed: false };
}

export async function submitVolunteerSignup(params: {
  uid: string;
  fullName: string;
  email: string;
  location: string;
  signupType?: 'Volunteer' | 'Research' | 'Volunteer & Research';
  trackId: string;
  trackTitle: string;
  selectedActivities: HourCategory[];
  noPreference: boolean;
  biweeklyEmailOptIn: boolean;
  eventReminderOptIn: boolean;
  availability: string;
  experienceNotes: string;
  agreedToRules: boolean;
}): Promise<{ id: string; deliveryStatus: 'queued' | 'emailed'; welcomeEmailed?: boolean }> {
  if (isSyntheticTestEmail(params.email) || isSyntheticTestVolunteerRecord({ email: params.email, fullName: params.fullName })) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  const id = sanitizeId('vsignup');
  const path = `volunteer_signups/${id}`;
  const parsedLoc = parseLocationString(params.location);
  const cleanActivities = params.noPreference
    ? []
    : params.selectedActivities.slice(0, 10);
  const activitiesLabel =
    params.noPreference || cleanActivities.length === 0
      ? 'No Preference (All Volunteer & Research Opportunities)'
      : cleanActivities.join(', ');
  const effectiveAvailability =
    params.availability.trim().slice(0, 160) ||
    'Remote / Anytime (No Time Constraints)';

  try {
    const payload: VolunteerSignup = {
      id,
      uid: params.uid || 'guest',
      fullName: params.fullName.trim().slice(0, 100),
      email: params.email.trim().slice(0, 120),
      location: parsedLoc.formatted || params.location.trim().slice(0, 140),
      state: parsedLoc.state,
      country: parsedLoc.country || 'USA',
      signupType: params.signupType || 'Volunteer & Research',
      trackId: params.trackId.trim().slice(0, 200),
      trackTitle: (params.trackTitle || activitiesLabel).trim().slice(0, 400),
      selectedActivities: cleanActivities,
      noPreference: Boolean(params.noPreference),
      biweeklyEmailOptIn: params.biweeklyEmailOptIn !== false,
      eventReminderOptIn: params.eventReminderOptIn !== false,
      availability: effectiveAvailability,
      experienceNotes: params.experienceNotes.trim().slice(0, 600),
      agreedToRules: true,
      emailRoutedTo: ADMIN_EMAIL,
      notificationStatus: 'queued',
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'volunteer_signups', id), payload);

    await ensureGeographicReachRecorded(payload.state, payload.country, 'volunteer');
    void syncMemberSignupToFirestore({
      email: payload.email,
      displayName: payload.fullName,
      signupSource: 'volunteer_signup',
      location: payload.location,
    });

    const { deliveryStatus, welcomeEmailed } = await dispatchAutomatedNotification({
      channel: 'Volunteer & Research Sign-ups',
      senderName: payload.fullName,
      senderEmail: payload.email,
      detailTitle: activitiesLabel,
      summary: `${payload.fullName} (${payload.location}) joined Free Volunteer & Research for: ${activitiesLabel}. Flexibility/Pace: ${effectiveAvailability}. Biweekly Digest: ${payload.biweeklyEmailOptIn ? 'Yes' : 'No'}, Mon/Thu Event Reminders: ${payload.eventReminderOptIn ? 'Yes' : 'No'}.`,
      fields: {
        signupId: id,
        membershipCost: 'Free',
        location: payload.location,
        state: payload.state,
        country: payload.country,
        signupType: payload.signupType,
        selectedActivities: activitiesLabel,
        noPreference: Boolean(payload.noPreference),
        biweeklyEmailOptIn: Boolean(payload.biweeklyEmailOptIn),
        eventReminderOptIn: Boolean(payload.eventReminderOptIn),
        availability: effectiveAvailability,
        experienceNotes: payload.experienceNotes,
      },
    });

    return { id, deliveryStatus, welcomeEmailed };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitChapterApplication(params: {
  applicantName: string;
  applicantEmail: string;
  chapterName: string;
  location: string;
  hasSponsor: boolean;
  sponsorName: string;
  sponsorAffiliation: string;
  sponsorEmail: string;
  ideasAndOfferings: string;
}): Promise<{
  id: string;
  directoryEntry: ChapterDirectoryEntry;
  deliveryStatus: 'queued' | 'emailed';
}> {
  if (
    isSyntheticTestEmail(params.applicantEmail) ||
    isSyntheticTestVolunteerRecord({
      applicantEmail: params.applicantEmail,
      applicantName: params.applicantName,
      chapterName: params.chapterName,
    })
  ) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  const id = sanitizeId('chap');
  const parsedLoc = parseLocationString(params.location);
  const path = `chapter_applications/${id}`;

  try {
    const applicationPayload: ChapterApplication = {
      id,
      applicantName: params.applicantName.trim().slice(0, 100),
      applicantEmail: params.applicantEmail.trim().slice(0, 120),
      chapterName: params.chapterName.trim().slice(0, 120),
      location: parsedLoc.formatted || params.location.trim().slice(0, 140),
      city: parsedLoc.city || 'Community',
      state: parsedLoc.state || 'N/A',
      country: parsedLoc.country || 'USA',
      hasSponsor: true,
      sponsorName: params.sponsorName.trim().slice(0, 100),
      sponsorAffiliation: params.sponsorAffiliation.trim().slice(0, 120),
      sponsorEmail: params.sponsorEmail.trim().slice(0, 120),
      ideasAndOfferings: params.ideasAndOfferings.trim().slice(0, 800),
      status: 'pending',
      createdAt: serverTimestamp(),
    };

    const directoryEntry: ChapterDirectoryEntry = {
      id,
      chapterName: applicationPayload.chapterName,
      founderName: applicationPayload.applicantName,
      location: applicationPayload.location,
      city: applicationPayload.city,
      state: applicationPayload.state,
      country: applicationPayload.country,
      sponsorSummary: `${applicationPayload.sponsorName} · ${applicationPayload.sponsorAffiliation}`.slice(
        0,
        140
      ),
      ideasAndOfferings: applicationPayload.ideasAndOfferings,
      status: 'pending',
      createdAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'chapter_applications', id), applicationPayload);
    batch.set(doc(db, 'chapter_directory', id), directoryEntry);
    await batch.commit();

    void syncMemberSignupToFirestore({
      email: applicationPayload.applicantEmail,
      displayName: applicationPayload.applicantName,
      signupSource: 'chapter_application',
      location: applicationPayload.location,
    });

    const { deliveryStatus } = await dispatchAutomatedNotification({
      channel: 'Chapter Applications',
      senderName: applicationPayload.applicantName,
      senderEmail: applicationPayload.applicantEmail,
      detailTitle: applicationPayload.chapterName,
      summary: `Chapter "${applicationPayload.chapterName}" in ${applicationPayload.location} submitted (Pending Approval). Founder: ${applicationPayload.applicantName}. Sponsor: ${directoryEntry.sponsorSummary} (${applicationPayload.sponsorEmail}). Ideas & offerings: ${applicationPayload.ideasAndOfferings}`.slice(
        0,
        600
      ),
      fields: {
        chapterId: id,
        chapterName: applicationPayload.chapterName,
        founderName: applicationPayload.applicantName,
        location: applicationPayload.location,
        sponsor: `${directoryEntry.sponsorSummary} <${applicationPayload.sponsorEmail}>`,
        status: 'pending',
        ideasAndOfferings: applicationPayload.ideasAndOfferings,
      },
    });

    return { id, directoryEntry, deliveryStatus };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateChapterDirectoryDetails(
  chapter: ChapterDirectoryEntry,
  updates: { founderName?: string; status?: ChapterStatus }
): Promise<{ certificateSentTo: string | null }> {
  const path = `chapter_directory/${chapter.id}`;
  try {
    const cleanFounder =
      updates.founderName !== undefined
        ? updates.founderName.trim().slice(0, 100)
        : undefined;
    const nextStatus = updates.status || chapter.status;

    const dirRef = doc(db, 'chapter_directory', chapter.id);
    const appRef = doc(db, 'chapter_applications', chapter.id);
    const [dirSnap, appSnap] = await Promise.all([getDoc(dirRef), getDoc(appRef)]);
    const wasAlreadyApproved = dirSnap.exists()
      ? dirSnap.data()?.status === 'approved'
      : chapter.status === 'approved';

    if (!dirSnap.exists()) {
      const payload: ChapterDirectoryEntry = {
        id: chapter.id,
        chapterName: chapter.chapterName.trim().slice(0, 120),
        location: chapter.location.trim().slice(0, 140),
        city: (chapter.city || 'Community').trim().slice(0, 60),
        state: (chapter.state || 'N/A').trim().slice(0, 60),
        country: (chapter.country || 'USA').trim().slice(0, 60),
        sponsorSummary: chapter.sponsorSummary.trim().slice(0, 140),
        ideasAndOfferings: chapter.ideasAndOfferings.trim().slice(0, 800),
        status: nextStatus,
        createdAt: serverTimestamp(),
      };
      const effectiveFounder =
        cleanFounder !== undefined ? cleanFounder : chapter.founderName?.trim();
      if (effectiveFounder && effectiveFounder.length >= 2) {
        payload.founderName = effectiveFounder.slice(0, 100);
      }
      await setDoc(dirRef, payload);
    } else {
      const patch: Partial<ChapterDirectoryEntry> = {};
      if (updates.status !== undefined) {
        patch.status = updates.status;
      }
      if (cleanFounder !== undefined && cleanFounder.length >= 2) {
        patch.founderName = cleanFounder;
      }
      if (Object.keys(patch).length > 0) {
        await updateDoc(dirRef, patch);
      }
    }

    if (updates.status !== undefined && appSnap.exists()) {
      await updateDoc(appRef, { status: updates.status });
    }

    if (nextStatus === 'approved') {
      await ensureGeographicReachRecorded(chapter.state, chapter.country, 'chapter');
    }

    let certificateSentTo: string | null = null;
    if (nextStatus === 'approved' && !wasAlreadyApproved && appSnap.exists()) {
      const appData = appSnap.data() as Partial<ChapterApplication>;
      const applicantEmail = (appData.applicantEmail || '').trim();
      if (applicantEmail.includes('@')) {
        try {
          await sendCertificateEmail({
            recipientEmail: applicantEmail,
            templateId: 'chapter_welcome',
            volunteerName: '',
            chapterName: chapter.chapterName,
            leaderName:
              cleanFounder ||
              chapter.founderName ||
              appData.applicantName ||
              'Chapter Founder',
            hours: 0,
            dateIssued: formatCertificateDate(),
          });
          certificateSentTo = applicantEmail;
        } catch (certErr) {
          console.warn('Auto chapter recognition certificate email failed:', certErr);
        }
      }
    }

    return { certificateSentTo };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateChapterStatus(
  chapter: ChapterDirectoryEntry | Pick<ChapterDirectoryEntry, 'id' | 'state' | 'country'>,
  nextStatus: ChapterStatus
): Promise<{ certificateSentTo: string | null }> {
  if ('chapterName' in chapter) {
    return updateChapterDirectoryDetails(chapter, { status: nextStatus });
  }
  const path = `chapter_directory/${chapter.id}`;
  try {
    const appSnap = await getDoc(doc(db, 'chapter_applications', chapter.id));
    const dirSnap = await getDoc(doc(db, 'chapter_directory', chapter.id));
    const wasAlreadyApproved = dirSnap.exists() && dirSnap.data()?.status === 'approved';
    const batch = writeBatch(db);
    if (appSnap.exists()) {
      batch.update(doc(db, 'chapter_applications', chapter.id), { status: nextStatus });
    }
    batch.update(doc(db, 'chapter_directory', chapter.id), { status: nextStatus });
    await batch.commit();

    if (nextStatus === 'approved') {
      await ensureGeographicReachRecorded(chapter.state, chapter.country, 'chapter');
    }

    let certificateSentTo: string | null = null;
    if (nextStatus === 'approved' && !wasAlreadyApproved && appSnap.exists()) {
      const appData = appSnap.data() as Partial<ChapterApplication>;
      const applicantEmail = (appData.applicantEmail || '').trim();
      if (applicantEmail.includes('@')) {
        try {
          await sendCertificateEmail({
            recipientEmail: applicantEmail,
            templateId: 'chapter_welcome',
            volunteerName: '',
            chapterName: appData.chapterName || 'All Hearts United Local Chapter',
            leaderName: appData.applicantName || 'Chapter Founder',
            hours: 0,
            dateIssued: formatCertificateDate(),
          });
          certificateSentTo = applicantEmail;
        } catch (certErr) {
          console.warn('Auto chapter recognition certificate email failed:', certErr);
        }
      }
    }

    return { certificateSentTo };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteChapterEntry(chapterId: string): Promise<void> {
  const path = `chapter_directory/${chapterId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'chapter_applications', chapterId));
    batch.delete(doc(db, 'chapter_directory', chapterId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function submitPartnershipRequest(params: {
  contactName: string;
  organizationName: string;
  email: string;
  whoTheyAre: string;
  whatTheyWantToDo: string;
  howToPartner: string;
}): Promise<{ id: string; deliveryStatus: 'queued' | 'emailed' }> {
  const id = sanitizeId('partner');
  const path = `partnership_requests/${id}`;
  try {
    const payload: PartnershipRequest = {
      id,
      contactName: params.contactName.trim().slice(0, 100),
      organizationName: params.organizationName.trim().slice(0, 120),
      email: params.email.trim().slice(0, 120),
      whoTheyAre: params.whoTheyAre.trim().slice(0, 600),
      whatTheyWantToDo: params.whatTheyWantToDo.trim().slice(0, 600),
      howToPartner: params.howToPartner.trim().slice(0, 600),
      emailFolder: 'Partnerships',
      status: 'new',
      createdAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'partnership_requests', id), payload);

    const { deliveryStatus } = await dispatchAutomatedNotification({
      channel: 'Partnerships',
      senderName: `${payload.contactName} (${payload.organizationName})`,
      senderEmail: payload.email,
      detailTitle: payload.organizationName,
      summary: `Who they are: ${payload.whoTheyAre} | What they want to do: ${payload.whatTheyWantToDo} | How to partner: ${payload.howToPartner}`.slice(
        0,
        600
      ),
      fields: {
        partnershipId: id,
        organizationName: payload.organizationName,
        emailFolder: 'Partnerships',
        whoTheyAre: payload.whoTheyAre,
        whatTheyWantToDo: payload.whatTheyWantToDo,
        howToPartner: payload.howToPartner,
      },
    });

    return { id, deliveryStatus };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function submitCommunitySuggestion(params: {
  uid: string;
  authorName: string;
  authorEmail: string;
  category: SuggestionCategory;
  title: string;
  details: string;
  researchCitation: string;
}): Promise<{ id: string; deliveryStatus: 'queued' | 'emailed' }> {
  if (
    isSyntheticTestEmail(params.authorEmail) ||
    isSyntheticTestVolunteerRecord({
      authorEmail: params.authorEmail,
      authorName: params.authorName,
    })
  ) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  if (!auth.currentUser && !getServerSessionToken()) {
    throw new Error(
      'Please sign in or join as a member to submit a fun fact or suggestion.'
    );
  }
  const id = sanitizeId('sugg');
  const payload: CommunitySuggestion = {
    id,
    uid: auth.currentUser ? auth.currentUser.uid : params.uid,
    authorName: params.authorName.trim().slice(0, 100),
    authorEmail: params.authorEmail.trim().slice(0, 120),
    category: params.category,
    title: params.title.trim().slice(0, 140),
    details: params.details.trim().slice(0, 800),
    researchCitation: params.researchCitation.trim().slice(0, 300),
    status: 'submitted',
    createdAt: serverTimestamp(),
  };
  if (auth.currentUser) {
    try {
      await setDoc(doc(db, 'suggestions', id), payload);
    } catch (error) {
      console.warn('Firestore suggestion log skipped, forwarding to server officer relay:', error);
    }
  }

  const { deliveryStatus } = await dispatchAutomatedNotification({
    channel: 'Community Suggestions',
    senderName: payload.authorName,
    senderEmail: payload.authorEmail || 'no-email-provided',
    detailTitle: `${payload.category}: ${payload.title}`,
    summary: `${payload.details}${payload.researchCitation ? ` (Source: ${payload.researchCitation})` : ''}`.slice(
      0,
      600
    ),
    fields: {
      suggestionId: id,
      category: payload.category,
      title: payload.title,
      details: payload.details,
      researchCitation: payload.researchCitation || '',
    },
  });

  return { id, deliveryStatus };
}

// Admin Hub Operations (only called when signed-in user === ADMIN_EMAIL)
export async function fetchAdminHubData(): Promise<{
  members: MemberProfile[];
  partnerships: PartnershipRequest[];
  signups: VolunteerSignup[];
  suggestions: CommunitySuggestion[];
  notifications: EmailNotification[];
  hourLogs: HourLog[];
  chapters: ChapterApplication[];
  chapterDirectory: ChapterDirectoryEntry[];
  reachEntries: GeographicReachEntry[];
  publishedWorks: PublishedWork[];
}> {
  const isFirebaseFounderAdmin = Boolean(
    auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)
  );

  if (isFirebaseFounderAdmin) {
    try {
      const [mSnap, pSnap, vSnap, sSnap, nSnap, hSnap, cSnap, cdSnap, rSnap, pwSnap] =
        await Promise.all([
          getDocs(collection(db, 'members')),
          getDocs(collection(db, 'partnership_requests')),
          getDocs(collection(db, 'volunteer_signups')),
          getDocs(collection(db, 'suggestions')),
          getDocs(collection(db, 'email_notifications')),
          getDocs(collection(db, 'hour_logs')),
          getDocs(collection(db, 'chapter_applications')),
          getDocs(collection(db, 'chapter_directory')),
          getDocs(collection(db, 'geographic_reach')),
          getDocs(collection(db, 'published_works')),
        ]);

      for (const d of mSnap.docs) {
        const m = d.data() as MemberProfile;
        if (isSyntheticTestVolunteerRecord(m)) {
          void deleteDoc(doc(db, 'members', d.id)).catch(() => {});
          if (m.email) void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(m.email))).catch(() => {});
        }
      }
      for (const d of vSnap.docs) {
        const v = d.data() as VolunteerSignup;
        if (isSyntheticTestVolunteerRecord(v)) {
          void deleteDoc(doc(db, 'volunteer_signups', d.id)).catch(() => {});
          if (v.email) void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(v.email))).catch(() => {});
        }
      }
      for (const d of pSnap.docs) {
        const p = d.data() as PartnershipRequest;
        if (
          isSyntheticTestEmail(p.email) ||
          isSyntheticTestVolunteerRecord({
            email: p.email,
            displayName: p.contactName,
            organizationName: p.organizationName,
          } as Parameters<typeof isSyntheticTestVolunteerRecord>[0])
        ) {
          void deleteDoc(doc(db, 'partnership_requests', d.id)).catch(() => {});
        }
      }
      for (const d of sSnap.docs) {
        const s = d.data() as CommunitySuggestion;
        if (isSyntheticTestVolunteerRecord(s)) {
          void deleteDoc(doc(db, 'suggestions', d.id)).catch(() => {});
        }
      }
      for (const d of hSnap.docs) {
        const h = d.data() as HourLog;
        if (isSyntheticTestVolunteerRecord(h)) {
          void deleteDoc(doc(db, 'hour_logs', d.id)).catch(() => {});
        }
      }
      for (const d of cSnap.docs) {
        const c = d.data() as ChapterApplication;
        if (isSyntheticTestVolunteerRecord(c)) {
          void deleteDoc(doc(db, 'chapter_applications', d.id)).catch(() => {});
          if (c.applicantEmail) {
            void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(c.applicantEmail))).catch(() => {});
          }
        }
      }
      for (const d of cdSnap.docs) {
        const cd = d.data() as ChapterDirectoryEntry;
        if (isSyntheticTestVolunteerRecord({ chapterName: cd.chapterName })) {
          void deleteDoc(doc(db, 'chapter_directory', d.id)).catch(() => {});
        }
      }
      for (const d of nSnap.docs) {
        const n = d.data() as EmailNotification;
        if (isSyntheticTestVolunteerRecord(n)) {
          void deleteDoc(doc(db, 'email_notifications', d.id)).catch(() => {});
        }
      }

      return {
        members: mSnap.docs
          .map((d) => d.data() as MemberProfile)
          .filter((m) => !isSyntheticTestVolunteerRecord(m)),
        partnerships: pSnap.docs
          .map((d) => d.data() as PartnershipRequest)
          .filter(
            (p) =>
              !isSyntheticTestEmail(p.email) &&
              !isSyntheticTestVolunteerRecord({
                email: p.email,
                displayName: p.contactName,
                organizationName: p.organizationName,
              } as Parameters<typeof isSyntheticTestVolunteerRecord>[0])
          ),
        signups: vSnap.docs
          .map((d) => d.data() as VolunteerSignup)
          .filter((v) => !isSyntheticTestVolunteerRecord(v)),
        suggestions: sSnap.docs
          .map((d) => d.data() as CommunitySuggestion)
          .filter((s) => !isSyntheticTestVolunteerRecord(s)),
        notifications: nSnap.docs
          .map((d) => d.data() as EmailNotification)
          .filter((n) => !isSyntheticTestVolunteerRecord(n)),
        hourLogs: hSnap.docs
          .map((d) => d.data() as HourLog)
          .filter((h) => !isSyntheticTestVolunteerRecord(h)),
        chapters: cSnap.docs
          .map((d) => d.data() as ChapterApplication)
          .filter((c) => !isSyntheticTestVolunteerRecord(c)),
        chapterDirectory: cdSnap.docs
          .map((d) => d.data() as ChapterDirectoryEntry)
          .filter((c) => !isSyntheticTestVolunteerRecord({ chapterName: c.chapterName })),
        reachEntries: rSnap.docs.map((d) => d.data() as GeographicReachEntry),
        publishedWorks: pwSnap.docs.map((d) => d.data() as PublishedWork),
      };
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'admin_hub');
    }
  }

  // Email + Password Executive Admin path: load public Firestore collections + officer API data cleanly
  const [cdSnap, rSnap, pwSnap, officerPayload] = await Promise.all([
    getDocs(collection(db, 'chapter_directory')).catch(() => null),
    getDocs(collection(db, 'geographic_reach')).catch(() => null),
    getDocs(collection(db, 'published_works')).catch(() => null),
    fetchOfficerDashboardData().catch(() => null),
  ]);

  const joinedMembers = (officerPayload?.newMembersJoined || getStaticNewMembersJoined()).filter(
    (entry) => !isSyntheticTestVolunteerRecord(entry)
  );
  const mappedMembers: MemberProfile[] = joinedMembers.map((entry) => {
    const parsed = parseLocationString(entry.location || '');
    return {
      uid: entry.id,
      displayName: entry.displayName || 'Community Member',
      email: entry.email || '',
      track: 'Community Outreach',
      location: parsed.valid ? parsed.formatted : entry.location || '',
      state: parsed.valid ? parsed.state : '',
      country: parsed.valid && parsed.country ? parsed.country : 'USA',
      goalHours: 40,
      totalHours: 0,
      createdAt: entry.createdAtIso,
      updatedAt: entry.lastLoginAtIso || entry.createdAtIso,
    };
  });

  return {
    members: mappedMembers,
    partnerships: [],
    signups: [],
    suggestions: (officerPayload?.suggestions || []).filter(
      (s) => !isSyntheticTestVolunteerRecord(s)
    ),
    notifications: [],
    hourLogs: (officerPayload?.submissions || []).filter(
      (h) => !isSyntheticTestVolunteerRecord(h)
    ),
    chapters: [],
    chapterDirectory: cdSnap
      ? cdSnap.docs
          .map((d) => d.data() as ChapterDirectoryEntry)
          .filter((c) => !isSyntheticTestVolunteerRecord({ chapterName: c.chapterName }))
      : [],
    reachEntries: rSnap ? rSnap.docs.map((d) => d.data() as GeographicReachEntry) : [],
    publishedWorks: pwSnap
      ? pwSnap.docs.map((d) => d.data() as PublishedWork)
      : officerPayload?.publishedWorks || [],
  };
}

export async function updateAdminRecordStatus(
  collectionName: 'partnership_requests' | 'volunteer_signups' | 'suggestions' | 'hour_logs',
  id: string,
  field: 'status' | 'notificationStatus',
  value: string
): Promise<void> {
  const path = `${collectionName}/${id}`;
  try {
    await updateDoc(doc(db, collectionName, id), { [field]: value });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteAdminRecord(
  collectionName: 'partnership_requests' | 'suggestions',
  docId: string
): Promise<void> {
  const path = `${collectionName}/${docId}`;
  try {
    await deleteDoc(doc(db, collectionName, docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function verifyHourLogAndCheckMilestone(
  log: HourLog,
  allMemberLogs: HourLog[]
): Promise<{
  nextStatus: 'pending' | 'verified';
  milestoneReached: number | null;
  goalReached: boolean;
  certificateSentTo: string | null;
}> {
  const nextStatus = log.status === 'verified' ? 'pending' : 'verified';
  await updateAdminRecordStatus('hour_logs', log.id, 'status', nextStatus);

  if (nextStatus !== 'verified') {
    return {
      nextStatus,
      milestoneReached: null,
      goalReached: false,
      certificateSentTo: null,
    };
  }

  const prevVerified = allMemberLogs
    .filter((item) => item.uid === log.uid && item.id !== log.id && item.status === 'verified')
    .reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
  const newVerified = roundHours(prevVerified + (Number(log.hours) || 0));

  let memberGoalHours: number | undefined;
  let memberEmail = (log.submitterEmail || '').trim();
  try {
    const memberSnap = await getDoc(doc(db, 'members', log.uid));
    if (memberSnap.exists()) {
      const mData = memberSnap.data() as Partial<MemberProfile>;
      if (typeof mData.goalHours === 'number') memberGoalHours = mData.goalHours;
      if (!memberEmail && typeof mData.email === 'string') memberEmail = mData.email.trim();
    }
  } catch {
    // Use submitterEmail fallback if profile lookup is unavailable
  }

  const trigger = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: prevVerified,
    nextVerifiedHours: newVerified,
    goalHours: memberGoalHours,
  });

  const prevMs = getMilestoneSummary(prevVerified).currentTier;
  const newMs = getMilestoneSummary(newVerified).currentTier;
  const milestoneReached =
    trigger.reachedMilestones[trigger.reachedMilestones.length - 1] ??
    (newMs > prevMs ? newMs : null);

  if (newMs > prevMs) {
    await dispatchAutomatedNotification({
      channel: 'Monthly Member Reports',
      senderName: log.memberName,
      senderEmail: ADMIN_EMAIL,
      detailTitle: `Milestone Reached: ${log.memberName} (${newMs} Verified Hours)`,
      summary: `${log.memberName} reached the ${newMs}-hour verified service milestone with All Hearts United for Health.`,
      fields: {
        memberUid: log.uid,
        memberName: log.memberName,
        milestoneHours: `${newMs}`,
        totalVerifiedHours: newVerified.toFixed(2),
      },
    });
  }

  let certificateSentTo: string | null = null;
  if (trigger.shouldIssueIndividualCertificate && memberEmail.includes('@')) {
    try {
      await sendCertificateEmail({
        recipientEmail: memberEmail,
        templateId: 'individual_hours',
        volunteerName: log.memberName,
        chapterName: '',
        leaderName: '',
        hours: trigger.awardedHoursDisplay,
        dateIssued: formatCertificateDate(),
      });
      certificateSentTo = memberEmail;
    } catch (certErr) {
      console.warn('Auto goal/milestone certificate send failed:', certErr);
    }
  }

  return {
    nextStatus,
    milestoneReached,
    goalReached: trigger.newlyReachedGoal,
    certificateSentTo,
  };
}

export async function denyHourLogWithReason(
  log: HourLog,
  reason: string
): Promise<void> {
  const path = `hour_logs/${log.id}`;
  try {
    await updateDoc(doc(db, 'hour_logs', log.id), {
      status: 'denied',
      aiVerdict: 'denied',
      aiFeedback: reason.trim().slice(0, 1500),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function dispatchSystemTestRunEmail(
  summary: string
): Promise<'queued' | 'emailed'> {
  const res = await dispatchAutomatedNotification({
    channel: 'System Test Runs',
    senderName: 'Website System Test Runner',
    senderEmail: ADMIN_EMAIL,
    detailTitle: 'All Hearts United End-to-End Verification',
    summary,
    fields: {
      testMode: true,
      sampleApplicant: 'Jane Doe',
      sampleLocation: 'Dallas, TX, USA',
      recipient: ADMIN_EMAIL,
    },
  });
  return res.deliveryStatus;
}

export async function runDryRunAiReview(params: {
  opportunityTitle: string;
  category: HourCategory;
  claimedHours: number;
  quantityOrDuration?: number;
  projectUrl: string;
  submissionText: string;
  notes?: string;
  supervisor?: string;
  instagramOptIn?: boolean;
  publicationConsent?: '' | 'anonymous' | 'first_name' | 'full_name' | 'internal_only';
  copyrightTermsAccepted?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
  images?: Array<{ base64: string; mimeType: string }>;
  pdfFiles?: Array<{ name: string; base64: string }>;
  attachedFileNames?: string[];
  activeTrack?: VolunteerTrack | null;
  trackTutorials?: string[];
  trackRules?: string[];
  trackRestrictions?: string[];
  memberName?: string;
}): Promise<AiReviewVerdict> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/review-submission', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({
      opportunityTitle: params.opportunityTitle,
      category: params.category,
      claimedHours: roundHours(params.claimedHours),
      quantityOrDuration: params.quantityOrDuration || 1,
      projectUrl: params.projectUrl || '',
      submissionText: params.submissionText || '',
      notes: params.notes || '',
      supervisor: params.supervisor || '',
      instagramOptIn: Boolean(params.instagramOptIn),
      publicationConsent: params.publicationConsent || '',
      copyrightTermsAccepted: Boolean(params.copyrightTermsAccepted),
      imageBase64: params.imageBase64 || params.images?.[0]?.base64 || '',
      imageMimeType: params.imageMimeType || params.images?.[0]?.mimeType || '',
      images: params.images || [],
      pdfFiles: params.pdfFiles || [],
      attachedFileNames: params.attachedFileNames || [],
      trackTutorials: params.trackTutorials || params.activeTrack?.tutorials || [],
      trackRules: params.trackRules || params.activeTrack?.rules || [],
      trackRestrictions:
        params.trackRestrictions || params.activeTrack?.restrictions || [],
      memberName: params.memberName || 'Sample Review Submission',
      isDryRun: true,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    verdict?: AiReviewVerdict;
  };
  if (!res.ok || !json.verdict) {
    throw new Error(json.error || 'AI Reviewer test run failed.');
  }
  return json.verdict;
}

export type FounderTestEmailTemplateType =
  | 'full_test_run'
  | 'welcome_certificate_preview'
  | 'event_opportunity_preview'
  | 'denial_preview'
  | 'approval_preview'
  | 'signup_preview'
  | 'biweekly_preview'
  | 'event_blast_preview'
  | 'custom';

export async function sendFounderTestEmail(params: {
  to: string;
  templateType: FounderTestEmailTemplateType;
  customSubject?: string;
  customBody?: string;
  sampleMemberName?: string;
  sampleCategory?: string;
}): Promise<{
  emailed: boolean;
  reason?: string;
  smtpConfigured?: boolean;
  volunteerRecipientCount?: number;
  recipientEmail: string;
  previewSubject: string;
  previewText: string;
  previewHtml: string;
  attachedPdfFilename?: string;
  attachedPdfBase64?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/test-email', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    emailed?: boolean;
    reason?: string;
    smtpConfigured?: boolean;
    volunteerRecipientCount?: number;
    recipientEmail?: string;
    previewSubject?: string;
    previewText?: string;
    previewHtml?: string;
    attachedPdfFilename?: string;
    attachedPdfBase64?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not dispatch test email.');
  }

  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    const notifId = sanitizeId('testmail');
    try {
      await setDoc(doc(db, 'email_notifications', notifId), {
        id: notifId,
        channel: 'Test Emails',
        subject: (json.previewSubject || '[TEST EMAIL]').slice(0, 160),
        recipientEmail: (json.recipientEmail || params.to).slice(0, 120),
        senderName: 'Officer Email Test Tool',
        senderEmail: ADMIN_EMAIL,
        summary: (json.previewText || 'Test email dispatched from Officer Portal').slice(0, 600),
        deliveryStatus: 'queued',
        createdAt: serverTimestamp(),
      });
      if (json.emailed) {
        await updateDoc(doc(db, 'email_notifications', notifId), {
          deliveryStatus: 'emailed',
        });
      }
    } catch (err) {
      console.warn('Could not log test email notification:', err);
    }
  }

  return {
    emailed: Boolean(json.emailed),
    reason: json.reason,
    smtpConfigured: Boolean(json.smtpConfigured),
    volunteerRecipientCount: Number(json.volunteerRecipientCount ?? 0),
    recipientEmail: json.recipientEmail || params.to,
    previewSubject: json.previewSubject || '[TEST EMAIL]',
    previewText: json.previewText || '',
    previewHtml: json.previewHtml || '',
    attachedPdfFilename: json.attachedPdfFilename,
    attachedPdfBase64: json.attachedPdfBase64,
  };
}

export async function sendMonthlyMemberReportEmail(
  report: MonthlyMemberReport
): Promise<{ emailed: boolean; reason?: string; recipientEmail: string }> {
  const { subject } = buildNotificationMetadata(
    'Monthly Member Reports',
    'Website Operations',
    report.monthLabel
  );

  const headers = await getAuthHeaders();
  let res: Response | null = null;
  try {
    res = await fetch('/api/monthly-report', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        monthKey: report.monthKey,
        monthLabel: report.monthLabel,
        subject,
        htmlBody: report.htmlBody,
        plainTextBody: report.plainTextBody,
      }),
    });
  } catch {
    res = null;
  }

  let json: {
    ok?: boolean;
    error?: string;
    emailed?: boolean;
    reason?: string;
    recipientEmail?: string;
  };

  if (isNonJsonBackendFallback(res) || !res) {
    json = {
      emailed: false,
      reason:
        'Direct SMTP relay is unavailable on static hosting — click "Open in Email App" or "Download CSV" below.',
      recipientEmail: ADMIN_EMAIL,
    };
  } else {
    const parsed = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      emailed?: boolean;
      reason?: string;
      recipientEmail?: string;
    };
    if (!res.ok) {
      throw new Error(parsed.error || 'Could not reach the website email report endpoint.');
    }
    json = parsed;
  }

  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    const notifId = sanitizeId('mrep');
    try {
      await setDoc(doc(db, 'email_notifications', notifId), {
        id: notifId,
        channel: 'Monthly Member Reports',
        subject,
        recipientEmail: ADMIN_EMAIL,
        senderName: 'Website Monthly Report',
        senderEmail: ADMIN_EMAIL,
        summary: `${report.monthLabel}: ${report.totalMembers} members, ${report.countriesReached.length} countries, ${report.statesReached.length} states, ${report.monthVerifiedHours.toFixed(1)} verified hrs.`,
        deliveryStatus: 'queued',
        createdAt: serverTimestamp(),
      });
      if (json.emailed) {
        await updateDoc(doc(db, 'email_notifications', notifId), {
          deliveryStatus: 'emailed',
        });
      }
    } catch (err) {
      console.warn('Could not log monthly member report notification:', err);
    }
  }

  return {
    emailed: Boolean(json.emailed),
    reason: json.reason,
    recipientEmail: json.recipientEmail || ADMIN_EMAIL,
  };
}

export async function sendCadenceBatchEmail(params: {
  mode: 'biweekly' | 'event_mon_thu';
  recipients: Array<{
    name: string;
    email: string;
    selectedActivities?: HourCategory[];
    noPreference?: boolean;
  }>;
  customOpportunityHighlight?: string;
  eventTitle?: string;
  eventDateTime?: string;
  eventLocation?: string;
  eventDescription?: string;
  blastDay?: 'Monday' | 'Thursday';
  flyerLink?: string;
  rsvpUrl?: string;
}): Promise<{
  emailedCount: number;
  skippedNoSmtpCount: number;
  totalRecipients: number;
  mode: 'biweekly' | 'event_mon_thu';
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/cadence-emails', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    emailedCount?: number;
    skippedNoSmtpCount?: number;
    totalRecipients?: number;
    mode?: 'biweekly' | 'event_mon_thu';
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not process cadence email dispatch.');
  }

  const channel: NotificationChannel =
    params.mode === 'biweekly' ? 'Biweekly Opportunities' : 'Event Reminders (Mon/Thu)';
  const notifId = sanitizeId('cadence');
  const totalRecipients = Number(json.totalRecipients) || params.recipients.length;
  const emailedCount = Number(json.emailedCount) || 0;
  try {
    await setDoc(doc(db, 'email_notifications', notifId), {
      id: notifId,
      channel,
      subject: (
        params.mode === 'biweekly'
          ? `[Biweekly Digest] Personalized Opportunities (${totalRecipients} recipients)`
          : `[${params.blastDay || 'Mon/Thu'} Event Reminder] ${params.eventTitle || 'Upcoming Event'} (${totalRecipients} recipients)`
      ).slice(0, 160),
      recipientEmail: ADMIN_EMAIL,
      senderName: 'Founder Cadence Dispatcher',
      senderEmail: ADMIN_EMAIL,
      summary: `Prepared ${totalRecipients} ${params.mode === 'biweekly' ? 'personalized biweekly' : `${params.blastDay || 'Mon/Thu'} event`} emails (${emailedCount} sent via SMTP).`.slice(
        0,
        600
      ),
      deliveryStatus: emailedCount > 0 ? 'emailed' : 'queued',
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Could not log cadence batch notification:', err);
  }

  return {
    emailedCount,
    skippedNoSmtpCount: Number(json.skippedNoSmtpCount) || 0,
    totalRecipients,
    mode: params.mode,
  };
}

export async function uploadFounderMediaFile(
  file: File,
  prefix: string
): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read selected image file.'));
    reader.readAsDataURL(file);
  });

  const compressed = await new Promise<{ base64: string; mimeType: string }>(
    (resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1600;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Browser canvas image resizing is unavailable.'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ base64: outUrl.split(',')[1] || '', mimeType: 'image/jpeg' });
      };
      img.onerror = () => reject(new Error('Selected file is not a supported image.'));
      img.src = dataUrl;
    }
  );

  const headers = await getAuthHeaders();
  const res = await fetch('/api/upload-media', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      base64: compressed.base64,
      mimeType: compressed.mimeType,
      prefix,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    url?: string;
    error?: string;
  };
  if (!res.ok || !json.url) {
    throw new Error(json.error || 'Could not upload website photo or flyer.');
  }
  return json.url;
}

function normalizeClientSponsors(input: unknown): string[] {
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

export async function fetchUpcomingEvents(): Promise<UpcomingEvent[]> {
  let firestoreEvents: UpcomingEvent[] = [];
  try {
    const snap = await getDocs(collection(db, 'upcoming_events'));
    firestoreEvents = snap.docs.map((d) => {
      const data = d.data() as UpcomingEvent;
      return {
        ...data,
        eventType: data.eventType || 'Social Event',
        sponsors: normalizeClientSponsors(data.sponsors),
      };
    });
  } catch (error) {
    console.warn('Error loading Firestore upcoming events:', error);
  }

  let serverEvents: UpcomingEvent[] = [];
  try {
    const res = await fetch('/api/events');
    if (res.ok && !isNonJsonBackendFallback(res)) {
      const json = (await res.json()) as { ok?: boolean; events?: UpcomingEvent[] };
      serverEvents = Array.isArray(json.events)
        ? json.events.map((ev) => ({
            ...ev,
            eventType: ev.eventType || 'Social Event',
            sponsors: normalizeClientSponsors(ev.sponsors),
          }))
        : [];
    }
  } catch {
    // Ignore when offline
  }

  const byId = new Map<string, UpcomingEvent>();
  for (const ev of firestoreEvents) byId.set(ev.id, ev);
  for (const ev of serverEvents) {
    const prev = byId.get(ev.id);
    byId.set(ev.id, {
      ...prev,
      ...ev,
      sponsors:
        ev.sponsors && ev.sponsors.length > 0
          ? ev.sponsors
          : prev?.sponsors || [],
    });
  }
  return Array.from(byId.values());
}

export interface EventEmailBlastSummary {
  attempted: boolean;
  emailedCount: number;
  totalRecipients: number;
  reason?: string;
  previewSubject: string;
  previewText: string;
  recipientEmails: string[];
}

export type SaveUpcomingEventInput = Omit<UpcomingEvent, 'updatedAt'> & {
  notifyVolunteers?: boolean;
  adoptedSuggestionId?: string;
  customEmailNote?: string;
};

export async function saveUpcomingEvent(
  event: SaveUpcomingEventInput
): Promise<{
  event: UpcomingEvent;
  emailNotification?: EventEmailBlastSummary | null;
}> {
  const payload = {
    id: event.id.trim().slice(0, 128),
    title: event.title.trim().slice(0, 140),
    description: event.description.trim().slice(0, 800),
    location: event.location.trim().slice(0, 160),
    eventDateTime:
      event.status === 'coming_soon' ? '' : event.eventDateTime.trim().slice(0, 40),
    status: event.status,
    eventType: (event.eventType === 'Competition' ? 'Competition' : 'Social Event') as EventTypeTag,
    flyerUrl: event.flyerUrl.trim().slice(0, 500),
    flyerLink: event.flyerLink.trim().slice(0, 300),
    rsvpUrl: event.rsvpUrl.trim().slice(0, 300),
    sponsors: normalizeClientSponsors(event.sponsors),
    ...(typeof event.notifyVolunteers === 'boolean'
      ? { notifyVolunteers: event.notifyVolunteers }
      : {}),
    ...(event.adoptedSuggestionId
      ? { adoptedSuggestionId: event.adoptedSuggestionId }
      : {}),
    ...(event.customEmailNote ? { customEmailNote: event.customEmailNote } : {}),
  };

  let savedEvent: UpcomingEvent | undefined;
  let emailNotification: EventEmailBlastSummary | null | undefined = null;

  const headers = await getAuthHeaders();
  let res: Response | null = null;
  try {
    res = await fetch('/api/events', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
  } catch {
    res = null;
  }

  if (res && !isNonJsonBackendFallback(res)) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      event?: UpcomingEvent;
      emailNotification?: EventEmailBlastSummary | null;
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Unable to save event.');
    }
    savedEvent = json.event;
    emailNotification = json.emailNotification ?? null;
  }

  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      await setDoc(doc(db, 'upcoming_events', event.id), {
        id: payload.id,
        title: payload.title,
        description: payload.description,
        location: payload.location,
        eventDateTime: payload.eventDateTime,
        status: payload.status,
        eventType: payload.eventType,
        flyerUrl: payload.flyerUrl,
        flyerLink: payload.flyerLink,
        rsvpUrl: payload.rsvpUrl,
        sponsors: payload.sponsors,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Firestore upcoming_events write note:', error);
    }
  }

  return {
    event: savedEvent || event,
    emailNotification,
  };
}

export async function notifyVolunteersForEvent(params: {
  eventId: string;
  customMessage?: string;
}): Promise<{
  event?: UpcomingEvent;
  emailNotification: EventEmailBlastSummary;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/events/notify-volunteers', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    event?: UpcomingEvent;
    emailNotification?: EventEmailBlastSummary;
  };
  if (!res.ok || !json.ok || !json.emailNotification) {
    throw new Error(json.error || 'Could not send volunteer notification emails.');
  }
  return {
    event: json.event,
    emailNotification: json.emailNotification,
  };
}

export async function deleteUpcomingEvent(eventId: string): Promise<void> {
  const headers = await getAuthHeaders();
  try {
    const res = await fetch(`/api/events/${encodeURIComponent(eventId)}`, {
      method: 'DELETE',
      headers,
      credentials: 'same-origin',
    });
    if (!isNonJsonBackendFallback(res) && !res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Unable to delete event.');
    }
  } catch (err) {
    if (err instanceof Error && err.message !== 'Failed to fetch') {
      throw err;
    }
    console.warn('Server event delete skipped:', err);
  }
  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      await deleteDoc(doc(db, 'upcoming_events', eventId));
    } catch (error) {
      console.warn('Firestore upcoming_events delete note:', error);
    }
  }
}

const STATIC_SPONSORS_KEY = 'ahu_sponsors_v1';

function readStaticSponsors(): SponsorRecord[] {
  try {
    const raw = localStorage.getItem(STATIC_SPONSORS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SponsorRecord[]) : [];
  } catch {
    return [];
  }
}

function writeStaticSponsors(list: SponsorRecord[]): void {
  try {
    localStorage.setItem(STATIC_SPONSORS_KEY, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchSponsors(): Promise<SponsorRecord[]> {
  let firestoreSponsors: SponsorRecord[] = [];
  try {
    const snap = await getDocs(collection(db, 'sponsors'));
    firestoreSponsors = snap.docs.map((d) => d.data() as SponsorRecord);
  } catch (error) {
    console.warn('Error loading Firestore sponsors:', error);
  }

  let serverSponsors: SponsorRecord[] = [];
  let gotServerResponse = false;
  try {
    const res = await fetch('/api/sponsors');
    if (res.ok && !isNonJsonBackendFallback(res)) {
      const json = (await res.json()) as { ok?: boolean; sponsors?: SponsorRecord[] };
      serverSponsors = Array.isArray(json.sponsors) ? json.sponsors : [];
      gotServerResponse = true;
    }
  } catch {
    // Ignore when offline
  }

  const localSponsors = gotServerResponse ? [] : readStaticSponsors();
  const byId = new Map<string, SponsorRecord>();
  for (const sp of firestoreSponsors) {
    if (sp?.id) byId.set(sp.id, sp);
  }
  for (const sp of localSponsors) {
    if (sp?.id) byId.set(sp.id, { ...byId.get(sp.id), ...sp });
  }
  for (const sp of serverSponsors) {
    if (sp?.id) byId.set(sp.id, { ...byId.get(sp.id), ...sp });
  }
  return Array.from(byId.values()).sort((a, b) =>
    String(b.createdAtIso || '').localeCompare(String(a.createdAtIso || ''))
  );
}

export type SaveSponsorInput = Omit<SponsorRecord, 'updatedAt' | 'createdAtIso'> & {
  createdAtIso?: string;
};

export async function saveSponsor(input: SaveSponsorInput): Promise<SponsorRecord> {
  const cleanId = input.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const nowIso = new Date().toISOString();
  const payload: SponsorRecord = {
    id: cleanId || `spn_${Date.now()}`,
    sponsorName: input.sponsorName.trim().slice(0, 140),
    eventId: (input.eventId || '').trim().slice(0, 128),
    eventName: (input.eventName || 'General / All Events').trim().slice(0, 160),
    contribution: input.contribution.trim().slice(0, 800),
    createdByOfficerName: (
      input.createdByOfficerName ||
      auth.currentUser?.displayName ||
      ''
    )
      .trim()
      .slice(0, 100),
    createdAtIso: (input.createdAtIso || nowIso).trim().slice(0, 40),
  };

  let savedSponsor: SponsorRecord | undefined;
  const headers = await getAuthHeaders();
  let res: Response | null = null;
  try {
    res = await fetch('/api/sponsors', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(payload),
    });
  } catch {
    res = null;
  }

  if (res && !isNonJsonBackendFallback(res)) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      sponsor?: SponsorRecord;
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Unable to save sponsor.');
    }
    savedSponsor = json.sponsor;
  } else {
    const current = readStaticSponsors().filter((sp) => sp.id !== payload.id);
    writeStaticSponsors([payload, ...current]);
  }

  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      await setDoc(doc(db, 'sponsors', payload.id), {
        id: payload.id,
        sponsorName: payload.sponsorName,
        eventId: payload.eventId || '',
        eventName: payload.eventName,
        contribution: payload.contribution,
        createdByOfficerName: payload.createdByOfficerName || '',
        createdAtIso: payload.createdAtIso,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      console.warn('Firestore sponsors write note:', error);
    }
  }

  return savedSponsor || payload;
}

export async function deleteSponsor(sponsorId: string): Promise<void> {
  const headers = await getAuthHeaders();
  try {
    const res = await fetch(`/api/sponsors/${encodeURIComponent(sponsorId)}`, {
      method: 'DELETE',
      headers,
      credentials: 'same-origin',
    });
    if (isNonJsonBackendFallback(res)) {
      writeStaticSponsors(readStaticSponsors().filter((sp) => sp.id !== sponsorId));
    } else if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(json.error || 'Unable to delete sponsor.');
    }
  } catch (err) {
    if (err instanceof Error && err.message !== 'Failed to fetch') {
      throw err;
    }
    writeStaticSponsors(readStaticSponsors().filter((sp) => sp.id !== sponsorId));
  }

  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      await deleteDoc(doc(db, 'sponsors', sponsorId));
    } catch (error) {
      console.warn('Firestore sponsors delete note:', error);
    }
  }
}

export async function fetchSiteMedia(): Promise<SiteMediaItem[]> {
  try {
    const snap = await getDocs(collection(db, 'site_media'));
    return snap.docs.map((d) => d.data() as SiteMediaItem);
  } catch (error) {
    console.warn('Error loading site media:', error);
    return [];
  }
}

export async function saveSiteMedia(
  media: Omit<SiteMediaItem, 'updatedAt'>
): Promise<void> {
  const path = `site_media/${media.id}`;
  try {
    await setDoc(doc(db, 'site_media', media.id), {
      id: media.id.trim().slice(0, 128),
      label: media.label.trim().slice(0, 100),
      imageUrl: media.imageUrl.trim().slice(0, 500),
      altText: media.altText.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteSiteMedia(mediaId: string): Promise<void> {
  const path = `site_media/${mediaId}`;
  try {
    await deleteDoc(doc(db, 'site_media', mediaId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function fetchPreRegisteredMembersFromDb(): Promise<
  PreRegisteredMember[]
> {
  try {
    const snap = await getDocs(collection(db, 'pre_registered_members'));
    return snap.docs.map((d) => d.data() as PreRegisteredMember);
  } catch (error) {
    console.warn('Error loading pre_registered_members:', error);
    return [];
  }
}

export async function savePreRegisteredMemberRecords(
  records: PreRegisteredMember[]
): Promise<void> {
  if (records.length === 0) return;
  const path = 'pre_registered_members';
  try {
    const batch = writeBatch(db);
    for (const rec of records.slice(0, 200)) {
      const id = (rec.id || sanitizeId('pre')).slice(0, 128);
      batch.set(doc(db, 'pre_registered_members', id), {
        id,
        fullName: rec.fullName.trim().slice(0, 100),
        email: normalizeMemberEmail(rec.email).slice(0, 120),
        altEmails: (rec.altEmails || [])
          .map((e) => normalizeMemberEmail(e).slice(0, 120))
          .filter(Boolean)
          .slice(0, 5),
        location: (rec.location || 'Not listed').trim().slice(0, 140),
        state: (rec.state || '').trim().slice(0, 60),
        country: (rec.country || '').trim().slice(0, 60),
        roleOrTrack: (rec.roleOrTrack || 'Existing Member').trim().slice(0, 80),
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchPublishedWorks(): Promise<PublishedWork[]> {
  try {
    const snap = await getDocs(collection(db, 'published_works'));
    const works = snap.docs.map((d) => d.data() as PublishedWork);
    return works.sort((a, b) =>
      (b.publishedAtIso || '').localeCompare(a.publishedAtIso || '')
    );
  } catch (error) {
    console.warn('Error loading published works:', error);
    return [];
  }
}

export async function publishHourLogWork(log: HourLog): Promise<PublishedWork> {
  if (!canPublishHourLogWork(log) || !isWebsitePublishOptIn(log.publicationConsent)) {
    throw new Error(
      'Cannot publish: the author must opt in to website publication and accept the Copyright Terms & Conditions first.'
    );
  }
  const cleanSourceId = log.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
  const workId = `pub_${cleanSourceId}`.slice(0, 128);
  const path = `published_works/${workId}`;
  const publishedAtIso = new Date().toISOString();

  const payload: PublishedWork = {
    id: workId,
    sourceHourLogId: cleanSourceId,
    title: log.opportunityTitle.trim().slice(0, 140),
    category: log.category,
    authorDisplay: resolvePublishedAuthorCredit(log.memberName, log.publicationConsent),
    content: (log.submissionText || '').trim().slice(0, 8000),
    projectUrl: (log.projectUrl || '').trim().slice(0, 300),
    publicationConsent: log.publicationConsent,
    copyrightTermsAccepted: true,
    publishedAtIso,
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'published_works', workId), payload);
    return payload;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function unpublishWork(workId: string): Promise<void> {
  const path = `published_works/${workId}`;
  try {
    await deleteDoc(doc(db, 'published_works', workId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function sendCertificateEmail(params: {
  recipientEmail: string;
  templateId: CertificateTemplateId;
  volunteerName: string;
  chapterName: string;
  leaderName: string;
  hours: number;
  dateIssued: string;
}): Promise<{
  emailed: boolean;
  reason?: string;
  recipientEmail: string;
  subject: string;
}> {
  const doRequest = async (forceRefresh: boolean) => {
    const headers = await getAuthHeaders();
    if (forceRefresh && auth.currentUser) {
      const fresh = await auth.currentUser.getIdToken(true).catch(() => null);
      if (fresh) headers.Authorization = `Bearer ${fresh}`;
    }
    return fetch('/api/send-certificate', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  };
  let res = await doRequest(false);
  if ((res.status === 401 || res.status === 403) && auth.currentUser) {
    res = await doRequest(true);
  }
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    emailed?: boolean;
    reason?: string;
    recipientEmail?: string;
    subject?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not dispatch certificate email.');
  }

  const built = buildCertificateContent(params);
  const subject = (
    json.subject ||
    `[Official Certificate] ${built.badgeTitle} — ${built.primaryRecipient}`
  ).slice(0, 160);
  const targetEmail = (json.recipientEmail || params.recipientEmail).slice(0, 120);

  const notifId = sanitizeId('certmail');
  try {
    await setDoc(doc(db, 'email_notifications', notifId), {
      id: notifId,
      channel: 'Certificates',
      subject,
      recipientEmail: targetEmail,
      senderName: 'Founder Certificate Studio',
      senderEmail: ADMIN_EMAIL,
      summary: `${built.badgeTitle} issued for ${built.primaryRecipient} (${built.dateIssued}).`.slice(
        0,
        600
      ),
      deliveryStatus: 'queued',
      createdAt: serverTimestamp(),
    });
    if (json.emailed) {
      await updateDoc(doc(db, 'email_notifications', notifId), {
        deliveryStatus: 'emailed',
      });
    }
  } catch (err) {
    console.warn('Could not log certificate email notification:', err);
  }

  return {
    emailed: Boolean(json.emailed),
    reason: json.reason,
    recipientEmail: targetEmail,
    subject,
  };
}

export async function sendPreviewTemplateEmail(params: {
  toEmail: string;
  subject: string;
  text: string;
  html: string;
  templateId: string;
  isPractice: boolean;
  volunteerName?: string;
  chapterName?: string;
  leaderName?: string;
  hours?: number;
}): Promise<{
  emailed: boolean;
  reason?: string;
  recipientEmail: string;
  subject: string;
  previewText?: string;
  previewHtml?: string;
  attachedPdfFilename?: string;
  attachedPdfBase64?: string;
}> {
  const doRequest = async (forceRefresh: boolean) => {
    const headers = await getAuthHeaders();
    if (forceRefresh && auth.currentUser) {
      const fresh = await auth.currentUser.getIdToken(true).catch(() => null);
      if (fresh) headers.Authorization = `Bearer ${fresh}`;
    }
    return fetch('/api/admin/send-preview-email', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  };
  let res = await doRequest(false);
  if ((res.status === 401 || res.status === 403) && auth.currentUser) {
    res = await doRequest(true);
  }
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    emailed?: boolean;
    reason?: string;
    recipientEmail?: string;
    subject?: string;
    previewText?: string;
    previewHtml?: string;
    attachedPdfFilename?: string;
    attachedPdfBase64?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not send email preview.');
  }
  return {
    emailed: Boolean(json.emailed),
    reason: json.reason,
    recipientEmail: json.recipientEmail || params.toEmail,
    subject: json.subject || params.subject,
    previewText: json.previewText,
    previewHtml: json.previewHtml,
    attachedPdfFilename: json.attachedPdfFilename,
    attachedPdfBase64: json.attachedPdfBase64,
  };
}

export async function triggerAutoCertificateEmail(params: {
  templateId: 'volunteer_welcome' | 'individual_hours';
  volunteerName: string;
  hours?: number;
  triggerReason?: string;
}): Promise<{ emailed: boolean; recipientEmail: string; subject: string } | null> {
  try {
    const userEmail = auth.currentUser?.email || '';
    if (!userEmail || !auth.currentUser?.emailVerified) return null;

    const headers = await getAuthHeaders();
    const res = await fetch('/api/auto-certificate', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        templateId: params.templateId,
        volunteerName: params.volunteerName,
        hours: params.hours ?? 0,
        dateIssued: formatCertificateDate(),
        triggerReason: params.triggerReason || '',
      }),
    });
    if (!res.ok) return null;

    const json = (await res.json().catch(() => ({}))) as {
      emailed?: boolean;
      recipientEmail?: string;
      subject?: string;
    };

    const built = buildCertificateContent({
      templateId: params.templateId,
      volunteerName: params.volunteerName,
      hours: params.hours ?? 0,
    });
    const subject = (
      json.subject ||
      `[Official Certificate] ${built.badgeTitle} — ${built.primaryRecipient}`
    ).slice(0, 160);
    const targetEmail = (json.recipientEmail || userEmail).slice(0, 120);

    const notifId = sanitizeId('autocert');
    try {
      await setDoc(doc(db, 'email_notifications', notifId), {
        id: notifId,
        channel: 'Certificates',
        subject,
        recipientEmail: targetEmail,
        senderName: 'Automated Certificate System',
        senderEmail: ADMIN_EMAIL,
        summary: `Auto-issued ${built.badgeTitle} for ${built.primaryRecipient} (${params.triggerReason || 'member_trigger'}).`.slice(
          0,
          600
        ),
        deliveryStatus: 'queued',
        createdAt: serverTimestamp(),
      });
      if (json.emailed && isFounderAdminEmail(userEmail)) {
        await updateDoc(doc(db, 'email_notifications', notifId), {
          deliveryStatus: 'emailed',
        });
      }
    } catch (logErr) {
      console.warn('Could not log auto certificate audit entry:', logErr);
    }

    return {
      emailed: Boolean(json.emailed),
      recipientEmail: targetEmail,
      subject,
    };
  } catch (err) {
    console.warn('Auto certificate trigger skipped:', err);
    return null;
  }
}

// =========================================================================
// SOCIAL EVENT RSVPs, ARCADE LEADERBOARD, RETENTION ANALYTICS & OFFICER PORTAL
// =========================================================================

export async function submitSocialEventRsvp(params: {
  eventId: string;
  eventTitle: string;
  eventType: EventTypeTag;
  memberName: string;
  memberEmail: string;
  notes?: string;
}): Promise<{ rsvp: EventRsvpRecord; confirmationEmailSent: boolean }> {
  if (
    isSyntheticTestEmail(params.memberEmail) ||
    isSyntheticTestVolunteerRecord({
      email: params.memberEmail,
      memberName: params.memberName,
    })
  ) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }
  let res: Response | null = null;
  try {
    res = await fetch('/api/events/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
      body: JSON.stringify(params),
    });
  } catch {
    res = null;
  }

  const syncRsvpSignup = () => {
    void syncMemberSignupToFirestore({
      email: params.memberEmail,
      displayName: params.memberName,
      signupSource: 'volunteer_signup',
    });
    upsertStaticMemberAccountRecord({
      email: params.memberEmail,
      displayName: params.memberName,
    });
  };

  if (!isNonJsonBackendFallback(res) && res) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      rsvp?: EventRsvpRecord;
      confirmationEmailSent?: boolean;
    };
    if (!res.ok || !json.rsvp) {
      throw new Error(json.error || 'Could not save event RSVP.');
    }
    syncRsvpSignup();
    return {
      rsvp: json.rsvp,
      confirmationEmailSent: Boolean(json.confirmationEmailSent),
    };
  }

  const cleanName = params.memberName.trim().slice(0, 80);
  const cleanEmail = params.memberEmail.trim().toLowerCase().slice(0, 120);
  if (cleanName.length < 2 || !cleanEmail.includes('@')) {
    throw new Error('Valid full name and email address are required to RSVP.');
  }
  syncRsvpSignup();
  return {
    rsvp: {
      id: sanitizeId('rsvp'),
      eventId: params.eventId,
      eventTitle: params.eventTitle,
      eventType: params.eventType,
      memberName: cleanName,
      memberEmail: cleanEmail,
      notes: params.notes,
      status: 'pending_confirmation',
      createdAtIso: new Date().toISOString(),
    },
    confirmationEmailSent: false,
  };
}

const STATIC_LEADERBOARD_STORAGE_KEY = 'ahu_static_leaderboard_v1';

function loadStaticLeaderboard(): GameScoreEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage?.getItem(STATIC_LEADERBOARD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as GameScoreEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchArcadeLeaderboardScores(
  gameId?: ArcadeGameId
): Promise<GameScoreEntry[]> {
  try {
    const qs = gameId ? `?gameId=${encodeURIComponent(gameId)}` : '';
    const res = await fetch(`/api/games/scores${qs}`);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as { ok?: boolean; scores?: GameScoreEntry[] };
      if (Array.isArray(json.scores)) return json.scores;
    }
  } catch {
    // Fallback below for static builds
  }
  const local = loadStaticLeaderboard();
  const filtered = gameId ? local.filter((s) => s.gameId === gameId) : local;
  return filtered.sort((a, b) => b.score - a.score).slice(0, 20);
}

export async function submitArcadeLeaderboardScore(params: {
  playerName: string;
  gameId: ArcadeGameId;
  score: number;
}): Promise<{ saved: GameScoreEntry; leaderboard: GameScoreEntry[]; isPersonalBest: boolean }> {
  try {
    const res = await fetch('/api/games/scores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'AHU-Client' },
      body: JSON.stringify(params),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (contentType.includes('application/json')) {
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        saved?: GameScoreEntry;
        leaderboard?: GameScoreEntry[];
        isPersonalBest?: boolean;
      };
      if (res.ok && json.saved) {
        return {
          saved: json.saved,
          leaderboard: json.leaderboard || [],
          isPersonalBest: Boolean(json.isPersonalBest),
        };
      }
      if (res.status >= 400 && res.status < 404) {
        throw new Error(json.error || 'Could not submit game score.');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Player name')) {
      throw err;
    }
    // Fallback below for static hosting
  }

  const list = loadStaticLeaderboard();
  const cleanName = params.playerName.trim().slice(0, 40) || 'Heart Player';
  const cleanScore = Math.max(0, Math.round(Number(params.score) || 0));
  const nowIso = new Date().toISOString();
  const idx = list.findIndex(
    (s) => s.gameId === params.gameId && s.playerName.toLowerCase() === cleanName.toLowerCase()
  );
  let isPersonalBest = true;
  let saved: GameScoreEntry;
  if (idx >= 0) {
    if (cleanScore >= list[idx].score) {
      saved = { ...list[idx], playerName: cleanName, score: cleanScore, updatedAtIso: nowIso };
      list[idx] = saved;
    } else {
      isPersonalBest = false;
      saved = list[idx];
    }
  } else {
    saved = {
      id: `loc_score_${Date.now()}`,
      gameId: params.gameId,
      playerName: cleanName,
      score: cleanScore,
      updatedAtIso: nowIso,
    };
    list.push(saved);
  }
  list.sort((a, b) => b.score - a.score || b.updatedAtIso.localeCompare(a.updatedAtIso));
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(STATIC_LEADERBOARD_STORAGE_KEY, JSON.stringify(list.slice(0, 100)));
    } catch {
      // ignore
    }
  }
  return {
    saved,
    leaderboard: list.filter((s) => s.gameId === params.gameId).slice(0, 15),
    isPersonalBest,
  };
}

const STATIC_ANALYTICS_STORAGE_KEY = 'ahu_static_analytics_v1';

interface StaticAnalyticsVisitorRecord {
  visitorId: string;
  firstSeenIso: string;
  lastSeenIso: string;
  visitCount: number;
  daysActive: string[];
  everSignedIn: boolean;
}

interface StaticAnalyticsDayBucket {
  date: string;
  views: number;
  visitorIds: string[];
  signedInVisitorIds: string[];
}

interface StaticAnalyticsStore {
  visitors: Record<string, StaticAnalyticsVisitorRecord>;
  dailyViews: Record<string, StaticAnalyticsDayBucket>;
}

function loadStaticAnalyticsStore(): StaticAnalyticsStore {
  if (typeof window === 'undefined') return { visitors: {}, dailyViews: {} };
  try {
    const raw = window.localStorage?.getItem(STATIC_ANALYTICS_STORAGE_KEY);
    if (!raw) return { visitors: {}, dailyViews: {} };
    const parsed = JSON.parse(raw) as Partial<StaticAnalyticsStore>;
    return {
      visitors: parsed?.visitors && typeof parsed.visitors === 'object' ? parsed.visitors : {},
      dailyViews:
        parsed?.dailyViews && typeof parsed.dailyViews === 'object' ? parsed.dailyViews : {},
    };
  } catch {
    return { visitors: {}, dailyViews: {} };
  }
}

function recordStaticAnalyticsVisit(visitorId: string, signedIn: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const store = loadStaticAnalyticsStore();
    const nowIso = new Date().toISOString();
    const dateKey = nowIso.slice(0, 10);
    const safeId =
      String(visitorId || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 64) || `anon_${Date.now().toString(36)}`;

    const existing = store.visitors[safeId];
    if (existing) {
      existing.lastSeenIso = nowIso;
      existing.visitCount += 1;
      if (!existing.daysActive.includes(dateKey)) {
        existing.daysActive.push(dateKey);
        existing.daysActive = existing.daysActive.slice(-90);
      }
      if (signedIn) existing.everSignedIn = true;
      store.visitors[safeId] = existing;
    } else {
      store.visitors[safeId] = {
        visitorId: safeId,
        firstSeenIso: nowIso,
        lastSeenIso: nowIso,
        visitCount: 1,
        daysActive: [dateKey],
        everSignedIn: signedIn,
      };
    }

    const daily = store.dailyViews[dateKey] || {
      date: dateKey,
      views: 0,
      visitorIds: [],
      signedInVisitorIds: [],
    };
    daily.views += 1;
    if (!daily.visitorIds.includes(safeId)) daily.visitorIds.push(safeId);
    if (signedIn && !daily.signedInVisitorIds.includes(safeId)) {
      daily.signedInVisitorIds.push(safeId);
    }
    store.dailyViews[dateKey] = daily;
    window.localStorage?.setItem(STATIC_ANALYTICS_STORAGE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

function computeStaticRetentionAnalytics(now: Date = new Date()): AnalyticsRetentionSummary {
  const store = loadStaticAnalyticsStore();
  const visitors = Object.values(store.visitors);
  const dailyList = Object.values(store.dailyViews);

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

  const dailyTrend = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 3600 * 1000);
    const key = d.toISOString().slice(0, 10);
    const rec = store.dailyViews[key];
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
  const trackingSinceIso =
    sortedDayKeys[0] || (earliestVisitorFirstSeen ? earliestVisitorFirstSeen.slice(0, 10) : undefined);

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
  };
}

interface FirestoreVisitorSessionDoc {
  visitorId: string;
  firstSeenIso: string;
  lastSeenIso: string;
  visitCount: number;
  daysActive: string[];
  everSignedIn: boolean;
}

interface FirestoreMemberJoinDoc {
  id: string;
  displayName: string;
  signupSource: string;
  locationLabel?: string;
  joinedAtIso?: string;
}

export function computeRetentionAnalyticsFromVisitorDocs(
  rawVisitors: FirestoreVisitorSessionDoc[],
  now: Date = new Date()
): AnalyticsRetentionSummary {
  const visitors = (rawVisitors || []).filter(
    (v) => v && typeof v.visitorId === 'string' && v.visitorId.length > 0
  );
  const totalUniqueVisitors = visitors.length;
  const totalPageViews = visitors.reduce(
    (sum, v) => sum + Math.max(1, Math.floor(Number(v.visitCount) || 1)),
    0
  );

  const signedInVisitors = visitors.filter((v) => Boolean(v.everSignedIn));
  const anonymousVisitors = visitors.filter((v) => !v.everSignedIn);

  const isReturning = (v: FirestoreVisitorSessionDoc) =>
    (Number(v.visitCount) || 1) >= 2 ||
    (Array.isArray(v.daysActive) && v.daysActive.length >= 2);

  const returningVisitorsTotal = visitors.filter(isReturning).length;
  const returningSignedInVisitors = signedInVisitors.filter(isReturning).length;
  const returningAnonymousVisitors = anonymousVisitors.filter(isReturning).length;

  const sevenDaysAgoMs = now.getTime() - 7 * 24 * 3600 * 1000;
  const fourteenDaysAgoMs = now.getTime() - 14 * 24 * 3600 * 1000;

  const activeLast7Days = visitors.filter((v) => {
    const ms = Date.parse(v.lastSeenIso || '');
    return Number.isFinite(ms) && ms >= sevenDaysAgoMs;
  }).length;
  const activeLast14Days = visitors.filter((v) => {
    const ms = Date.parse(v.lastSeenIso || '');
    return Number.isFinite(ms) && ms >= fourteenDaysAgoMs;
  }).length;

  const singleVisit = visitors.filter((v) => (Number(v.visitCount) || 1) <= 1).length;
  const twoToThreeVisits = visitors.filter((v) => {
    const c = Number(v.visitCount) || 1;
    return c >= 2 && c <= 3;
  }).length;
  const fourPlusVisits = visitors.filter((v) => (Number(v.visitCount) || 1) >= 4).length;

  const dailyBuckets: Record<
    string,
    { views: number; visitorIds: Set<string>; signedInVisitorIds: Set<string> }
  > = {};
  for (const v of visitors) {
    const fallbackDay = (v.lastSeenIso || v.firstSeenIso || '').slice(0, 10);
    const activeDays = Array.from(
      new Set(
        (Array.isArray(v.daysActive) && v.daysActive.length > 0
          ? v.daysActive
          : fallbackDay
            ? [fallbackDay]
            : []
        )
          .map((d) => String(d).slice(0, 10))
          .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
      )
    );
    const lastDay =
      (/^\d{4}-\d{2}-\d{2}$/.test(fallbackDay) ? fallbackDay : activeDays[activeDays.length - 1]) ||
      '';
    const totalV = Math.max(1, Math.floor(Number(v.visitCount) || 1));
    const extraViews = Math.max(0, totalV - Math.max(1, activeDays.length));

    for (const dayKey of activeDays) {
      if (!dailyBuckets[dayKey]) {
        dailyBuckets[dayKey] = {
          views: 0,
          visitorIds: new Set<string>(),
          signedInVisitorIds: new Set<string>(),
        };
      }
      const b = dailyBuckets[dayKey];
      b.views += 1 + (dayKey === lastDay ? extraViews : 0);
      b.visitorIds.add(v.visitorId);
      if (v.everSignedIn) b.signedInVisitorIds.add(v.visitorId);
    }
  }

  const dailyTrend = [];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(now.getTime() - i * 24 * 3600 * 1000);
    const key = d.toISOString().slice(0, 10);
    const rec = dailyBuckets[key];
    const uniqueCount = rec?.visitorIds.size || 0;
    const signedCount = rec?.signedInVisitorIds.size || 0;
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
  for (const [dayKey, rec] of Object.entries(dailyBuckets)) {
    const monthKey = dayKey.slice(0, 7);
    if (!monthBuckets[monthKey]) {
      monthBuckets[monthKey] = {
        views: 0,
        visitorIds: new Set<string>(),
        signedInVisitorIds: new Set<string>(),
      };
    }
    const b = monthBuckets[monthKey];
    b.views += rec.views;
    for (const id of rec.visitorIds) b.visitorIds.add(id);
    for (const id of rec.signedInVisitorIds) b.signedInVisitorIds.add(id);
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

  const sortedDayKeys = Object.keys(dailyBuckets).sort();
  const earliestFirstSeen = visitors
    .map((v) => v.firstSeenIso)
    .filter(Boolean)
    .sort()[0];
  const trackingSinceIso =
    sortedDayKeys[0] || (earliestFirstSeen ? earliestFirstSeen.slice(0, 10) : undefined);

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
  };
}

export async function syncVisitorSessionToFirestore(
  visitorId: string,
  signedIn: boolean
): Promise<void> {
  try {
    const safeId = String(visitorId || '')
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 64);
    if (!safeId) return;

    const nowIso = new Date().toISOString().slice(0, 30);
    const dateKey = nowIso.slice(0, 10);
    const ref = doc(db, 'visitor_sessions', safeId);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, {
        visitorId: safeId,
        firstSeenIso: nowIso,
        lastSeenIso: nowIso,
        visitCount: 1,
        daysActive: [dateKey],
        everSignedIn: Boolean(signedIn),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data() as Partial<FirestoreVisitorSessionDoc>;
      const prevCount = Math.max(1, Math.floor(Number(existing.visitCount) || 1));
      const prevDays = Array.isArray(existing.daysActive)
        ? existing.daysActive.map((d) => String(d).trim()).filter(Boolean)
        : [];
      const nextDays = prevDays.includes(dateKey)
        ? prevDays.slice(-90)
        : [...prevDays, dateKey].slice(-90);
      await updateDoc(ref, {
        lastSeenIso: nowIso,
        visitCount: Math.min(100000, prevCount + 1),
        daysActive: nextDays,
        everSignedIn: Boolean(existing.everSignedIn || signedIn),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn('Visitor session Firestore sync skipped:', err);
  }
}

export async function recordAnalyticsVisitToServer(
  visitorId: string,
  signedIn: boolean
): Promise<void> {
  recordStaticAnalyticsVisit(visitorId, signedIn);
  void syncVisitorSessionToFirestore(visitorId, signedIn);
  try {
    await fetch('/api/analytics/visit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId, signedIn }),
    });
  } catch {
    // Non-blocking visitor analytics
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ahu:visitor-recorded'));
  }
}

function pickEarliestJoinIso(a?: string, b?: string): string {
  const cleanA = (a || '').trim();
  const cleanB = (b || '').trim();
  if (!cleanA) return cleanB;
  if (!cleanB) return cleanA;
  const msA = Date.parse(cleanA);
  const msB = Date.parse(cleanB);
  if (Number.isFinite(msA) && Number.isFinite(msB)) {
    return msA <= msB ? cleanA : cleanB;
  }
  return cleanA;
}

function mergeMemberAccountLists(
  baseList: AdminMemberAccountEntry[],
  cloudEntries: AdminMemberAccountEntry[],
  joinOverrides?: Record<string, AdminJoinOverride>
): AdminMemberAccountEntry[] {
  const byKey = new Map<string, AdminMemberAccountEntry>();
  const keyFor = (entry: AdminMemberAccountEntry): string => {
    const cleanEmail = entry.email ? normalizeMemberEmail(entry.email) || entry.email.trim().toLowerCase() : '';
    return cleanEmail ? makeMemberJoinId(cleanEmail) : entry.id;
  };

  for (const item of [...baseList, ...cloudEntries]) {
    if (isSyntheticTestVolunteerRecord(item)) continue;
    const cleanEmail = item.email
      ? normalizeMemberEmail(item.email) || item.email.trim().toLowerCase()
      : '';
    if (cleanEmail) {
      if (isSyntheticTestEmail(cleanEmail)) continue;
      if (findPreRegisteredMemberByEmail(cleanEmail)) continue;
      if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) continue;
    }
    const key = keyFor(item);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, item);
    } else {
      const prevEdited = Boolean(prev.adminEditedAtIso);
      const prevNameGeneric =
        !prev.displayName ||
        prev.displayName === 'Community Member' ||
        prev.displayName === 'Heart Member';
      byKey.set(key, {
        ...prev,
        ...item,
        id: prev.id || item.id,
        email: prev.email || item.email,
        displayName:
          prevEdited || !prevNameGeneric ? prev.displayName : item.displayName || prev.displayName,
        location: prevEdited ? prev.location : prev.location || item.location,
        track: prevEdited ? prev.track || item.track : prev.track || item.track,
        goalHours: prevEdited ? prev.goalHours || item.goalHours : prev.goalHours || item.goalHours,
        signupSource: prev.signupSource || item.signupSource,
        createdAtIso: prevEdited
          ? prev.createdAtIso || item.createdAtIso
          : pickEarliestJoinIso(prev.createdAtIso, item.createdAtIso),
        lastLoginAtIso: prev.lastLoginAtIso || item.lastLoginAtIso,
        hasPasswordSet: Boolean(prev.hasPasswordSet || item.hasPasswordSet),
        adminEditedAtIso: prev.adminEditedAtIso || item.adminEditedAtIso,
      });
    }
  }

  const mergedOverrides = {
    ...getStaticJoinOverrides(),
    ...(joinOverrides || {}),
  };
  for (const [key, entry] of byKey.entries()) {
    const ov = mergedOverrides[key] || mergedOverrides[entry.id];
    if (ov && (!entry.adminEditedAtIso || ov.adminEditedAtIso > entry.adminEditedAtIso)) {
      byKey.set(key, {
        ...entry,
        displayName: ov.displayName || entry.displayName,
        location: ov.location !== undefined ? ov.location : entry.location,
        createdAtIso: ov.createdAtIso || entry.createdAtIso,
        adminEditedAtIso: ov.adminEditedAtIso,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) =>
    (b.createdAtIso || '').localeCompare(a.createdAtIso || '')
  );
}

function backfillLocalMembersToCloud(entries: AdminMemberAccountEntry[]): void {
  for (const m of entries) {
    const cleanEmail = m.email ? (normalizeMemberEmail(m.email) || m.email).trim().toLowerCase() : '';
    if (!cleanEmail || !cleanEmail.includes('@')) continue;
    if (isSyntheticTestEmail(cleanEmail) || isSyntheticTestVolunteerRecord(m)) continue;
    if (m.preRegistered || findPreRegisteredMemberByEmail(cleanEmail)) continue;
    if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) continue;
    const src: 'self_registered' | 'volunteer_signup' | 'chapter_application' | 'google' =
      m.signupSource === 'volunteer_signup'
        ? 'volunteer_signup'
        : m.signupSource === 'chapter_application'
          ? 'chapter_application'
          : m.signupSource === 'google'
            ? 'google'
            : 'self_registered';
    ensureMemberJoinSyncedOnce({
      email: cleanEmail,
      displayName: m.displayName,
      signupSource: src,
      location: m.location,
      joinedAtIso: m.createdAtIso || undefined,
    });
  }
}

async function backfillCloudMembersToServerAndLocal(
  cloudEntries: AdminMemberAccountEntry[]
): Promise<void> {
  const toSyncToServer: Array<{
    email: string;
    displayName?: string;
    location?: string;
    joinedAtIso?: string;
    signupSource?: string;
  }> = [];

  for (const c of cloudEntries) {
    const cleanEmail = c.email ? (normalizeMemberEmail(c.email) || c.email).trim().toLowerCase() : '';
    if (!cleanEmail || !cleanEmail.includes('@')) continue;
    if (isSyntheticTestEmail(cleanEmail) || isSyntheticTestVolunteerRecord(c)) continue;
    if (c.preRegistered || findPreRegisteredMemberByEmail(cleanEmail)) continue;
    if (isAnyOfficerRole(resolveOfficerRole(cleanEmail, DEFAULT_OFFICER_ROSTER))) continue;

    upsertStaticMemberAccountRecord({
      email: cleanEmail,
      displayName: c.displayName,
      location: c.location,
      joinedAtIso: c.createdAtIso || undefined,
    });

    const srvKey = `ahu_cloud_srv_synced_${hashEmailKey(cleanEmail)}`;
    try {
      if (typeof window !== 'undefined' && window.sessionStorage?.getItem(srvKey) === '1') {
        continue;
      }
    } catch {
      // ignore sessionStorage error
    }
    toSyncToServer.push({
      email: cleanEmail,
      displayName: c.displayName,
      location: c.location,
      joinedAtIso: c.createdAtIso || undefined,
      signupSource: c.signupSource,
    });
  }

  if (toSyncToServer.length === 0) return;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/admin/sync-member-join', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ members: toSyncToServer }),
    });
    if (!isNonJsonBackendFallback(res) && res.ok) {
      for (const item of toSyncToServer) {
        try {
          if (typeof window !== 'undefined') {
            window.sessionStorage?.setItem(`ahu_cloud_srv_synced_${hashEmailKey(item.email)}`, '1');
          }
        } catch {
          // ignore
        }
      }
    }
  } catch {
    // non-blocking when running on static hosting
  }
}

async function fetchCloudAnalyticsAndJoinedMembers(): Promise<{
  cloudAnalytics: AnalyticsRetentionSummary | null;
  cloudJoinedMembers: AdminMemberAccountEntry[];
}> {
  let cloudAnalytics: AnalyticsRetentionSummary | null = null;
  const cloudJoinedMembers: AdminMemberAccountEntry[] = [];

  try {
    const vSnap = await getDocs(query(collection(db, 'visitor_sessions'), limit(500)));
    if (!vSnap.empty) {
      const docs = vSnap.docs.map((d) => d.data() as FirestoreVisitorSessionDoc);
      cloudAnalytics = computeRetentionAnalyticsFromVisitorDocs(docs);
    }
  } catch (err) {
    console.warn('Firestore visitor_sessions read note:', err);
  }

  try {
    const jSnap = await getDocs(query(collection(db, 'member_join_events'), limit(500)));
    for (const d of jSnap.docs) {
      const row = d.data() as Partial<FirestoreMemberJoinDoc>;
      if (!row.id) continue;
      cloudJoinedMembers.push({
        id: row.id,
        email: '',
        altEmails: [],
        displayName: row.displayName || 'Community Member',
        role: 'member',
        preRegistered: false,
        hasPasswordSet:
          row.signupSource === 'self_registered' || row.signupSource === 'google',
        signupSource: row.signupSource || 'self_registered',
        location: row.locationLabel || '',
        createdAtIso: row.joinedAtIso || '',
        lastLoginAtIso: row.joinedAtIso || '',
      });
    }
  } catch (err) {
    console.warn('Firestore member_join_events read note:', err);
  }

  // Enrich with full PII emails & backfill historical records when Executive Admin is signed in via Firebase Auth
  if (auth.currentUser && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      const [vsSnap, mSnap, chapSnap, notifSnap] = await Promise.all([
        getDocs(query(collection(db, 'volunteer_signups'), limit(500))),
        getDocs(query(collection(db, 'members'), limit(500))),
        getDocs(query(collection(db, 'chapter_applications'), limit(500))),
        getDocs(query(collection(db, 'email_notifications'), limit(500))),
      ]);
      const toIso = (val: { toDate?: () => Date } | string | undefined): string =>
        typeof val === 'string'
          ? val
          : val && typeof val.toDate === 'function'
            ? val.toDate().toISOString()
            : '';

      for (const d of vsSnap.docs) {
        const vs = d.data() as Partial<VolunteerSignup> & {
          createdAt?: { toDate?: () => Date } | string;
        };
        const em = (vs.email || '').trim();
        if (!em.includes('@')) continue;
        if (isSyntheticTestEmail(em) || isSyntheticTestVolunteerRecord(vs)) {
          void deleteDoc(doc(db, 'volunteer_signups', d.id)).catch(() => {});
          void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(em))).catch(() => {});
          continue;
        }
        const createdIso = toIso(vs.createdAt);
        const source = vs.id?.startsWith('vreg_') ? 'self_registered' : 'volunteer_signup';
        ensureMemberJoinSyncedOnce({
          email: em,
          displayName: vs.fullName || 'Community Member',
          signupSource: source,
          location: vs.location || '',
          joinedAtIso: createdIso || undefined,
        });
        cloudJoinedMembers.push({
          id: makeMemberJoinId(em),
          email: em,
          altEmails: [],
          displayName: vs.fullName || 'Community Member',
          role: 'member',
          preRegistered: false,
          hasPasswordSet: Boolean(vs.id?.startsWith('vreg_')),
          signupSource: source,
          location: vs.location || '',
          createdAtIso: createdIso,
          lastLoginAtIso: createdIso,
        });
      }
      for (const d of mSnap.docs) {
        const m = d.data() as Partial<MemberProfile> & {
          createdAt?: { toDate?: () => Date } | string;
        };
        const em = (m.email || '').trim();
        if (!em.includes('@')) continue;
        if (isSyntheticTestEmail(em) || isSyntheticTestVolunteerRecord(m)) {
          void deleteDoc(doc(db, 'members', d.id)).catch(() => {});
          void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(em))).catch(() => {});
          continue;
        }
        const createdIso = toIso(m.createdAt);
        ensureMemberJoinSyncedOnce({
          email: em,
          displayName: m.displayName || 'Community Member',
          signupSource: 'google',
          location: m.location || '',
          joinedAtIso: createdIso || undefined,
          track: m.track,
        });
        cloudJoinedMembers.push({
          id: makeMemberJoinId(em),
          email: em,
          altEmails: [],
          displayName: m.displayName || 'Community Member',
          role: 'member',
          preRegistered: false,
          hasPasswordSet: true,
          signupSource: 'google',
          location: m.location || '',
          createdAtIso: createdIso,
          lastLoginAtIso: createdIso,
        });
      }
      for (const d of chapSnap.docs) {
        const ch = d.data() as Partial<ChapterApplication> & {
          createdAt?: { toDate?: () => Date } | string;
        };
        const em = (ch.applicantEmail || '').trim();
        if (!em.includes('@')) continue;
        if (isSyntheticTestEmail(em) || isSyntheticTestVolunteerRecord(ch)) {
          void deleteDoc(doc(db, 'chapter_applications', d.id)).catch(() => {});
          void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(em))).catch(() => {});
          continue;
        }
        const createdIso = toIso(ch.createdAt);
        ensureMemberJoinSyncedOnce({
          email: em,
          displayName: ch.applicantName || 'Chapter Founder',
          signupSource: 'chapter_application',
          location: ch.location || '',
          joinedAtIso: createdIso || undefined,
        });
        cloudJoinedMembers.push({
          id: makeMemberJoinId(em),
          email: em,
          altEmails: [],
          displayName: ch.applicantName || 'Chapter Founder',
          role: 'member',
          preRegistered: false,
          hasPasswordSet: false,
          signupSource: 'chapter_application',
          location: ch.location || '',
          createdAtIso: createdIso,
          lastLoginAtIso: createdIso,
        });
      }
      for (const d of notifSnap.docs) {
        const n = d.data() as Partial<EmailNotification> & {
          createdAt?: { toDate?: () => Date } | string;
        };
        const em = (n.senderEmail || '').trim();
        if (isSyntheticTestEmail(em) || isSyntheticTestVolunteerRecord(n)) {
          void deleteDoc(doc(db, 'email_notifications', d.id)).catch(() => {});
          if (em.includes('@')) {
            void deleteDoc(doc(db, 'member_join_events', makeMemberJoinId(em))).catch(() => {});
          }
          continue;
        }
        if (
          n.channel !== 'Volunteer & Research Sign-ups' &&
          n.channel !== 'Chapter Applications'
        ) {
          continue;
        }
        if (!em.includes('@')) continue;
        const createdIso = toIso(n.createdAt);
        const src =
          n.channel === 'Chapter Applications' ? 'chapter_application' : 'volunteer_signup';
        ensureMemberJoinSyncedOnce({
          email: em,
          displayName: n.senderName || 'Community Member',
          signupSource: src,
          joinedAtIso: createdIso || undefined,
        });
        cloudJoinedMembers.push({
          id: makeMemberJoinId(em),
          email: em,
          altEmails: [],
          displayName: n.senderName || 'Community Member',
          role: 'member',
          preRegistered: false,
          hasPasswordSet: false,
          signupSource: src,
          location: '',
          createdAtIso: createdIso,
          lastLoginAtIso: createdIso,
        });
      }
    } catch {
      // Ignore if Firebase Auth session doesn't hold admin claim
    }
  }

  return {
    cloudAnalytics,
    cloudJoinedMembers: cloudJoinedMembers.filter((m) => !isSyntheticTestVolunteerRecord(m)),
  };
}

export function mergeExecutiveAnalytics(
  primary: AnalyticsRetentionSummary | null,
  cloud: AnalyticsRetentionSummary | null
): AnalyticsRetentionSummary | null {
  if (!cloud || cloud.totalUniqueVisitors === 0) return primary;
  if (!primary || primary.totalUniqueVisitors === 0) return cloud;
  if (
    cloud.totalUniqueVisitors > primary.totalUniqueVisitors ||
    (cloud.totalUniqueVisitors === primary.totalUniqueVisitors &&
      cloud.totalPageViews >= primary.totalPageViews)
  ) {
    return {
      ...cloud,
      lastBiweeklyReportSentIso:
        primary.lastBiweeklyReportSentIso || cloud.lastBiweeklyReportSentIso,
    };
  }
  return primary;
}

export function subscribeLiveVisitorAnalytics(
  onAnalytics: (analytics: AnalyticsRetentionSummary) => void,
  onError?: (error: Error) => void
): () => void {
  const path = 'visitor_sessions';
  const liveQuery = query(collection(db, path), limit(500));
  return onSnapshot(
    liveQuery,
    (snapshot) => {
      const docs = snapshot.docs.map((d) => d.data() as FirestoreVisitorSessionDoc);
      const computed = computeRetentionAnalyticsFromVisitorDocs(docs);
      const localFallback = computeStaticRetentionAnalytics();
      const merged = mergeExecutiveAnalytics(localFallback, computed);
      if (merged) {
        onAnalytics(merged);
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError?.(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
      }
    }
  );
}

export async function fetchLiveOfficerAnalytics(): Promise<AnalyticsRetentionSummary | null> {
  let serverAnalytics: AnalyticsRetentionSummary | null = null;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/officer/analytics-live', {
      headers,
      credentials: 'same-origin',
    });
    if (res.ok) {
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        analytics?: AnalyticsRetentionSummary;
      };
      if (json.ok && json.analytics) {
        serverAnalytics = json.analytics;
      }
    }
  } catch {
    // Non-blocking fallback to Firestore + local metrics
  }

  let cloudAnalytics: AnalyticsRetentionSummary | null = null;
  try {
    const vSnap = await getDocs(query(collection(db, 'visitor_sessions'), limit(500)));
    if (!vSnap.empty) {
      const docs = vSnap.docs.map((d) => d.data() as FirestoreVisitorSessionDoc);
      cloudAnalytics = computeRetentionAnalyticsFromVisitorDocs(docs);
    }
  } catch {
    // Non-blocking
  }

  const localAnalytics = computeStaticRetentionAnalytics();
  const bestPrimary = mergeExecutiveAnalytics(localAnalytics, serverAnalytics);
  return mergeExecutiveAnalytics(bestPrimary, cloudAnalytics);
}

export interface OfficerDashboardPayload {
  officer: AppSessionUser;
  capabilities: {
    canAccessResearchPublishing: boolean;
    canAccessFunFactPortal: boolean;
    canReviewVolunteerHours: boolean;
    canReviewSuggestions: boolean;
    canManageEventAttendance: boolean;
    canCreateOrManageEvents: boolean;
    canAccessExecutiveAdmin: boolean;
    canViewMemberDirectory?: boolean;
  };
  submissions: HourLog[];
  suggestions: CommunitySuggestion[];
  eventIdeas?: CommunitySuggestion[];
  publishedWorks: PublishedWork[];
  funFacts: FunFact[];
  events: UpcomingEvent[];
  eventRsvps: EventRsvpRecord[];
  auditLogs: OfficerAuditLog[];
  roster: OfficerAccountConfig[];
  analytics: AnalyticsRetentionSummary | null;
  newMembersJoined?: AdminMemberAccountEntry[];
  joinOverrides?: Record<string, AdminJoinOverride>;
  memberContacts?: OfficerMemberContact[];
  googleFormStatus?: GoogleFormSyncStatus | null;
  googleFormResponses?: GoogleFormResponseRecord[];
}

export async function fetchOfficerDashboardData(): Promise<OfficerDashboardPayload> {
  const headers = await getAuthHeaders();
  let res: Response | null = null;
  try {
    res = await fetch('/api/officer/dashboard-data', {
      headers,
      credentials: 'same-origin',
    });
  } catch {
    res = null;
  }

  if (!isNonJsonBackendFallback(res) && res) {
    const json = (await res.json().catch(() => ({}))) as OfficerDashboardPayload & {
      ok?: boolean;
      error?: string;
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Officer sign-in required.');
    }
    if (json.capabilities?.canAccessExecutiveAdmin) {
      backfillLocalMembersToCloud(json.newMembersJoined || []);
      const { cloudAnalytics, cloudJoinedMembers } =
        await fetchCloudAnalyticsAndJoinedMembers();
      void backfillCloudMembersToServerAndLocal(cloudJoinedMembers);
      return {
        ...json,
        submissions: (json.submissions || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
        suggestions: (json.suggestions || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
        eventIdeas: (json.eventIdeas || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
        eventRsvps: (json.eventRsvps || []).filter(
          (r) => !isSyntheticTestVolunteerRecord({ email: r.memberEmail, memberName: r.memberName })
        ),
        memberContacts: (json.memberContacts || []).filter((c) => !isSyntheticTestVolunteerRecord(c)),
        googleFormResponses: (json.googleFormResponses || []).filter(
          (g) => !isSyntheticTestVolunteerRecord(g)
        ),
        analytics: mergeExecutiveAnalytics(json.analytics, cloudAnalytics),
        newMembersJoined: mergeMemberAccountLists(
          json.newMembersJoined || [],
          cloudJoinedMembers,
          json.joinOverrides
        ),
      };
    }
    return {
      ...json,
      submissions: (json.submissions || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
      suggestions: (json.suggestions || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
      eventIdeas: (json.eventIdeas || []).filter((s) => !isSyntheticTestVolunteerRecord(s)),
      eventRsvps: (json.eventRsvps || []).filter(
        (r) => !isSyntheticTestVolunteerRecord({ email: r.memberEmail, memberName: r.memberName })
      ),
      memberContacts: (json.memberContacts || []).filter((c) => !isSyntheticTestVolunteerRecord(c)),
      googleFormResponses: (json.googleFormResponses || []).filter(
        (g) => !isSyntheticTestVolunteerRecord(g)
      ),
    };
  }

  const localUser =
    (await fetchCurrentServerSession().catch(() => null)) ||
    (auth.currentUser
      ? {
          uid: auth.currentUser.uid,
          email: auth.currentUser.email || '',
          displayName: auth.currentUser.displayName || auth.currentUser.email || 'Officer',
          emailVerified: auth.currentUser.emailVerified,
          authProvider: 'email_password' as const,
          role: resolveOfficerRole(auth.currentUser.email, DEFAULT_OFFICER_ROSTER),
        }
      : null);

  if (!localUser || !isAnyOfficerRole(localUser.role)) {
    throw new Error('Officer sign-in required.');
  }

  const isExec = canAccessExecutiveAdmin(localUser.role);
  const canResearch = canAccessResearchPublishingPortal(localUser.role);
  const canFunFacts = canAccessFunFactPortal(localUser.role);
  const canEvents = canManageEventAttendance(localUser.role);
  const canCreateEvents = isAnyOfficerRole(localUser.role);

  const localAnalytics = isExec ? computeStaticRetentionAnalytics() : null;
  const localNewMembers = isExec ? getStaticNewMembersJoined() : [];
  if (isExec) {
    backfillLocalMembersToCloud(localNewMembers);
  }

  const [cloudData, fsPublishedWorks, fsFunFacts, fsEvents] = await Promise.all([
    isExec
      ? fetchCloudAnalyticsAndJoinedMembers()
      : Promise.resolve({ cloudAnalytics: null, cloudJoinedMembers: [] as AdminMemberAccountEntry[] }),
    canResearch ? fetchPublishedWorks().catch(() => []) : Promise.resolve([]),
    canFunFacts ? fetchFunFacts().catch(() => []) : Promise.resolve([]),
    canCreateEvents ? fetchUpcomingEvents().catch(() => []) : Promise.resolve([]),
  ]);

  if (isExec) {
    void backfillCloudMembersToServerAndLocal(cloudData.cloudJoinedMembers);
  }

  let fsSubmissions: HourLog[] = [];
  let fsSuggestions: CommunitySuggestion[] = [];
  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    try {
      const [hSnap, sSnap] = await Promise.all([
        getDocs(query(collection(db, 'hour_logs'), limit(300))),
        getDocs(query(collection(db, 'suggestions'), limit(300))),
      ]);
      for (const d of hSnap.docs) {
        const h = d.data() as HourLog;
        if (isSyntheticTestVolunteerRecord(h)) {
          void deleteDoc(doc(db, 'hour_logs', d.id)).catch(() => {});
        } else {
          fsSubmissions.push(h);
        }
      }
      for (const d of sSnap.docs) {
        const s = d.data() as CommunitySuggestion;
        if (isSyntheticTestVolunteerRecord(s)) {
          void deleteDoc(doc(db, 'suggestions', d.id)).catch(() => {});
        } else {
          fsSuggestions.push(s);
        }
      }
    } catch {
      // ignore if Firebase Auth user doesn't hold admin claim
    }
  }

  return {
    officer: localUser,
    capabilities: {
      canAccessResearchPublishing: canResearch,
      canAccessFunFactPortal: canFunFacts,
      canReviewVolunteerHours: canReviewVolunteerHours(localUser.role),
      canReviewSuggestions: canReviewSuggestions(localUser.role),
      canManageEventAttendance: canEvents,
      canCreateOrManageEvents: canCreateEvents,
      canAccessExecutiveAdmin: isExec,
      canViewMemberDirectory: canViewMemberDirectory(localUser.role),
    },
    submissions: fsSubmissions,
    suggestions: fsSuggestions,
    eventIdeas: fsSuggestions.filter((s) => s.category === 'Community Event Idea'),
    publishedWorks: fsPublishedWorks,
    funFacts: fsFunFacts,
    events: fsEvents,
    eventRsvps: [],
    auditLogs: [],
    roster: DEFAULT_OFFICER_ROSTER,
    analytics: isExec
      ? mergeExecutiveAnalytics(localAnalytics, cloudData.cloudAnalytics)
      : null,
    newMembersJoined: isExec
      ? mergeMemberAccountLists(localNewMembers, cloudData.cloudJoinedMembers)
      : [],
    memberContacts: [],
    googleFormStatus: null,
    googleFormResponses: [],
  };
}

export async function submitOfficerReviewDecision(params: {
  submissionId: string;
  decision: 'verified' | 'denied';
  reason?: string;
  awardedHours?: number;
}): Promise<{ submission?: HourLog; audit?: OfficerAuditLog }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/review-decision', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    submission?: HourLog;
    audit?: OfficerAuditLog;
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not record officer decision.');
  }

  if (
    json.submission &&
    auth.currentUser?.emailVerified &&
    isFounderAdminEmail(auth.currentUser.email)
  ) {
    try {
      const sub = json.submission;
      await updateDoc(doc(db, 'hour_logs', params.submissionId), {
        status: sub.status,
        hours: sub.hours,
        ...(typeof sub.requestedHours === 'number'
          ? { requestedHours: sub.requestedHours }
          : {}),
        ...(sub.officerDecisionNote
          ? { officerDecisionNote: sub.officerDecisionNote }
          : {}),
        ...(sub.reviewedByOfficerName
          ? { reviewedByOfficerName: sub.reviewedByOfficerName }
          : {}),
        ...(sub.reviewedByOfficerEmail
          ? { reviewedByOfficerEmail: sub.reviewedByOfficerEmail }
          : {}),
        ...(sub.reviewedByOfficerRole
          ? { reviewedByOfficerRole: sub.reviewedByOfficerRole }
          : {}),
        ...(sub.reviewedAtIso ? { reviewedAtIso: sub.reviewedAtIso } : {}),
      });
    } catch {
      // Server JSON record is already persisted even if doc doesn't live in Firestore
    }
  }

  return { submission: json.submission, audit: json.audit };
}

export async function publishWorkViaOfficer(params: {
  submissionId?: string;
  workInput?: Partial<PublishedWork>;
}): Promise<{ work: PublishedWork; publishedWorks: PublishedWork[] }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/publish-work', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    work?: PublishedWork;
    publishedWorks?: PublishedWork[];
  };
  if (!res.ok || !json.work) {
    throw new Error(json.error || 'Could not publish work.');
  }
  return { work: json.work, publishedWorks: json.publishedWorks || [] };
}

export async function unpublishWorkViaOfficer(workId: string): Promise<PublishedWork[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/unpublish-work', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({ workId }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    publishedWorks?: PublishedWork[];
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not unpublish work.');
  }
  return json.publishedWorks || [];
}

export async function promoteFunFactViaOfficer(params: {
  fact: string;
  sourceCitation: string;
  category: string;
  suggestionId?: string;
  suggestedByName?: string;
  suggestedByEmail?: string;
  scheduleMode?: 'today' | 'next' | 'queue';
}): Promise<{
  funFact: FunFact;
  funFacts: FunFact[];
  creditEmailSent?: boolean;
  creditEmailReason?: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/fun-facts/promote', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    funFact?: FunFact;
    funFacts?: FunFact[];
    creditEmailSent?: boolean;
    creditEmailReason?: string;
  };
  if (!res.ok || !json.funFact) {
    throw new Error(json.error || 'Could not promote fun fact.');
  }
  return {
    funFact: json.funFact,
    funFacts: json.funFacts || [],
    creditEmailSent: Boolean(json.creditEmailSent),
    creditEmailReason: json.creditEmailReason,
  };
}

export async function decideSuggestionViaOfficer(params: {
  suggestionId: string;
  status: 'reviewed' | 'adopted' | 'archived';
  note?: string;
}): Promise<CommunitySuggestion> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/suggestions/decide', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    suggestion?: CommunitySuggestion;
  };
  if (!res.ok || !json.suggestion) {
    throw new Error(json.error || 'Could not update suggestion status.');
  }
  return json.suggestion;
}

export async function updateEventAttendanceViaOfficer(params: {
  rsvpId: string;
  status: 'confirmed' | 'attended' | 'cancelled';
}): Promise<EventRsvpRecord> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/events/attendance', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    rsvp?: EventRsvpRecord;
  };
  if (!res.ok || !json.rsvp) {
    throw new Error(json.error || 'Could not update attendee status.');
  }
  return json.rsvp;
}

export async function updateOfficerRosterViaAdmin(
  updates: Array<{ id: string; emails: string[] }>
): Promise<OfficerAccountConfig[]> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/roster-config', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({ updates }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    roster?: OfficerAccountConfig[];
  };
  if (!res.ok || !json.roster) {
    throw new Error(json.error || 'Could not update officer directory.');
  }
  return json.roster;
}

export async function createOfficerInviteViaAdmin(
  targetEmail: string
): Promise<{ code: string; preview: string; expiresAtIso: string; targetEmail: string }> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/officer/create-invite', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({ targetEmail }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    code?: string;
    preview?: string;
    expiresAtIso?: string;
    targetEmail?: string;
  };
  if (!res.ok || !json.code) {
    throw new Error(json.error || 'Could not generate invite code.');
  }
  return {
    code: json.code,
    preview: json.preview || '',
    expiresAtIso: json.expiresAtIso || '',
    targetEmail: json.targetEmail || targetEmail,
  };
}

export async function sendBiweeklyExecutiveReportNow(): Promise<{
  emailed: boolean;
  reason?: string;
  recipients: string[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/reports/biweekly/send', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    emailed?: boolean;
    reason?: string;
    recipients?: string[];
  };
  if (!res.ok) {
    throw new Error(json.error || 'Could not send biweekly executive report.');
  }
  return {
    emailed: Boolean(json.emailed),
    reason: json.reason,
    recipients: json.recipients || [],
  };
}

export async function fetchServerPublishedWorks(): Promise<PublishedWork[]> {
  try {
    const res = await fetch('/api/published-works');
    if (!res.ok) return [];
    const json = (await res.json()) as { ok?: boolean; works?: PublishedWork[] };
    return Array.isArray(json.works) ? json.works : [];
  } catch {
    return [];
  }
}

export async function fetchServerFunFacts(): Promise<FunFact[]> {
  try {
    const res = await fetch('/api/fun-facts');
    if (!res.ok) return [];
    const json = (await res.json()) as { ok?: boolean; facts?: FunFact[] };
    return Array.isArray(json.facts) ? json.facts : [];
  } catch {
    return [];
  }
}

export async function fetchAdminMemberAccounts(
  searchQuery?: string
): Promise<{
  summary: AdminMemberAccountsSummary;
  accounts: AdminMemberAccountEntry[];
}> {
  const headers = await getAuthHeaders();
  const qs = searchQuery?.trim() ? `?q=${encodeURIComponent(searchQuery.trim())}` : '';
  let res: Response | null = null;
  try {
    res = await fetch(`/api/admin/member-accounts${qs}`, {
      headers,
      credentials: 'same-origin',
    });
  } catch {
    res = null;
  }

  let base: {
    summary: AdminMemberAccountsSummary;
    accounts: AdminMemberAccountEntry[];
  };

  if (isNonJsonBackendFallback(res) || !res) {
    base = getStaticAdminMemberAccounts(searchQuery);
  } else {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      summary?: AdminMemberAccountsSummary;
      accounts?: AdminMemberAccountEntry[];
    };
    if (!res.ok || !json.ok || !json.summary) {
      throw new Error(json.error || 'Could not load member accounts summary.');
    }
    base = {
      summary: json.summary,
      accounts: (Array.isArray(json.accounts) ? json.accounts : []).filter(
        (a) => a.preRegistered || !isSyntheticTestVolunteerRecord(a)
      ),
    };
  }

  backfillLocalMembersToCloud(base.accounts);

  const { cloudJoinedMembers } = await fetchCloudAnalyticsAndJoinedMembers();
  if (cloudJoinedMembers.length === 0) {
    return base;
  }
  void backfillCloudMembersToServerAndLocal(cloudJoinedMembers);

  const existingKeys = new Set<string>();
  const enrichedBaseAccounts = base.accounts.map((acc) => {
    existingKeys.add(acc.id);
    if (acc.email) {
      existingKeys.add(makeMemberJoinId(acc.email));
    }
    for (const alt of acc.altEmails || []) {
      existingKeys.add(makeMemberJoinId(alt));
    }
    const matchingCloud = cloudJoinedMembers.find(
      (c) =>
        c.id === acc.id ||
        (acc.email && c.id === makeMemberJoinId(acc.email)) ||
        (c.email && acc.email && makeMemberJoinId(c.email) === makeMemberJoinId(acc.email))
    );
    if (!matchingCloud) return acc;
    if (acc.adminEditedAtIso) {
      return acc;
    }
    return {
      ...acc,
      location: acc.location || matchingCloud.location,
      createdAtIso: acc.preRegistered
        ? acc.createdAtIso
        : pickEarliestJoinIso(acc.createdAtIso, matchingCloud.createdAtIso),
    };
  });

  const extraCloud: AdminMemberAccountEntry[] = [];
  for (const c of cloudJoinedMembers) {
    const cKey = c.email ? makeMemberJoinId(c.email) : c.id;
    if (existingKeys.has(cKey) || existingKeys.has(c.id)) continue;
    existingKeys.add(cKey);
    extraCloud.push(c);
  }

  const q = (searchQuery || '').trim().toLowerCase();
  const matchingExtra = q
    ? extraCloud.filter(
        (a) =>
          a.displayName.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          a.location.toLowerCase().includes(q)
      )
    : extraCloud;

  return {
    summary: {
      ...base.summary,
      totalAccounts: base.summary.totalAccounts + extraCloud.length,
      volunteerSignupCount: base.summary.volunteerSignupCount + extraCloud.length,
      passwordActivatedCount:
        base.summary.passwordActivatedCount +
        extraCloud.filter((a) => a.hasPasswordSet).length,
    },
    accounts: [...matchingExtra, ...enrichedBaseAccounts].slice(0, 300),
  };
}

export async function runAdminSignInCheck(params: {
  email?: string;
  action: 'inspect' | 'ensure_account' | 'reset_password_access' | 'run_self_test';
}): Promise<AdminSignInDiagnosticResult> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/check-signin', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify(params),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    result?: AdminSignInDiagnosticResult;
  };
  if (!res.ok || !json.ok || !json.result) {
    throw new Error(json.error || 'Sign-in diagnostic check failed.');
  }
  return json.result;
}

export async function adminUpdateUserProfile(params: AdminUpdateUserInput): Promise<{
  ok: boolean;
  member?: AdminMemberAccountEntry;
  message: string;
}> {
  const cleanName = String(params.displayName || '').trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Please enter a name for this user.');
  }
  const isPreReg = Boolean(
    findPreRegisteredMemberByEmail(params.originalEmail || '') ||
      findPreRegisteredMemberByEmail(params.email || '')
  );
  if (
    !isPreReg &&
    ((params.email && isSyntheticTestEmail(params.email)) || isSyntheticTestName(cleanName))
  ) {
    throw new Error(TEST_VOLUNTEER_REJECT_MESSAGE);
  }

  const headers = await getAuthHeaders();
  let res: Response | null = null;
  try {
    res = await fetch('/api/admin/update-user', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify(params),
    });
  } catch {
    res = null;
  }

  let updatedEntry: AdminMemberAccountEntry | undefined;
  if (!isNonJsonBackendFallback(res) && res) {
    const json = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      member?: AdminMemberAccountEntry;
    };
    if (!res.ok || !json.ok) {
      throw new Error(json.error || 'Could not update user record.');
    }
    updatedEntry = json.member;
  }

  const staticEntry = updateStaticUserAccountRecord({
    ...params,
    displayName: cleanName,
  });
  const finalEntry = updatedEntry || staticEntry || undefined;

  // When Executive Admin is signed in via Google Auth, mirror edits to Firestore collections too
  if (auth.currentUser?.emailVerified && isFounderAdminEmail(auth.currentUser.email)) {
    const cleanOrigEmail = (
      normalizeMemberEmail(params.originalEmail || '') ||
      params.originalEmail ||
      ''
    )
      .trim()
      .toLowerCase();
    const cleanNewEmail = (
      normalizeMemberEmail(params.email || '') ||
      params.email ||
      cleanOrigEmail
    )
      .trim()
      .toLowerCase();
    const parsedLoc = parseLocationString(params.location || '');
    const cleanLocation = params.location?.trim()
      ? (parsedLoc.valid ? parsedLoc.formatted : params.location.trim()).slice(0, 140)
      : '';
    const trimmedDate = String(params.joinedDate || '').trim();
    const joinedAtIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)
      ? `${trimmedDate}T12:00:00.000Z`
      : '';

    try {
      const targetJoinId =
        params.id && params.id.startsWith('join_')
          ? params.id
          : cleanOrigEmail
            ? makeMemberJoinId(cleanOrigEmail)
            : cleanNewEmail
              ? makeMemberJoinId(cleanNewEmail)
              : '';
      if (targetJoinId) {
        const joinSnap = await getDoc(doc(db, 'member_join_events', targetJoinId));
        if (joinSnap.exists()) {
          const patch: Record<string, string> = {
            displayName: cleanName,
          };
          if (typeof params.location === 'string') {
            patch.locationLabel = cleanLocation;
          }
          if (joinedAtIso) {
            patch.joinedAtIso = joinedAtIso;
          }
          await updateDoc(doc(db, 'member_join_events', targetJoinId), patch);
        }
      }
    } catch (err) {
      console.warn('Firestore member_join_events update skipped:', err);
    }

    try {
      const lookupEmail = cleanOrigEmail || cleanNewEmail;
      if (lookupEmail.includes('@')) {
        const mSnap = await getDocs(
          query(collection(db, 'members'), where('email', '==', lookupEmail), limit(5))
        );
        for (const d of mSnap.docs) {
          const patch: Record<string, unknown> = {
            displayName: cleanName,
            updatedAt: serverTimestamp(),
          };
          if (cleanNewEmail && cleanNewEmail !== lookupEmail) {
            patch.email = cleanNewEmail;
          }
          if (typeof params.location === 'string') {
            patch.location = cleanLocation;
            patch.state = parsedLoc.valid ? parsedLoc.state : '';
            patch.country = parsedLoc.valid ? parsedLoc.country : '';
          }
          if (params.track) {
            patch.track = params.track;
          }
          if (
            typeof params.goalHours === 'number' &&
            Number.isFinite(params.goalHours) &&
            params.goalHours > 0
          ) {
            patch.goalHours = Math.max(1, Math.min(500, Math.round(params.goalHours)));
          }
          await updateDoc(doc(db, 'members', d.id), patch);
        }
      }
    } catch (err) {
      console.warn('Firestore member profile update skipped:', err);
    }
  }

  return {
    ok: true,
    member: finalEntry,
    message: `Updated ${cleanName}${finalEntry?.email ? ` (${finalEntry.email})` : ''} across saved records.`,
  };
}

export async function fetchGoogleFormResponsesAdmin(): Promise<{
  status: GoogleFormSyncStatus;
  responses: GoogleFormResponseRecord[];
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/admin/google-form/responses', {
    headers,
    credentials: 'same-origin',
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    status?: GoogleFormSyncStatus;
    responses?: GoogleFormResponseRecord[];
  };
  if (!res.ok || !json.ok || !json.status) {
    throw new Error(json.error || 'Could not load Google Form responses.');
  }
  return {
    status: json.status,
    responses: (json.responses || []).filter((r) => !isSyntheticTestVolunteerRecord(r)),
  };
}

export async function syncGoogleFormAdmin(params: {
  formUrlOrId?: string;
  googleAccessToken?: string;
  csvText?: string;
}): Promise<{
  addedCount: number;
  updatedCount: number;
  accountsCreatedCount: number;
  status: GoogleFormSyncStatus;
  responses: GoogleFormResponseRecord[];
}> {
  const authHeaders = await getAuthHeaders();
  const headers: Record<string, string> = {
    ...authHeaders,
    ...(params.googleAccessToken
      ? { 'X-Google-Access-Token': params.googleAccessToken }
      : {}),
  };
  const res = await fetch('/api/admin/google-form/sync', {
    method: 'POST',
    headers,
    credentials: 'same-origin',
    body: JSON.stringify({
      formUrl: params.formUrlOrId,
      csvText: params.csvText,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    addedCount?: number;
    updatedCount?: number;
    accountsCreatedCount?: number;
    status?: GoogleFormSyncStatus;
    responses?: GoogleFormResponseRecord[];
  };
  if (!res.ok || !json.ok || !json.status) {
    throw new Error(json.error || 'Google Form sync failed.');
  }
  return {
    addedCount: Number(json.addedCount || 0),
    updatedCount: Number(json.updatedCount || 0),
    accountsCreatedCount: Number(json.accountsCreatedCount || 0),
    status: json.status,
    responses: (json.responses || []).filter((r) => !isSyntheticTestVolunteerRecord(r)),
  };
}



