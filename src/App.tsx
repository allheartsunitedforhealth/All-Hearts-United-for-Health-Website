/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutMember } from './firebase';
import {
  createHourLogEntry,
  deleteCourseItem,
  deleteHourLogEntry,
  deleteSiteMedia,
  deleteUpcomingEvent,
  fetchChapterDirectory,
  fetchCourses,
  fetchFunFacts,
  fetchGeographicReach,
  fetchMemberHourLogs,
  fetchPublishedWorks,
  fetchSiteMedia,
  fetchSiteStats,
  fetchUpcomingEvents,
  fetchVolunteerTracks,
  getOrCreateMemberProfile,
  type ProjectSubmissionResult,
  saveCourseItem,
  saveSiteMedia,
  saveUpcomingEvent,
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
import type {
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
import { CoursesSection } from './components/CoursesSection';
import { PublishedWorksSection } from './components/PublishedWorksSection';
import { VolunteerSlideSection } from './components/VolunteerSlideSection';
import { PartnershipsAndDonateSection } from './components/PartnershipsAndDonateSection';
import { ChaptersSection } from './components/ChaptersSection';
import { SuggestionsSection } from './components/SuggestionsSection';
import { PinkHeartGameSection } from './components/PinkHeartGameSection';
import { FounderViewSection } from './components/FounderViewSection';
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
  const [user, setUser] = useState<User | null>(null);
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
  const [funFacts, setFunFacts] = useState<FunFact[]>(SEED_FUN_FACTS);
  const [upcomingEvents, setUpcomingEvents] = useState<UpcomingEvent[]>(
    SEED_UPCOMING_EVENTS
  );
  const [siteMedia, setSiteMedia] = useState<SiteMediaItem[]>(SEED_SITE_MEDIA);
  const [publishedWorks, setPublishedWorks] = useState<PublishedWork[]>([]);

  const [selectedTrack, setSelectedTrack] =
    useState<MemberTrack>('Community Outreach');
  const [selectedProjectCategory, setSelectedProjectCategory] =
    useState<HourCategory>('Digital Graphic Design');
  const [memberLocation, setMemberLocation] = useState('');
  const [showWelcomeModal, setShowWelcomeModal] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    try {
      return sessionStorage.getItem('ahu_welcome_dismissed') !== '1';
    } catch {
      return true;
    }
  });
  const [showOrganizerHub, setShowOrganizerHub] = useState(false);
  const [organizerHubTab, setOrganizerHubTab] = useState<AdminTab>('reports');
  const [showEmailExplorerModal, setShowEmailExplorerModal] = useState(false);
  const [welcomeModalMode, setWelcomeModalMode] = useState<'signup' | 'existing'>(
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

  const openAuthModal = (mode: 'signup' | 'existing' = 'signup') => {
    setWelcomeModalMode(mode);
    setShowWelcomeModal(true);
  };

  const openOrganizerHub = (tab: AdminTab = 'reports') => {
    setOrganizerHubTab(tab);
    setShowOrganizerHub(true);
  };

  const isAdmin =
    Boolean(user?.emailVerified) && isFounderAdminEmail(user?.email);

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
      reachRes,
      chapterRes,
      remoteEvents,
      remoteMedia,
      remotePublishedWorks,
    ] = await Promise.all([
      fetchSiteStats(),
      fetchCourses(),
      fetchVolunteerTracks(),
      fetchFunFacts(),
      fetchGeographicReach(),
      fetchChapterDirectory(),
      fetchUpcomingEvents(),
      fetchSiteMedia(),
      fetchPublishedWorks(),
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
    if (remoteFacts.length > 0) setFunFacts(remoteFacts);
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
    setSiteMedia(mergeSiteMedia(remoteMedia));
    setPublishedWorks(remotePublishedWorks);
  }, [mergeChapterLists, mergeSiteMedia, mergeVolunteerTracks]);

  useEffect(() => {
    void loadPublicCatalog();
  }, [loadPublicCatalog]);

  const loadMemberState = useCallback(
    async (firebaseUser: User, trackChoice: MemberTrack, locationChoice: string) => {
      setIsLoadingLogs(true);
      try {
        const memberProfile = await getOrCreateMemberProfile({
          uid: firebaseUser.uid,
          displayName: firebaseUser.displayName || 'Heart Member',
          email: firebaseUser.email || '',
          track: trackChoice,
          location: locationChoice,
        });
        setProfile(memberProfile);
        const [logs, stats] = await Promise.all([
          fetchMemberHourLogs(firebaseUser.uid),
          fetchSiteStats(),
        ]);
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

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        setShowWelcomeModal(false);
        void loadMemberState(firebaseUser, selectedTrack, memberLocation);
      } else {
        setProfile(null);
        setHourLogs([]);
      }
    });
    return () => unsubscribe();
  }, [loadMemberState, selectedTrack, memberLocation]);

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
      await signInWithGoogle();
      dismissWelcomeModal();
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
    imageBase64?: string;
    imageMimeType?: string;
    images?: Array<{ base64: string; mimeType: string }>;
    pdfFiles?: Array<{ name: string; base64: string }>;
    attachedFileNames?: string[];
    activeTrack?: VolunteerTrack | null;
  }): Promise<ProjectSubmissionResult | undefined> => {
    if (!user || !profile) return undefined;
    const previousVerifiedHours = hourLogs
      .filter((item) => item.status === 'verified')
      .reduce((sum, item) => sum + (Number(item.hours) || 0), 0);
    const result = await createHourLogEntry({
      uid: user.uid,
      memberName: profile.displayName,
      submitterEmail: user.email || profile.email,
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
    if (log.status !== 'denied') {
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
    if (!user || !profile) return;
    const updatedLoc = await updateMemberPreferences(user.uid, {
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

  const handleSaveEvent = async (event: Omit<UpcomingEvent, 'updatedAt'>) => {
    await saveUpcomingEvent(event);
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
        const exists = prev.some((e) => e.id === event.id);
        return exists
          ? prev.map((e) => (e.id === event.id ? event : e))
          : [event, ...prev];
      });
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    await deleteUpcomingEvent(eventId);
    setUpcomingEvents((prev) => prev.filter((e) => e.id !== eventId));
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
    if (user?.uid) {
      try {
        savedTimeZone = localStorage.getItem(`ahu_user_tz_${user.uid}`);
      } catch {
        savedTimeZone = null;
      }
    }
    return resolveUserTimeZone({
      browserTimeZone,
      savedTimeZone,
      profileLocation: profile?.location || null,
    });
  }, [browserTimeZone, profile?.location, user?.uid]);

  useEffect(() => {
    if (!user?.uid || !browserTimeZone) return;
    try {
      localStorage.setItem(`ahu_user_tz_${user.uid}`, browserTimeZone);
    } catch {
      // ignore storage quota errors
    }
  }, [browserTimeZone, user?.uid]);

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
        user={user}
        isAdmin={isAdmin}
        onOpenAuthModal={() => setShowWelcomeModal(true)}
        onOpenAdminHub={() => openOrganizerHub('reports')}
        onSignOut={() => void signOutMember()}
      />
      <PageTableOfContents isAdmin={isAdmin} />

      <main className="flex-1">
        <HeroSection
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
          onJoinToday={() => setShowWelcomeModal(true)}
        />

        <ReachMapSection
          reachSummary={reachSummary}
          chapters={chapters}
          onJoinToday={() => setShowWelcomeModal(true)}
        />

        <MemberHoursPortal
          user={user}
          profile={profile}
          isAdmin={isAdmin}
          logs={hourLogs}
          tracks={tracks}
          chapters={chapters}
          selectedCategory={selectedProjectCategory}
          onSelectCategory={(category) => setSelectedProjectCategory(category)}
          isLoadingLogs={isLoadingLogs}
          onOpenAuthModal={() => openAuthModal('signup')}
          onOpenExistingMemberModal={() => openAuthModal('existing')}
          onLogHours={handleLogHours}
          onDeleteLog={handleDeleteLog}
          onUpdateGoal={handleUpdateGoal}
        />

        <UpcomingEventsSection
          events={upcomingEvents}
          isAdmin={isAdmin}
          onSaveEvent={handleSaveEvent}
          onDeleteEvent={handleDeleteEvent}
          onSubmitEventPhotos={(category) => {
            setSelectedProjectCategory(category);
            document
              .getElementById('member-portal')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        />

        <CoursesSection
          courses={courses}
          isAdmin={isAdmin}
          onSaveCourse={handleSaveCourse}
          onDeleteCourse={handleDeleteCourse}
        />

        <PublishedWorksSection
          works={publishedWorks}
          isAdmin={isAdmin}
          onUnpublish={async (workId) => {
            await unpublishWork(workId);
            setPublishedWorks((prev) => prev.filter((w) => w.id !== workId));
          }}
        />

        <VolunteerSlideSection
          tracks={tracks}
          user={user}
          isAdmin={isAdmin}
          siteMedia={siteMedia}
          onSaveSiteMedia={handleSaveSiteMedia}
          onResetSiteMedia={handleResetSiteMedia}
          selectedCategory={selectedProjectCategory}
          onSaveTrack={handleSaveTrack}
          onSelectProjectCategory={(category) => setSelectedProjectCategory(category)}
          onOpenEmailExplorer={() => setShowEmailExplorerModal(true)}
          onSubmitSignup={async (input) => {
            const res = await submitVolunteerSignup({
              uid: user?.uid || 'guest',
              ...input,
            });
            await refreshReachAndChapters();
            return res;
          }}
        />

        <PartnershipsAndDonateSection
          onSubmitPartnership={(input) => submitPartnershipRequest(input)}
        />

        <ChaptersSection
          chapters={chapters}
          onSubmitChapter={async (input) => {
            const res = await submitChapterApplication(input);
            setChapters((prev) => [res.directoryEntry, ...prev]);
            return res;
          }}
        />

        <SuggestionsSection
          user={user}
          onSubmitSuggestion={(input: {
            authorName: string;
            authorEmail: string;
            category: SuggestionCategory;
            title: string;
            details: string;
            researchCitation: string;
          }) =>
            submitCommunitySuggestion({
              uid: user?.uid || 'guest',
              ...input,
            })
          }
        />

        <PinkHeartGameSection />

        {isAdmin && (
          <FounderViewSection
            user={user}
            isAdmin={isAdmin}
            onOpenAdminHub={(tab) => openOrganizerHub(tab || 'reports')}
            onSignInFounder={handleGoogleAuth}
            isAuthenticating={isAuthenticating}
          />
        )}
      </main>

      <footer className="bg-[#FFFFFF] border-t border-[#EBD8CE] py-10">
        <div className="max-w-7xl mx-auto px-6 space-y-6">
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
                <a href="#reach-map" className="hover:text-[#1D1716]">
                  Reach Map
                </a>
                <a href="#member-portal" className="hover:text-[#1D1716]">
                  Hours Portal
                </a>
                <a href="#events" className="hover:text-[#1D1716]">
                  Events
                </a>
                <a href="#courses" className="hover:text-[#1D1716]">
                  Courses
                </a>
                <a href="#published-works" className="hover:text-[#1D1716]">
                  Published Works
                </a>
                <a href="#volunteer" className="hover:text-[#1D1716]">
                  Volunteer &amp; Research
                </a>
                <a href="#partnerships" className="hover:text-[#1D1716]">
                  Partnerships
                </a>
                <a href="#chapters" className="hover:text-[#1D1716]">
                  Chapters
                </a>
                <a href="#officers" className="hover:text-[#1D1716]">
                  Officers
                </a>
                <a href="#donate" className="hover:text-[#1D1716]">
                  Donate
                </a>
                <a href="#suggestions" className="hover:text-[#1D1716]">
                  Suggestions
                </a>
                <a href="#pink-game" className="hover:text-[#1D1716]">
                  Heart Game
                </a>
                {isAdmin && (
                  <a href="#founder-view" className="hover:text-[#1D1716]">
                    Founder View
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
          onSaveEvent={handleSaveEvent}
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

      {showEmailExplorerModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="email-explorer-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1716]/65 backdrop-blur-xs"
        >
          <div className="w-full max-w-6xl max-h-[92vh] bg-white border border-[#EBD8CE] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-[#EBD8CE] flex items-center justify-between bg-[#FFF9F6]">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#801824]">
                  Automated Outreach &amp; Template Variables
                </p>
                <h2
                  id="email-explorer-modal-title"
                  className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716]"
                >
                  All{' '}
                  {EMAIL_TEMPLATE_CATALOG.filter((t) => t.channel !== 'Certificates').length}{' '}
                  Automated Emails &amp; Live Template Variables
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowEmailExplorerModal(false)}
                aria-label="Close automated emails preview"
                className="p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <EmailTemplatesExplorer
                isAdmin={false}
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
