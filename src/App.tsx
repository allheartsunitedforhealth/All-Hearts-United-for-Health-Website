/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  auth,
  consumeGoogleRedirectSignIn,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutMember,
} from './firebase';
import {
  fetchCurrentServerSession,
  formatGoogleAuthError,
  getOrCreateVisitorId,
  isEmbeddedIframe,
  logoutServerSession,
} from './utils/authHelpers';
import {
  canAccessExecutiveAdmin,
  canAccessResearchPublishingPortal,
  canCreateOrManageEvents,
  isAnyOfficerRole,
  resolveOfficerRole,
} from './utils/rbac';
import {
  createHourLogEntry,
  deleteCourseItem,
  deleteHourLogEntry,
  deleteSiteMedia,
  deleteSponsor,
  deleteUpcomingEvent,
  fetchChapterDirectory,
  fetchCourses,
  fetchFunFacts,
  fetchGeographicReach,
  fetchMemberHourLogs,
  fetchPublishedWorks,
  fetchServerFunFacts,
  fetchServerPublishedWorks,
  fetchSiteMedia,
  fetchSiteStats,
  fetchSponsors,
  fetchUpcomingEvents,
  fetchVolunteerTracks,
  getOrCreateMemberProfile,
  type EventEmailBlastSummary,
  type ProjectSubmissionResult,
  recordAnalyticsVisitToServer,
  saveCourseItem,
  saveSiteMedia,
  saveSponsor,
  type SaveSponsorInput,
  saveUpcomingEvent,
  type SaveUpcomingEventInput,
  saveVolunteerTrack,
  submitChapterApplication,
  submitCommunitySuggestion,
  submitPartnershipRequest,
  submitVolunteerSignup,
  unpublishWork,
  updateMemberPreferences,
} from './services/cardioStore';
import {
  SEED_APPROVED_CHAPTERS,
  SEED_COURSES,
  SEED_FUN_FACTS,
  SEED_SITE_MEDIA,
  SEED_UPCOMING_EVENTS,
  SEED_VOLUNTEER_TRACKS,
} from './data/seedCatalog';
import { FUN_FACT_BANK } from './data/funFactBank';
import type {
  AppSessionUser,
  ChapterDirectoryEntry,
  CourseItem,
  FunFact,
  GeographicReachSummary,
  HourCategory,
  HourLog,
  MemberProfile,
  MemberTrack,
  PublishedWork,
  SiteMediaItem,
  SiteStats,
  SponsorRecord,
  SuggestionCategory,
  UpcomingEvent,
  VolunteerTrack,
} from './types';
import {
  ADMIN_EMAIL,
  BASELINE_HOURS_LOGGED,
  BASELINE_MEMBER_COUNT,
  computeGeographicReach,
  FOUNDER_NAME,
  getLocalIsoDateInTimeZone,
  getMillisecondsUntilNextMidnight,
  isFounderAdminEmail,
  resolveUserTimeZone,
  selectDailyFunFact,
  SOCIAL_LINKS,
} from './utils/cardioDomain';
import { BrandLogo } from './components/BrandLogo';
import { Navbar } from './components/Navbar';
import { PageTableOfContents } from './components/PageTableOfContents';
import { WelcomeMemberModal } from './components/WelcomeMemberModal';
import { HeroSection } from './components/HeroSection';
import { ReachMapSection } from './components/ReachMapSection';
import { MemberHoursPortal } from './components/MemberHoursPortal';
import { UpcomingEventsSection } from './components/UpcomingEventsSection';
import { SponsorsSection } from './components/SponsorsSection';
import { CoursesSection } from './components/CoursesSection';
import { PublishedWorksSection } from './components/PublishedWorksSection';
import { VolunteerSlideSection } from './components/VolunteerSlideSection';
import { PartnershipsAndDonateSection } from './components/PartnershipsAndDonateSection';
import { ChaptersSection } from './components/ChaptersSection';
import { OfficersSection } from './components/OfficersSection';
import { SuggestionsSection } from './components/SuggestionsSection';
import { GamesLeaderboardSection } from './components/GamesLeaderboardSection';
import { OfficerPortalSection } from './components/OfficerPortalSection';
import { X } from 'lucide-react';
import { OrganizerHubModal, type AdminTab } from './components/OrganizerHubModal';
import { EmailTemplatesExplorer } from './components/EmailTemplatesExplorer';
import { LegalPoliciesModal } from './components/LegalPoliciesModal';
import {
  LEGAL_POLICY_SECTIONS,
  type LegalPolicyTabId,
  type PolicyConsentDecision,
  STOP_USE_NOTICE,
  isServiceBlockedByDisagreement,
} from './utils/legalPolicies';
import { EMAIL_TEMPLATE_CATALOG } from './utils/emailTemplates';

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [serverUser, setServerUser] = useState<AppSessionUser | null>(null);
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [hourLogs, setHourLogs] = useState<HourLog[]>([]);
  const [isLoadingLogs, setIsLoadingLogs] = useState(false);

  const [siteStats, setSiteStats] = useState<SiteStats>({
    memberCount: BASELINE_MEMBER_COUNT,
    totalHoursLogged: BASELINE_HOURS_LOGGED,
  });
  const [reachSummary, setReachSummary] = useState<GeographicReachSummary>(() =>
    computeGeographicReach({})
  );
  const [chapters, setChapters] = useState<ChapterDirectoryEntry[]>(SEED_APPROVED_CHAPTERS);
  const [courses, setCourses] = useState<CourseItem[]>(SEED_COURSES);
  const [tracks, setTracks] = useState<VolunteerTrack[]>(SEED_VOLUNTEER_TRACKS);
  const [funFacts, setFunFacts] = useState<FunFact[]>(() => [
    ...SEED_FUN_FACTS,
    ...FUN_FACT_BANK,
  ]);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEvent[]>(
    SEED_UPCOMING_EVENTS
  );
  const [sponsors, setSponsors] = useState<SponsorRecord[]>([]);
  const [siteMedia, setSiteMedia] = useState<SiteMediaItem[]>(SEED_SITE_MEDIA);
  const [publishedWorks, setPublishedWorks] = useState<PublishedWork[]>([]);

  const [selectedTrack, setSelectedTrack] =
    useState<MemberTrack>('Community Outreach');
  const [selectedProjectCategory, setSelectedProjectCategory] =
    useState<HourCategory>('Digital Graphic Design');
  const [selectedCompetitionId, setSelectedCompetitionId] = useState<string>('');
  const [memberLocation, setMemberLocation] = useState('');
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(false);
  const [showOrganizerHub, setShowOrganizerHub] = useState(false);
  const [organizerHubTab, setOrganizerHubTab] = useState<AdminTab>('reports');
  const [showEmailExplorerModal, setShowEmailExplorerModal] = useState(false);
  const [welcomeModalMode, setWelcomeModalMode] = useState<'signup' | 'existing' | 'setup'>(
    'signup'
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalModalTab, setLegalModalTab] = useState<LegalPolicyTabId>('terms');
  const [policyConsentDecision, setPolicyConsentDecision] =
    useState<PolicyConsentDecision>(() => {
      try {
        const saved = sessionStorage.getItem('ahu_policy_decision');
        if (saved === 'accepted' || saved === 'declined') return saved;
      } catch {
        // ignore storage errors
      }
      return 'undecided';
    });

  const openLegalPolicy = (tab: LegalPolicyTabId = 'terms') => {
    setLegalModalTab(tab);
    setShowLegalModal(true);
  };

  const handleAcceptPolicies = () => {
    setPolicyConsentDecision('accepted');
    try {
      sessionStorage.setItem('ahu_policy_decision', 'accepted');
    } catch {
      // ignore storage errors
    }
  };

  const handleDeclinePolicies = () => {
    setPolicyConsentDecision('declined');
    setShowLegalModal(false);
    try {
      sessionStorage.setItem('ahu_policy_decision', 'declined');
    } catch {
      // ignore storage errors
    }
  };

  const openAuthModal = (mode: 'signup' | 'existing' | 'setup' = 'signup') => {
    setAuthError(null);
    setWelcomeModalMode(mode);
    setShowWelcomeModal(true);
  };

  const openOrganizerHub = (tab: AdminTab = 'reports') => {
    setOrganizerHubTab(tab);
    setShowOrganizerHub(true);
  };

  const currentUser = useMemo<AppSessionUser | null>(() => {
    if (firebaseUser) {
      const verified = Boolean(firebaseUser.emailVerified);
      return {
        uid: firebaseUser.uid,
        email: firebaseUser.email || '',
        displayName: firebaseUser.displayName || 'Heart Member',
        emailVerified: verified,
        role: verified ? resolveOfficerRole(firebaseUser.email) : 'member',
        authProvider: 'google',
      };
    }
    return serverUser;
  }, [firebaseUser, serverUser]);

  const isOfficer = Boolean(
    currentUser &&
      (isAnyOfficerRole(currentUser.role) ||
        (currentUser.emailVerified && isFounderAdminEmail(currentUser.email)))
  );
  const isAdmin = Boolean(
    currentUser &&
      (canAccessExecutiveAdmin(currentUser.role) ||
        (currentUser.emailVerified && isFounderAdminEmail(currentUser.email)))
  );
  const canManageEvents = Boolean(
    currentUser && (canCreateOrManageEvents(currentUser.role) || isAdmin)
  );
  const canUnpublishWorks = Boolean(
    currentUser && (canAccessResearchPublishingPortal(currentUser.role) || isAdmin)
  );

  const mergeChapterLists = useCallback((remote: ChapterDirectoryEntry[]) => {
    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const merged: ChapterDirectoryEntry[] = [];
    for (const rawCh of [...remote, ...SEED_APPROVED_CHAPTERS]) {
      const ch =
        rawCh.id === 'chap_apex_nc'
          ? {
              ...rawCh,
              chapterName:
                !rawCh.chapterName ||
                rawCh.chapterName === 'Apex Chapter (North Carolina)'
                  ? 'Apex North Carolina Chapter'
                  : rawCh.chapterName,
              founderName:
                !rawCh.founderName ||
                rawCh.founderName.trim().toLowerCase() === 'apex chapter founder'
                  ? 'Gaurav Talanki Girish'
                  : rawCh.founderName,
            }
          : rawCh;
      const idKey = (ch.id || '').trim();
      const nameKey = ch.chapterName.trim().toLowerCase();
      if ((idKey && seenIds.has(idKey)) || seenNames.has(nameKey)) continue;
      if (idKey) seenIds.add(idKey);
      seenNames.add(nameKey);

      const isSyntheticTestChapter =
        nameKey === 'oakridge heart chapter' &&
        (ch.sponsorSummary || '').toLowerCase().includes('jane doe');
      if (isSyntheticTestChapter) continue;
      if (ch.status !== 'approved') continue;
      merged.push(ch);
    }
    return merged;
  }, []);

  const refreshReachAndChapters = useCallback(async () => {
    const [reachRes, chapterRes] = await Promise.all([
      fetchGeographicReach(),
      fetchChapterDirectory(),
    ]);
    const mergedChapters = mergeChapterLists(chapterRes);
    setChapters(mergedChapters);
    setReachSummary(
      computeGeographicReach({
        reachEntries: reachRes.entries,
        chapters: mergedChapters,
      })
    );
  }, [mergeChapterLists]);

  const mergeVolunteerTracks = useCallback((remote: VolunteerTrack[]) => {
    const byId = new Map<string, VolunteerTrack>();
    for (const seed of SEED_VOLUNTEER_TRACKS) {
      byId.set(seed.id, seed);
    }
    for (const item of remote) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort(
      (a, b) => (a.order ?? 99) - (b.order ?? 99)
    );
  }, []);

  const mergeSiteMedia = useCallback((remote: SiteMediaItem[]) => {
    const byId = new Map<string, SiteMediaItem>();
    for (const seed of SEED_SITE_MEDIA) {
      byId.set(seed.id, seed);
    }
    for (const item of remote) {
      if (
        item.id === 'hero_photo' &&
        item.imageUrl.includes('hero_outreach_team_1795843755522')
      ) {
        continue;
      }
      byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }, []);

  const loadPublicCatalog = useCallback(async () => {
    const [
      stats,
      remoteCourses,
      remoteTracks,
      remoteFacts,
      serverFacts,
      reachRes,
      chapterRes,
      remoteEvents,
      remoteSponsors,
      remoteMedia,
      remotePublishedWorks,
      serverPublishedWorks,
    ] = await Promise.all([
      fetchSiteStats(),
      fetchCourses(),
      fetchVolunteerTracks(),
      fetchFunFacts(),
      fetchServerFunFacts(),
      fetchGeographicReach(),
      fetchChapterDirectory(),
      fetchUpcomingEvents(),
      fetchSponsors(),
      fetchSiteMedia(),
      fetchPublishedWorks(),
      fetchServerPublishedWorks(),
    ]);
    setSiteStats(stats);
    const mergedChapters = mergeChapterLists(chapterRes);
    setChapters(mergedChapters);
    setReachSummary(
      computeGeographicReach({
        reachEntries: reachRes.entries,
        chapters: mergedChapters,
      })
    );
    if (remoteCourses.length > 0) setCourses(remoteCourses);
    setTracks(mergeVolunteerTracks(remoteTracks));

    const factByText = new Map<string, FunFact>();
    for (const f of [...SEED_FUN_FACTS, ...FUN_FACT_BANK, ...remoteFacts, ...serverFacts]) {
      const key = f.fact.trim().toLowerCase();
      if (key) factByText.set(key, f);
    }
    setFunFacts(Array.from(factByText.values()));

    const cleanedRemoteEvents = remoteEvents.filter(
      (evt) =>
        !(
          evt.id === 'event_next_coming_soon' &&
          evt.title === 'Upcoming Community Heart Health Event'
        )
    );
    setUpcomingEvents(
      cleanedRemoteEvents.length > 0 ? cleanedRemoteEvents : SEED_UPCOMING_EVENTS
    );
    setSponsors(remoteSponsors);
    setSiteMedia(mergeSiteMedia(remoteMedia));

    const workById = new Map<string, PublishedWork>();
    for (const w of remotePublishedWorks) workById.set(w.id, w);
    for (const w of serverPublishedWorks) workById.set(w.id, { ...workById.get(w.id), ...w });
    setPublishedWorks(
      Array.from(workById.values()).sort((a, b) =>
        (b.publishedAtIso || '').localeCompare(a.publishedAtIso || '')
      )
    );
  }, [mergeChapterLists, mergeSiteMedia, mergeVolunteerTracks]);

  useEffect(() => {
    void loadPublicCatalog();
  }, [loadPublicCatalog]);

  const loadMemberState = useCallback(
    async (activeUser: AppSessionUser, trackChoice: MemberTrack, locationChoice: string) => {
      setIsLoadingLogs(true);
      try {
        const memberProfile = await getOrCreateMemberProfile({
          uid: activeUser.uid,
          displayName: activeUser.displayName || 'Heart Member',
          email: activeUser.email || '',
          track: trackChoice,
          location: locationChoice,
        });
        const [logs, stats] = await Promise.all([
          fetchMemberHourLogs(activeUser.uid),
          fetchSiteStats(),
        ]);
        const serverVerifiedHours = logs
          .filter((item) => item.status === 'verified')
          .reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
        setProfile(
          activeUser.authProvider === 'google'
            ? memberProfile
            : {
                ...memberProfile,
                totalHours: Math.max(memberProfile.totalHours || 0, serverVerifiedHours),
              }
        );
        if (memberProfile.track) {
          setSelectedTrack(memberProfile.track);
        }
        if (memberProfile.location) {
          setMemberLocation(memberProfile.location);
        }
        setHourLogs(logs);
        setSiteStats(stats);
        await refreshReachAndChapters();
      } catch (err) {
        console.error('Error loading member workspace:', err);
      } finally {
        setIsLoadingLogs(false);
      }
    },
    [refreshReachAndChapters]
  );

  const selectedTrackRef = useRef<MemberTrack>(selectedTrack);
  const memberLocationRef = useRef<string>(memberLocation);

  useEffect(() => {
    selectedTrackRef.current = selectedTrack;
  }, [selectedTrack]);

  useEffect(() => {
    memberLocationRef.current = memberLocation;
  }, [memberLocation]);

  useEffect(() => {
    let active = true;
    fetchCurrentServerSession()
      .then((sessionUser) => {
        if (active && sessionUser) {
          setServerUser(sessionUser);
          setShowWelcomeModal(false);
        }
      })
      .catch(() => {
        // Ignore unauthenticated initial check
      });

    consumeGoogleRedirectSignIn()
      .then((redirectUser) => {
        if (!active || !redirectUser) return;
        setFirebaseUser(redirectUser);
        setShowWelcomeModal(false);
        setAuthError(null);
      })
      .catch((err) => {
        if (!active) return;
        const formatted = formatGoogleAuthError(err, {
          inIframe: isEmbeddedIframe(),
          hostname: window.location?.hostname || '',
        });
        setAuthError(formatted);
        setShowWelcomeModal(true);
      });

    const unsubscribe = onAuthStateChanged(auth, (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        setShowWelcomeModal(false);
        setAuthError(null);
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (currentUser) {
      void loadMemberState(
        currentUser,
        selectedTrackRef.current,
        memberLocationRef.current
      );
    } else {
      setProfile(null);
      setHourLogs([]);
    }
  }, [currentUser, loadMemberState]);

  const lastRecordedVisitKeyRef = useRef<string>('');
  useEffect(() => {
    const visitKey = currentUser ? `user:${currentUser.uid}` : 'anon';
    if (lastRecordedVisitKeyRef.current === visitKey) return;
    lastRecordedVisitKeyRef.current = visitKey;
    void recordAnalyticsVisitToServer(getOrCreateVisitorId(), Boolean(currentUser));
  }, [currentUser]);

  const dismissWelcomeModal = () => {
    setShowWelcomeModal(false);
    try {
      sessionStorage.setItem('ahu_welcome_dismissed', '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  const handleGoogleAuth = async () => {
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome.status === 'signed_in') {
        dismissWelcomeModal();
      }
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Google sign-in could not be completed. Please allow popups and try again.'
      );
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleInlineGoogleAuth = async () => {
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const outcome = await signInWithGoogle();
      if (outcome.status === 'signed_in') {
        dismissWelcomeModal();
      }
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleGoogleRedirectAuth = async () => {
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(
        formatGoogleAuthError(err, {
          inIframe: isEmbeddedIframe(),
          hostname: window.location?.hostname || '',
        })
      );
      setIsAuthenticating(false);
    }
  };

  const handleSignOut = async () => {
    setServerUser(null);
    setFirebaseUser(null);
    setProfile(null);
    setHourLogs([]);
    try {
      await Promise.all([signOutMember(), logoutServerSession()]);
    } catch {
      // Ignore partial sign-out errors
    }
  };

  const handleLogHours = async (input: {
    opportunityTitle: string;
    category: HourCategory;
    hours: number;
    quantityOrDuration: number;
    date: string;
    supervisor: string;
    notes: string;
    projectUrl: string;
    submissionText: string;
    instagramOptIn: boolean;
    publicationConsent:
      | ''
      | 'anonymous'
      | 'first_name'
      | 'full_name'
      | 'internal_only';
    copyrightTermsAccepted: boolean;
    competitionEventId?: string;
    competitionTitle?: string;
    imageBase64?: string;
    imageMimeType?: string;
    images?: Array<{ base64: string; mimeType: string }>;
    pdfFiles?: Array<{ name: string; base64: string }>;
    attachedFileNames?: string[];
    activeTrack?: VolunteerTrack | null;
  }): Promise<ProjectSubmissionResult | undefined> => {
    if (!currentUser || !profile) return undefined;
    const previousVerifiedHours = hourLogs
      .filter((item) => item.status === 'verified')
      .reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
    const result = await createHourLogEntry({
      uid: currentUser.uid,
      memberName: profile.displayName,
      submitterEmail: currentUser.email || profile.email,
      currentTotalHours: profile.totalHours,
      previousVerifiedHours,
      goalHours: profile.goalHours,
      ...input,
    });
    setHourLogs((prev) => [result.entry, ...prev]);
    if (result.creditedHours > 0) {
      setProfile((prev) =>
        prev ? { ...prev, totalHours: prev.totalHours + result.creditedHours } : prev
      );
      const stats = await fetchSiteStats();
      setSiteStats(stats);
    }
    return result;
  };

  const handleDeleteLog = async (log: HourLog) => {
    if (!profile) return;
    await deleteHourLogEntry(log, profile.totalHours);
    setHourLogs((prev) => prev.filter((item) => item.id !== log.id));
    if (log.status === 'verified') {
      setProfile((prev) =>
        prev
          ? { ...prev, totalHours: Math.max(0, prev.totalHours - log.hours) }
          : prev
      );
    }
  };

  const handleUpdateGoal = async (
    goalHours: number,
    track: MemberTrack,
    location: string
  ) => {
    if (!currentUser || !profile) return;
    const updatedLoc = await updateMemberPreferences(currentUser.uid, {
      displayName: profile.displayName,
      track,
      goalHours,
      location,
    });
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            goalHours,
            track,
            location: updatedLoc.location,
            state: updatedLoc.state,
            country: updatedLoc.country,
          }
        : prev
    );
    await refreshReachAndChapters();
  };

  const handleSaveCourse = async (course: Omit<CourseItem, 'updatedAt'>) => {
    await saveCourseItem(course);
    const remoteCourses = await fetchCourses();
    if (remoteCourses.length > 0) {
      setCourses(remoteCourses);
    } else {
      setCourses((prev) => {
        const exists = prev.some((c) => c.id === course.id);
        return exists
          ? prev.map((c) => (c.id === course.id ? course : c))
          : [...prev, course];
      });
    }
  };

  const handleDeleteCourse = async (courseId: string) => {
    await deleteCourseItem(courseId);
    setCourses((prev) => prev.filter((c) => c.id !== courseId));
  };

  const handleSaveTrack = async (track: Omit<VolunteerTrack, 'updatedAt'>) => {
    await saveVolunteerTrack(track);
    const remoteTracks = await fetchVolunteerTracks();
    setTracks(mergeVolunteerTracks(remoteTracks.length > 0 ? remoteTracks : [track]));
  };

  const handleSaveEvent = async (
    event: SaveUpcomingEventInput
  ): Promise<{ event: UpcomingEvent; emailNotification?: EventEmailBlastSummary }> => {
    const savedRes = await saveUpcomingEvent(event);
    const remoteEvents = (await fetchUpcomingEvents()).filter(
      (evt) =>
        !(
          evt.id === 'event_next_coming_soon' &&
          evt.title === 'Upcoming Community Heart Health Event'
        )
    );
    if (remoteEvents.length > 0) {
      setUpcomingEvents(remoteEvents);
    } else {
      setUpcomingEvents((prev) => {
        const exists = prev.some((e) => e.id === savedRes.event.id);
        return exists
          ? prev.map((e) => (e.id === savedRes.event.id ? savedRes.event : e))
          : [savedRes.event, ...prev];
      });
    }
    return {
      event: savedRes.event,
      emailNotification: savedRes.emailNotification ?? undefined,
    };
  };

  const handleDeleteEvent = async (eventId: string) => {
    await deleteUpcomingEvent(eventId);
    setUpcomingEvents((prev) => prev.filter((e) => e.id !== eventId));
  };

  const handleSaveSponsor = async (sponsor: SaveSponsorInput) => {
    const saved = await saveSponsor(sponsor);
    const refreshed = await fetchSponsors();
    if (refreshed.length > 0) {
      setSponsors(refreshed);
    } else {
      setSponsors((prev) => {
        const exists = prev.some((s) => s.id === saved.id);
        return exists
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [saved, ...prev];
      });
    }
  };

  const handleDeleteSponsor = async (sponsorId: string) => {
    await deleteSponsor(sponsorId);
    setSponsors((prev) => prev.filter((s) => s.id !== sponsorId));
  };

  const handleSaveSiteMedia = async (media: Omit<SiteMediaItem, 'updatedAt'>) => {
    await saveSiteMedia(media);
    const remoteMedia = await fetchSiteMedia();
    setSiteMedia(mergeSiteMedia(remoteMedia.length > 0 ? remoteMedia : [media]));
  };

  const handleResetSiteMedia = async (mediaId: string) => {
    await deleteSiteMedia(mediaId);
    const remoteMedia = await fetchSiteMedia();
    setSiteMedia(mergeSiteMedia(remoteMedia.filter((m) => m.id !== mediaId)));
  };

  const [nowDateTick, setNowDateTick] = useState<Date>(() => new Date());

  const browserTimeZone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
    } catch {
      return null;
    }
  }, []);

  const userTimeZone = useMemo(() => {
    let savedTimeZone: string | null = null;
    if (currentUser?.uid) {
      try {
        savedTimeZone = localStorage.getItem(`ahu_user_tz_${currentUser.uid}`);
      } catch {
        savedTimeZone = null;
      }
    }
    return resolveUserTimeZone({
      browserTimeZone,
      savedTimeZone,
      profileLocation: profile?.location || null,
    });
  }, [browserTimeZone, profile?.location, currentUser?.uid]);

  useEffect(() => {
    if (!currentUser?.uid || !browserTimeZone) return;
    try {
      localStorage.setItem(`ahu_user_tz_${currentUser.uid}`, browserTimeZone);
    } catch {
      // ignore storage quota errors
    }
  }, [browserTimeZone, currentUser?.uid]);

  useEffect(() => {
    const msUntilMidnight = getMillisecondsUntilNextMidnight(new Date(), userTimeZone);
    const timer = window.setTimeout(() => {
      setNowDateTick(new Date());
    }, msUntilMidnight + 150);

    const refreshIfNewDay = () => {
      const current = new Date();
      setNowDateTick((prev) =>
        getLocalIsoDateInTimeZone(prev, userTimeZone) !==
        getLocalIsoDateInTimeZone(current, userTimeZone)
          ? current
          : prev
      );
    };
    window.addEventListener('focus', refreshIfNewDay);
    document.addEventListener('visibilitychange', refreshIfNewDay);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refreshIfNewDay);
      document.removeEventListener('visibilitychange', refreshIfNewDay);
    };
  }, [nowDateTick, userTimeZone]);

  const todayDate = useMemo(
    () => getLocalIsoDateInTimeZone(nowDateTick, userTimeZone),
    [nowDateTick, userTimeZone]
  );
  const dailyFact = useMemo(
    () => selectDailyFunFact(funFacts, todayDate),
    [funFacts, todayDate]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF9F6] text-[#1D1716]">
      <Navbar
        user={currentUser}
        isAdmin={isAdmin}
        isOfficer={isOfficer}
        onOpenAuthModal={() => openAuthModal('signup')}
        onOpenAdminHub={() => openOrganizerHub('reports')}
        onSignOut={() => void handleSignOut()}
      />
      <PageTableOfContents isOfficer={isOfficer} />

      <main className="flex-1">
        {(() => {
          const fmtSec = (n: number) => String(n).padStart(2, '0');
          return (
            <>
              {/* Home */}
              <div id="home" className="scroll-mt-36">
                <HeroSection
                  sectionNumber="01"
                  dailyFact={dailyFact}
                  todayDate={todayDate}
                  userTimeZone={userTimeZone}
                  memberCount={siteStats.memberCount}
                  totalHoursLogged={siteStats.totalHoursLogged}
                  reachSummary={reachSummary}
                  siteMedia={siteMedia}
                  isAdmin={isAdmin}
                  onSaveSiteMedia={handleSaveSiteMedia}
                  onResetSiteMedia={handleResetSiteMedia}
                  onJoinToday={() => openAuthModal('signup')}
                />
              </div>

              {/* Reach Map */}
              <ReachMapSection
                sectionNumber="02"
                reachSummary={reachSummary}
                chapters={chapters}
                onJoinToday={() => openAuthModal('signup')}
              />

              <ChaptersSection
                sectionNumber={fmtSec(3)}
                chapters={chapters}
                onSubmitChapter={async (input) => {
                  const res = await submitChapterApplication(input);
                  setChapters((prev) => [res.directoryEntry, ...prev]);
                  void fetchSiteStats().then(setSiteStats).catch(() => {});
                  return res;
                }}
              />

              <OfficersSection sectionNumber={fmtSec(4)} />

              <PartnershipsAndDonateSection
                partnershipsNumber={fmtSec(5)}
                donateNumber={fmtSec(6)}
                onSubmitPartnership={(input) => submitPartnershipRequest(input)}
              />

              {/* Events & Competitions */}
              <div id="events-competitions" className="scroll-mt-36">
                <UpcomingEventsSection
                  sectionNumber={fmtSec(7)}
                  events={upcomingEvents}
                  currentUser={currentUser}
                  isAdmin={canManageEvents}
                  onSaveEvent={handleSaveEvent}
                  onDeleteEvent={handleDeleteEvent}
                  onSubmitEventPhotos={(category) => {
                    setSelectedProjectCategory(category);
                    document
                      .getElementById('member-portal')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                  onSubmitCompetitionEntry={(competitionEventId) => {
                    setSelectedCompetitionId(competitionEventId);
                    setSelectedProjectCategory('Short Research Article');
                    document
                      .getElementById('member-portal')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                />
              </div>

              {/* Sponsors & Thank You Wall */}
              <SponsorsSection
                sectionNumber={fmtSec(8)}
                sponsors={sponsors}
                events={upcomingEvents}
                isOfficer={canManageEvents}
                onSaveSponsor={handleSaveSponsor}
                onDeleteSponsor={handleDeleteSponsor}
              />

              {/* Volunteer Hub: Opportunities, Tutorials, Sign-Up & Service Hours Together */}
              <div id="volunteer-hub" className="scroll-mt-28">
                <VolunteerSlideSection
                  sectionNumber={fmtSec(9)}
                  tracks={tracks}
                  user={currentUser}
                  isAdmin={isAdmin}
                  siteMedia={siteMedia}
                  onSaveSiteMedia={handleSaveSiteMedia}
                  onResetSiteMedia={handleResetSiteMedia}
                  selectedCategory={selectedProjectCategory}
                  onSaveTrack={handleSaveTrack}
                  onSelectProjectCategory={(category) => setSelectedProjectCategory(category)}
                  onSignInWithGoogle={handleInlineGoogleAuth}
                  isGoogleSigningIn={isAuthenticating}
                  onSubmitSignup={async (input) => {
                    const res = await submitVolunteerSignup({
                      uid: firebaseUser?.uid || 'guest',
                      ...input,
                    });
                    await Promise.all([
                      refreshReachAndChapters(),
                      fetchSiteStats().then(setSiteStats).catch(() => {}),
                    ]);
                    return res;
                  }}
                />

                <MemberHoursPortal
                  sectionNumber={fmtSec(10)}
                  user={currentUser}
                  profile={profile}
                  isAdmin={isAdmin}
                  logs={hourLogs}
                  tracks={tracks}
                  chapters={chapters}
                  upcomingEvents={upcomingEvents}
                  selectedCategory={selectedProjectCategory}
                  onSelectCategory={(category) => setSelectedProjectCategory(category)}
                  selectedCompetitionId={selectedCompetitionId}
                  onSelectCompetitionId={(competitionId) => setSelectedCompetitionId(competitionId)}
                  isLoadingLogs={isLoadingLogs}
                  onOpenAuthModal={() => openAuthModal('signup')}
                  onOpenExistingMemberModal={() => openAuthModal('existing')}
                  onSignInWithGoogle={handleInlineGoogleAuth}
                  isGoogleSigningIn={isAuthenticating}
                  onLogHours={handleLogHours}
                  onDeleteLog={handleDeleteLog}
                  onUpdateGoal={handleUpdateGoal}
                />
              </div>

              {/* Published Research & Learning Resources */}
              <div id="research-submissions" className="scroll-mt-28">
                <PublishedWorksSection
                  sectionNumber={fmtSec(11)}
                  works={publishedWorks}
                  isAdmin={canUnpublishWorks}
                  onUnpublish={async (workId) => {
                    await unpublishWork(workId);
                    setPublishedWorks((prev) => prev.filter((w) => w.id !== workId));
                  }}
                />

                <CoursesSection
                  sectionNumber={fmtSec(12)}
                  courses={courses}
                  isAdmin={isAdmin}
                  onSaveCourse={handleSaveCourse}
                  onDeleteCourse={handleDeleteCourse}
                />
              </div>

              {/* Games & Leaderboard */}
              <div id="games-leaderboard" className="scroll-mt-36">
                <GamesLeaderboardSection
                  sectionNumber={fmtSec(13)}
                  currentUser={currentUser}
                />
              </div>

              {/* Fun Facts & Suggestions */}
              <div id="fun-facts-suggestions" className="scroll-mt-36">
                <SuggestionsSection
                  sectionNumber={fmtSec(14)}
                  user={currentUser}
                  onOpenAuthModal={(mode) => openAuthModal(mode || 'signup')}
                  onSubmitSuggestion={(input: {
                    authorName: string;
                    authorEmail: string;
                    category: SuggestionCategory;
                    title: string;
                    details: string;
                    researchCitation: string;
                  }) => {
                    if (!currentUser) {
                      openAuthModal('signup');
                      return Promise.reject(
                        new Error(
                          'Please sign in or join as a member to submit a fun fact or suggestion.'
                        )
                      );
                    }
                    return submitCommunitySuggestion({
                      uid: firebaseUser?.uid || currentUser.uid,
                      ...input,
                    });
                  }}
                />
              </div>

              {/* Officer Portal placed as the last section (Strictly hidden from public visitors & non-officer members) */}
              {isOfficer && (
                <OfficerPortalSection
                  sectionNumber={fmtSec(15)}
                  currentUser={currentUser}
                  onOpenAuthModal={(mode) => openAuthModal(mode || 'existing')}
                  onOpenAdminHub={(tab) => openOrganizerHub(tab || 'reports')}
                  onOpenEmailExplorer={() => setShowEmailExplorerModal(true)}
                  onCatalogUpdated={loadPublicCatalog}
                />
              )}
            </>
          );
        })()}
      </main>

      <footer className="bg-[#FFFFFF] border-t border-[#EBD8CE] py-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 text-xs text-[#5E514C]">
            <div className="flex items-center gap-2.5 text-[#1D1716]">
              <BrandLogo className="w-8 h-8" />
              <div>
                <p className="font-serif text-sm font-semibold">All Hearts United for Health</p>
                <p className="text-[11px] text-[#5E514C]">
                  Founder &amp; President: {FOUNDER_NAME} · Free Community Membership
                </p>
              </div>
            </div>

            <div className="flex flex-col items-start sm:items-end gap-3.5 max-w-3xl">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 sm:justify-end">
                <a href="#home" className="hover:text-[#1D1716]">
                  Home
                </a>
                <a href="#reach-map" className="hover:text-[#1D1716]">
                  Reach Map
                </a>
                <a href="#chapters" className="hover:text-[#1D1716]">
                  Start a Chapter
                </a>
                <a href="#officers" className="hover:text-[#1D1716]">
                  Officers
                </a>
                <a href="#partnerships" className="hover:text-[#1D1716]">
                  Partnerships
                </a>
                <a href="#donate" className="hover:text-[#1D1716]">
                  Donate
                </a>
                <a href="#events-competitions" className="hover:text-[#1D1716]">
                  Events &amp; Competitions
                </a>
                <a href="#sponsors" className="hover:text-[#1D1716]">
                  Sponsors
                </a>
                <a href="#volunteer" className="hover:text-[#1D1716]">
                  Volunteer Sign-Up
                </a>
                <a href="#member-portal" className="hover:text-[#1D1716]">
                  Volunteer Hours
                </a>
                <a href="#published-works" className="hover:text-[#1D1716]">
                  Published Works
                </a>
                <a href="#courses" className="hover:text-[#1D1716]">
                  Courses &amp; Textbook
                </a>
                <a href="#games-leaderboard" className="hover:text-[#1D1716]">
                  Games &amp; Leaderboard
                </a>
                <a href="#fun-facts-suggestions" className="hover:text-[#1D1716]">
                  Fun Facts &amp; Suggestions
                </a>
                {isOfficer && (
                  <a href="#officer-portal" className="hover:text-[#1D1716]">
                    Officer Portal
                  </a>
                )}
              </div>

              <div className="w-full sm:w-auto rounded-xl bg-[#FDF9F6] border border-[#EBD8CE] px-3.5 py-2.5 space-y-2 text-left sm:text-right">
                <div className="flex flex-wrap items-center sm:justify-end gap-x-3 gap-y-1.5">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                    Policies &amp; Legal Terms:
                  </span>
                  {LEGAL_POLICY_SECTIONS.map((policy) => (
                    <button
                      key={policy.id}
                      type="button"
                      onClick={() => openLegalPolicy(policy.id)}
                      className="text-xs font-medium text-[#1D1716] hover:text-[#801824] underline underline-offset-4 decoration-[#EBD8CE] hover:decoration-[#801824] transition-colors"
                    >
                      {policy.tabLabel}
                    </button>
                  ))}
                </div>
                <p className="text-[11px] text-[#5E514C] leading-relaxed">
                  {STOP_USE_NOTICE}
                </p>
              </div>
            </div>
          </div>

          <div className="pt-5 border-t border-[#EBD8CE]/70 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#5E514C]">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold text-[#1D1716]">Connect:</span>
              <a
                href={SOCIAL_LINKS.instagram.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#801824] hover:underline underline-offset-4"
              >
                Instagram ({SOCIAL_LINKS.instagram.handle})
              </a>
              <span aria-hidden="true">·</span>
              <a
                href={SOCIAL_LINKS.tiktok.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#801824] hover:underline underline-offset-4"
              >
                TikTok ({SOCIAL_LINKS.tiktok.handle})
              </a>
              <span aria-hidden="true">·</span>
              <span>{SOCIAL_LINKS.otherNote}</span>
            </div>

            <p>Contact: {ADMIN_EMAIL}</p>
          </div>
        </div>
      </footer>

      <WelcomeMemberModal
        isOpen={showWelcomeModal}
        initialMode={welcomeModalMode}
        memberCount={siteStats.memberCount}
        selectedTrack={selectedTrack}
        onSelectTrack={setSelectedTrack}
        memberLocation={memberLocation}
        onChangeMemberLocation={setMemberLocation}
        onSignUpGoogle={handleGoogleAuth}
        onExistingMemberGoogle={handleGoogleAuth}
        onServerUserAuthenticated={(authenticatedUser) => {
          setServerUser(authenticatedUser);
          setAuthError(null);
          dismissWelcomeModal();
          void fetchSiteStats().then(setSiteStats).catch(() => {});
          void refreshReachAndChapters();
        }}
        onRedirectSignIn={handleGoogleRedirectAuth}
        inIframe={isEmbeddedIframe()}
        onSkip={dismissWelcomeModal}
        authError={authError}
        isAuthenticating={isAuthenticating}
      />

      {isAdmin && (
        <OrganizerHubModal
          isOpen={showOrganizerHub}
          initialTab={organizerHubTab}
          tracks={tracks}
          events={upcomingEvents}
          siteMedia={siteMedia}
          directoryChapters={chapters}
          onSaveEvent={async (evt) => {
            await handleSaveEvent(evt);
          }}
          onDeleteEvent={handleDeleteEvent}
          onSaveSiteMedia={handleSaveSiteMedia}
          onResetSiteMedia={handleResetSiteMedia}
          onClose={() => setShowOrganizerHub(false)}
          onRefreshPublicData={loadPublicCatalog}
        />
      )}

      <LegalPoliciesModal
        isOpen={showLegalModal}
        initialTab={legalModalTab}
        consentDecision={policyConsentDecision}
        onAccept={handleAcceptPolicies}
        onDecline={handleDeclinePolicies}
        onClose={() => setShowLegalModal(false)}
      />

      {isOfficer && showEmailExplorerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-explorer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#1D1716]/65 backdrop-blur-xs"
        >
          <div className="w-full max-w-6xl max-h-[92vh] bg-white border border-[#EBD8CE] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 sm:px-6 py-4 border-b border-[#EBD8CE] flex items-center justify-between gap-3 bg-[#FFF9F6]">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-widest text-[#801824]">
                  Officer Only · Automated Outreach &amp; Template Variables
                </p>
                <h2
                  id="email-explorer-modal-title"
                  className="font-serif text-lg sm:text-2xl font-semibold text-[#1D1716]"
                >
                  All {EMAIL_TEMPLATE_CATALOG.length} Automated Emails &amp; Live Template Variables
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEmailExplorerModal(false)}
                aria-label="Close automated emails preview"
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 sm:p-6 overflow-y-auto flex-1">
              <EmailTemplatesExplorer
                isAdmin={isOfficer}
                canSendPreview={isAdmin}
                events={upcomingEvents}
              />
            </div>
          </div>
        </div>
      )}

      {isServiceBlockedByDisagreement(policyConsentDecision) && (
        <div
          className="fixed inset-0 z-[60] bg-[#1D1716]/90 backdrop-blur-sm flex items-center justify-center p-6"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="stop-use-dialog-title"
        >
          <div className="bg-white border border-[#EBD8CE] rounded-2xl max-w-md w-full p-6 space-y-4 text-center shadow-2xl">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#FDF2EC] border border-[#EBD8CE] flex items-center justify-center">
              <BrandLogo className="w-9 h-9" />
            </div>
            <h2
              id="stop-use-dialog-title"
              className="font-serif text-xl font-semibold text-[#1D1716]"
            >
              Service Access Stopped
            </h2>
            <p className="text-sm text-[#5E514C] leading-relaxed">
              You selected that you disagree with All Hearts United for Health&apos;s Terms &amp; Agreements, Privacy Policy, and Liability Disclaimers. Because agreement is required to use this platform, please close this page and discontinue use of our service.
            </p>
            <div className="pt-2 flex flex-col sm:flex-row gap-2.5 justify-center">
              <button
                type="button"
                onClick={() => openLegalPolicy('terms')}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-[#EBD8CE] text-[#1D1716] hover:bg-[#FDF2EC]"
              >
                Review Terms &amp; Policies
              </button>
              <button
                type="button"
                onClick={handleAcceptPolicies}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#801824] text-white hover:bg-[#63111B]"
              >
                I Agree &amp; Resume Service
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
