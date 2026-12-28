import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  Download,
  ExternalLink,
  FileBarChart2,
  FlaskConical,
  Image as ImageIcon,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldAlert,
  TableProperties,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AiReviewVerdict,
  ChapterApplication,
  ChapterDirectoryEntry,
  CommunitySuggestion,
  EmailNotification,
  FunFact,
  GeographicReachEntry,
  HourCategory,
  HourLog,
  MemberProfile,
  MemberTrack,
  PartnershipRequest,
  PreRegisteredMember,
  PublishedWork,
  SiteMediaItem,
  SystemTestCheckResult,
  UpcomingEvent,
  UpcomingEventStatus,
  VolunteerSignup,
  VolunteerTrack,
} from '../types';
import {
  PRE_REGISTERED_MEMBERS,
  parseBulkRosterText,
} from '../data/preRegisteredMembers';
import { SEED_APPROVED_CHAPTERS, SEED_SITE_MEDIA } from '../data/seedCatalog';
import {
  deleteAdminRecord,
  deleteChapterEntry,
  denyHourLogWithReason,
  dispatchSystemTestRunEmail,
  fetchAdminHubData,
  fetchFunFacts,
  fetchPreRegisteredMembersFromDb,
  promoteFunFactViaOfficer,
  publishHourLogWork,
  runDryRunAiReview,
  saveFunFact,
  savePreRegisteredMemberRecords,
  saveVolunteerTrack,
  sendCadenceBatchEmail,
  sendCertificateEmail,
  sendFounderTestEmail,
  sendMonthlyMemberReportEmail,
  unpublishWork,
  updateAdminRecordStatus,
  updateChapterDirectoryDetails,
  updateChapterStatus,
  uploadFounderMediaFile,
  verifyHourLogAndCheckMilestone,
} from '../services/cardioStore';
import {
  ACTIVITY_ALLOTMENTS,
  ADMIN_EMAIL,
  buildMemberLocationSheet,
  buildMemberLocationSheetCsv,
  buildMonthlyMemberReport,
  buildMonthlyReportCsv,
  canPublishHourLogWork,
  classifyAndSortEvents,
  formatDaysAgo,
  formatEventCountdown,
  FOUNDER_NAME,
  isWebsitePublishOptIn,
  isWritingResearchCategory,
  runWebsiteSystemTestSuite,
  sanitizeId,
} from '../utils/cardioDomain';
import { BrandLogo } from './BrandLogo';
import { EmailTemplatesExplorer } from './EmailTemplatesExplorer';
import { CertificateStudio } from './CertificateStudio';
import { PdfAttachmentPreview } from './PdfAttachmentPreview';
import { EditUserModal, type EditableUserDraft } from './EditUserModal';
import type { CertificateTemplateId } from '../utils/certificates';

interface OrganizerHubModalProps {
  isOpen: boolean;
  initialTab?: AdminTab;
  tracks: VolunteerTrack[];
  events: UpcomingEvent[];
  siteMedia: SiteMediaItem[];
  directoryChapters?: ChapterDirectoryEntry[];
  onSaveEvent: (event: Omit<UpcomingEvent, 'updatedAt'>) => Promise<void>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onSaveSiteMedia: (media: Omit<SiteMediaItem, 'updatedAt'>) => Promise<void>;
  onResetSiteMedia: (mediaId: string) => Promise<void>;
  onClose: () => void;
  onRefreshPublicData: () => Promise<void>;
}

export type AdminTab =
  | 'sheet'
  | 'rules'
  | 'hours'
  | 'events'
  | 'media'
  | 'emails'
  | 'tests'
  | 'reports'
  | 'chapters'
  | 'certificates'
  | 'signups'
  | 'partnerships'
  | 'suggestions'
  | 'notifications';

const CATEGORY_TO_TRACK_ID: Record<HourCategory, string> = {
  'Digital Graphic Design': 'track_digital_design',
  'Social Media Post / Short Video': 'track_social_video',
  'PSA / Short Video Content': 'track_psa_short_video',
  'Short Research Article': 'track_short_research',
  'Long Research Essay': 'track_long_research',
  'Personal Story Essay': 'track_personal_story',
  'Cardiovascular Disease Impact Statement': 'track_cvd_impact',
  'Physical Get-Well Card Creation': 'track_physical_cards',
  'Digital Get-Well Card Creation': 'track_digital_cards',
  'Social Event Attendance': 'track_social_events',
  'Cardiac Crusades AED Mapping': 'track_aed_mapping',
};

export const OrganizerHubModal: React.FC<OrganizerHubModalProps> = ({
  isOpen,
  initialTab,
  tracks,
  events,
  siteMedia,
  directoryChapters = [],
  onSaveEvent,
  onDeleteEvent,
  onSaveSiteMedia,
  onResetSiteMedia,
  onClose,
  onRefreshPublicData,
}) => {
  const [tab, setTab] = useState<AdminTab>(initialTab || 'sheet');
  const [loading, setLoading] = useState(false);
  const [members, setMembers] = useState<MemberProfile[]>([]);
  const [dbPreRegistered, setDbPreRegistered] = useState<PreRegisteredMember[]>([]);
  const [partnerships, setPartnerships] = useState<PartnershipRequest[]>([]);
  const [signups, setSignups] = useState<VolunteerSignup[]>([]);
  const [suggestions, setSuggestions] = useState<CommunitySuggestion[]>([]);
  const [queuedFunFacts, setQueuedFunFacts] = useState<FunFact[]>([]);
  const [deletingRecordId, setDeletingRecordId] = useState<string | null>(null);
  const [promotingFactKey, setPromotingFactKey] = useState<string | null>(null);
  const [notifications, setNotifications] = useState<EmailNotification[]>([]);
  const [hourLogs, setHourLogs] = useState<HourLog[]>([]);
  const [publishedWorks, setPublishedWorks] = useState<PublishedWork[]>([]);
  const [publishingLogId, setPublishingLogId] = useState<string | null>(null);
  const [chapters, setChapters] = useState<ChapterApplication[]>([]);
  const [remoteDirectoryChapters, setRemoteDirectoryChapters] = useState<
    ChapterDirectoryEntry[]
  >([]);
  const [chapterFounderDrafts, setChapterFounderDrafts] = useState<
    Record<string, string>
  >({});
  const [savingFounderId, setSavingFounderId] = useState<string | null>(null);
  const [certPrefill, setCertPrefill] = useState<{
    key: number;
    templateId: CertificateTemplateId;
    chapterName?: string;
    leaderName?: string;
    volunteerName?: string;
    hours?: number;
  }>({ key: 0, templateId: 'volunteer_welcome' });
  const [reachEntries, setReachEntries] = useState<GeographicReachEntry[]>([]);

  // Sheet filter & bulk importer
  const [sheetSearch, setSheetSearch] = useState('');
  const [showBulkImporter, setShowBulkImporter] = useState(false);
  const [bulkRosterDraft, setBulkRosterDraft] = useState('');
  const [importingRoster, setImportingRoster] = useState(false);
  const [editingUser, setEditingUser] = useState<EditableUserDraft | null>(null);

  // Events quick editor inside Hub
  const [evtTitle, setEvtTitle] = useState('');
  const [evtDesc, setEvtDesc] = useState('');
  const [evtLocation, setEvtLocation] = useState('');
  const [evtDateLocal, setEvtDateLocal] = useState('');
  const [evtStatus, setEvtStatus] = useState<UpcomingEventStatus>('scheduled');
  const [evtFlyerUrl, setEvtFlyerUrl] = useState('');
  const [evtFlyerLink, setEvtFlyerLink] = useState('');
  const [evtRsvpUrl, setEvtRsvpUrl] = useState('');
  const [uploadingEvtFlyer, setUploadingEvtFlyer] = useState(false);
  const [savingEvt, setSavingEvt] = useState(false);

  // Site Photos drafts
  const [mediaDrafts, setMediaDrafts] = useState<
    Record<string, { imageUrl: string; altText: string }>
  >({});
  const [uploadingMediaId, setUploadingMediaId] = useState<string | null>(null);
  const [savingMediaId, setSavingMediaId] = useState<string | null>(null);

  // Monthly reports
  const [reportMonth, setReportMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [sendingReport, setSendingReport] = useState(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Track Rules Editor state
  const [selectedRuleTrackId, setSelectedRuleTrackId] = useState<string>(
    tracks[0]?.id || 'track_digital_design'
  );
  const [rulesDraft, setRulesDraft] = useState('');
  const [restrictionsDraft, setRestrictionsDraft] = useState('');
  const [tutorialsDraft, setTutorialsDraft] = useState('');
  const [savingRules, setSavingRules] = useState(false);

  // System Test Suite + Live Gemini Reviewer Dry-Run + Test Email Tool
  const [testResults, setTestResults] = useState<SystemTestCheckResult[] | null>(null);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const [aiTestCategory, setAiTestCategory] = useState<HourCategory>('Digital Graphic Design');
  const [aiTestTitle, setAiTestTitle] = useState(
    'Sample Hypertension Infographic (Pass Check)'
  );
  const [aiTestUrl, setAiTestUrl] = useState('https://www.canva.com/design/sample-edit');
  const [aiTestText, setAiTestText] = useState(
    'Slide text (18 words): High blood pressure often has no symptoms. Check your numbers monthly and move 30 minutes daily. Source: American Heart Association (AHA, 2025). Includes AHU Health logo in top-left corner; Instagram Feature Opt-In checked.'
  );
  const [aiRunningTest, setAiRunningTest] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<AiReviewVerdict | null>(null);
  const [aiTestError, setAiTestError] = useState<string | null>(null);

  const [testEmailTo, setTestEmailTo] = useState(ADMIN_EMAIL);
  const [testEmailTemplate, setTestEmailTemplate] = useState<
    | 'welcome_certificate_preview'
    | 'denial_preview'
    | 'approval_preview'
    | 'signup_preview'
    | 'biweekly_preview'
    | 'event_blast_preview'
    | 'custom'
  >('welcome_certificate_preview');
  const [testEmailSubject, setTestEmailSubject] = useState('AHU Health Automated Test');
  const [testEmailBody, setTestEmailBody] = useState(
    'Testing automated volunteer review and member notification delivery from All Hearts United.'
  );
  const [testEmailResult, setTestEmailResult] = useState<{
    emailed: boolean;
    recipientEmail: string;
    previewSubject: string;
    previewText: string;
    previewHtml?: string;
    attachedPdfFilename?: string;
    attachedPdfBase64?: string;
    reason?: string;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [data, preRes, healthRes, fsFacts, apiFactsRes] = await Promise.all([
        fetchAdminHubData(),
        fetchPreRegisteredMembersFromDb(),
        fetch('/api/health').catch(() => null),
        fetchFunFacts().catch(() => [] as FunFact[]),
        fetch('/api/fun-facts').catch(() => null),
      ]);
      setMembers(data.members);
      setDbPreRegistered(preRes);
      setPartnerships(data.partnerships);
      setSignups(data.signups);
      setSuggestions(data.suggestions);
      setNotifications(data.notifications);
      setHourLogs(data.hourLogs);
      setPublishedWorks(data.publishedWorks);
      setChapters(data.chapters);
      setRemoteDirectoryChapters(data.chapterDirectory || []);
      setReachEntries(data.reachEntries);

      const mergedFacts = new Map<string, FunFact>();
      for (const f of fsFacts) {
        if (f?.id) mergedFacts.set(f.id, f);
      }
      if (apiFactsRes && apiFactsRes.ok) {
        const apiJson = (await apiFactsRes.json().catch(() => ({}))) as {
          funFacts?: FunFact[];
        };
        for (const f of apiJson.funFacts || []) {
          if (f?.id) mergedFacts.set(f.id, f);
        }
      }
      setQueuedFunFacts(Array.from(mergedFacts.values()));

      if (healthRes && healthRes.ok) {
        const health = (await healthRes.json()) as {
          emailConfigured?: boolean;
          geminiConfigured?: boolean;
        };
        setEmailConfigured(Boolean(health.emailConfigured));
        setGeminiConfigured(Boolean(health.geminiConfigured));
      }
    } catch (err) {
      setStatusBanner(
        err instanceof Error
          ? err.message
          : 'Could not refresh organizer hub records.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (initialTab) setTab(initialTab);
      void loadData();
    }
  }, [isOpen, initialTab]);

  const activeRuleTrack = useMemo(
    () => tracks.find((t) => t.id === selectedRuleTrackId) || tracks[0],
    [tracks, selectedRuleTrackId]
  );

  useEffect(() => {
    if (activeRuleTrack) {
      setRulesDraft(activeRuleTrack.rules.join('\n'));
      setRestrictionsDraft(activeRuleTrack.restrictions.join('\n'));
      setTutorialsDraft(activeRuleTrack.tutorials.join('\n'));
    }
  }, [activeRuleTrack]);

  useEffect(() => {
    const nextDrafts: Record<string, { imageUrl: string; altText: string }> = {};
    for (const seed of SEED_SITE_MEDIA) {
      const active = siteMedia.find((m) => m.id === seed.id) || seed;
      nextDrafts[seed.id] = {
        imageUrl: active.imageUrl,
        altText: active.altText,
      };
    }
    setMediaDrafts(nextDrafts);
  }, [siteMedia]);

  const memberLocationRows = useMemo(
    () =>
      buildMemberLocationSheet({
        members,
        signups,
        hourLogs,
        preRegistered: [...PRE_REGISTERED_MEMBERS, ...dbPreRegistered],
      }),
    [members, signups, hourLogs, dbPreRegistered]
  );

  const filteredLocationRows = useMemo(() => {
    const q = sheetSearch.trim().toLowerCase();
    if (!q) return memberLocationRows;
    return memberLocationRows.filter(
      (r) =>
        r.fullName.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        r.location.toLowerCase().includes(q) ||
        r.state.toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q) ||
        r.trackOrRole.toLowerCase().includes(q)
    );
  }, [memberLocationRows, sheetSearch]);

  const mergedAdminChapters = useMemo(() => {
    const appById = new Map<string, ChapterApplication>();
    for (const app of chapters) {
      appById.set(app.id, app);
    }

    const dirById = new Map<string, ChapterDirectoryEntry>();
    for (const seed of SEED_APPROVED_CHAPTERS) {
      dirById.set(seed.id, seed);
    }
    for (const ch of directoryChapters) {
      dirById.set(ch.id, ch);
    }
    for (const ch of remoteDirectoryChapters) {
      dirById.set(ch.id, ch);
    }

    const combined: Array<{
      directoryEntry: ChapterDirectoryEntry;
      application?: ChapterApplication;
    }> = [];
    const seenIds = new Set<string>();

    for (const app of chapters) {
      seenIds.add(app.id);
      const dir = dirById.get(app.id);
      const entry: ChapterDirectoryEntry = {
        id: app.id,
        chapterName: dir?.chapterName || app.chapterName,
        founderName: dir?.founderName || app.applicantName,
        location: dir?.location || app.location,
        city: dir?.city || app.city,
        state: dir?.state || app.state,
        country: dir?.country || app.country,
        sponsorSummary:
          dir?.sponsorSummary || `${app.sponsorName} · ${app.sponsorAffiliation}`,
        ideasAndOfferings: dir?.ideasAndOfferings || app.ideasAndOfferings,
        status: dir?.status || app.status,
      };
      combined.push({ directoryEntry: entry, application: app });
    }

    for (const rawDir of dirById.values()) {
      if (seenIds.has(rawDir.id)) continue;
      seenIds.add(rawDir.id);
      const dir =
        rawDir.id === 'chap_apex_nc'
          ? {
              ...rawDir,
              chapterName:
                !rawDir.chapterName ||
                rawDir.chapterName === 'Apex Chapter (North Carolina)'
                  ? 'Apex North Carolina Chapter'
                  : rawDir.chapterName,
              founderName:
                !rawDir.founderName ||
                rawDir.founderName.trim().toLowerCase() === 'apex chapter founder'
                  ? 'Gaurav Talanki Girish'
                  : rawDir.founderName,
            }
          : rawDir;
      combined.push({
        directoryEntry: dir,
        application: appById.get(dir.id),
      });
    }

    return combined.filter(
      ({ directoryEntry, application }) =>
        !(
          directoryEntry.chapterName.trim().toLowerCase() === 'oakridge heart chapter' &&
          (application?.applicantEmail || '').trim().toLowerCase() === 'jane.doe@example.com'
        )
    );
  }, [chapters, directoryChapters, remoteDirectoryChapters]);

  const chapterDirectoryPreview = useMemo(
    () => mergedAdminChapters.map((item) => item.directoryEntry),
    [mergedAdminChapters]
  );

  const report = useMemo(
    () =>
      buildMonthlyMemberReport({
        monthKey: reportMonth,
        members,
        hourLogs,
        signups,
        partnerships,
        suggestions,
        chapters: chapterDirectoryPreview,
        reachEntries,
      }),
    [
      reportMonth,
      members,
      hourLogs,
      signups,
      partnerships,
      suggestions,
      chapterDirectoryPreview,
      reachEntries,
    ]
  );

  if (!isOpen) return null;

  const handleSaveTrackRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRuleTrack) return;
    setSavingRules(true);
    setStatusBanner(null);
    const splitLines = (txt: string) =>
      txt
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 15);
    try {
      await saveVolunteerTrack({
        ...activeRuleTrack,
        tutorials: splitLines(tutorialsDraft),
        templates: activeRuleTrack.templates || [],
        rules: splitLines(rulesDraft),
        restrictions: splitLines(restrictionsDraft),
      });
      await onRefreshPublicData();
      setStatusBanner(
        `Saved updated rules & restrictions for "${activeRuleTrack.title}" — Gemini AI reviewer will enforce these immediately.`
      );
    } finally {
      setSavingRules(false);
    }
  };

  const handleDownloadSheetCsv = () => {
    const csv = buildMemberLocationSheetCsv(filteredLocationRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-hearts-united-members-locations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleBulkRosterImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseBulkRosterText(bulkRosterDraft);
    if (parsed.length === 0) {
      setStatusBanner('No valid email or member lines detected to import.');
      return;
    }
    setImportingRoster(true);
    setStatusBanner(null);
    try {
      await savePreRegisteredMemberRecords(parsed);
      setBulkRosterDraft('');
      setShowBulkImporter(false);
      await loadData();
      setStatusBanner(
        `Imported ${parsed.length} member record(s) into your Members & Locations Sheet!`
      );
    } finally {
      setImportingRoster(false);
    }
  };

  const handleHubFlyerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingEvtFlyer(true);
    try {
      const url = await uploadFounderMediaFile(file, 'event_flyer');
      setEvtFlyerUrl(url);
      setStatusBanner('Uploaded event flyer image.');
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Could not upload event flyer.'
      );
    } finally {
      setUploadingEvtFlyer(false);
    }
  };

  const handleCreateHubEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (evtTitle.trim().length < 2) return;
    setSavingEvt(true);
    setStatusBanner(null);
    try {
      const isoDate =
        evtStatus === 'coming_soon' || !evtDateLocal
          ? ''
          : new Date(evtDateLocal).toISOString();
      await onSaveEvent({
        id: sanitizeId('evt'),
        title: evtTitle,
        description: evtDesc,
        location: evtLocation || 'Virtual / Chapter Locations',
        eventDateTime: isoDate,
        status: evtStatus === 'coming_soon' || !isoDate ? 'coming_soon' : 'scheduled',
        flyerUrl: evtFlyerUrl,
        flyerLink: evtFlyerLink,
        rsvpUrl: evtRsvpUrl,
      });
      setEvtTitle('');
      setEvtDesc('');
      setEvtLocation('');
      setEvtDateLocal('');
      setEvtFlyerUrl('');
      setEvtFlyerLink('');
      setEvtRsvpUrl('');
      setStatusBanner('Saved event to Upcoming Events & Archive.');
    } finally {
      setSavingEvt(false);
    }
  };

  const handleHubSitePhotoUpload = async (
    mediaId: string,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMediaId(mediaId);
    try {
      const url = await uploadFounderMediaFile(file, mediaId);
      setMediaDrafts((prev) => ({
        ...prev,
        [mediaId]: {
          imageUrl: url,
          altText: prev[mediaId]?.altText || '',
        },
      }));
      setStatusBanner('Photo uploaded! Click Save Photo to publish it live on the website.');
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Unable to upload photo.');
    } finally {
      setUploadingMediaId(null);
    }
  };

  const handleSendMonthlyReport = async () => {
    setStatusBanner(null);
    setSendingReport(true);
    try {
      const result = await sendMonthlyMemberReportEmail(report);
      await loadData();
      if (result.emailed) {
        setStatusBanner(
          `Monthly Member Report (${report.monthLabel}) emailed directly to ${result.recipientEmail}!`
        );
      } else {
        setStatusBanner(
          result.reason ||
            `Monthly Member Report (${report.monthLabel}) compiled and logged. Add SMTP_USER + SMTP_PASS (Gmail App Password) in Secrets for 1-click direct sending, or click "Open in Email App" / "Download CSV" below.`
        );
      }
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Unable to process monthly report.'
      );
    } finally {
      setSendingReport(false);
    }
  };

  const handleDownloadCsv = () => {
    const csv = buildMonthlyReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-hearts-united-member-report-${report.monthKey}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadHtml = () => {
    const blob = new Blob([report.htmlBody], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `all-hearts-united-member-report-${report.monthKey}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const mailtoReportHref = `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(
    `Monthly Member Report — ${report.monthLabel} — All Hearts United`
  )}&body=${encodeURIComponent(report.plainTextBody.slice(0, 1800))}`;

  const addIsoDaysLocal = (isoDate: string, days: number): string => {
    const [y, m, d] = isoDate.split('-').map((n) => Number(n) || 0);
    const dt = new Date(Date.UTC(y, Math.max(0, m - 1), d + days));
    return dt.toISOString().slice(0, 10);
  };

  const handleDeleteAdminRecord = async (
    collectionName: 'partnership_requests' | 'suggestions',
    docId: string,
    label: string
  ) => {
    setDeletingRecordId(docId);
    setStatusBanner(null);
    try {
      await deleteAdminRecord(collectionName, docId);
      if (collectionName === 'partnership_requests') {
        setPartnerships((prev) => prev.filter((p) => p.id !== docId));
      } else {
        setSuggestions((prev) => prev.filter((s) => s.id !== docId));
      }
      setStatusBanner(`Deleted "${label}".`);
      await loadData();
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : `Could not delete "${label}".`
      );
    } finally {
      setDeletingRecordId(null);
    }
  };

  const handlePromoteFunFact = async (
    suggestion: CommunitySuggestion,
    scheduleMode: 'today' | 'next' | 'queue' = 'next'
  ) => {
    const key = `${suggestion.id}_${scheduleMode}`;
    setPromotingFactKey(key);
    setStatusBanner(null);
    const factText = `${suggestion.title}: ${suggestion.details}`.slice(0, 480);
    const baseCitation = suggestion.researchCitation || 'Community Research Suggestion';
    const creditName = (suggestion.authorName || '').trim();
    const creditCitation =
      creditName && !baseCitation.toLowerCase().includes(creditName.toLowerCase()) && !/suggested by/i.test(baseCitation)
        ? `${baseCitation} · Suggested by ${creditName}`.slice(0, 240)
        : baseCitation.slice(0, 240);

    try {
      let scheduledFact: Omit<FunFact, 'createdAt'> | null = null;
      let creditEmailSent = false;
      let creditEmailReason: string | undefined;

      try {
        const res = await promoteFunFactViaOfficer({
          fact: factText,
          sourceCitation: baseCitation,
          category: 'Community Research',
          suggestionId: suggestion.id,
          suggestedByName: creditName || undefined,
          suggestedByEmail: suggestion.authorEmail || undefined,
          scheduleMode,
        });
        scheduledFact = {
          id: res.funFact.id,
          fact: res.funFact.fact,
          sourceCitation: res.funFact.sourceCitation,
          category: res.funFact.category,
          activeDate: res.funFact.activeDate,
          isFeatured: true,
        };
        creditEmailSent = Boolean(res.creditEmailSent);
        creditEmailReason = res.creditEmailReason;
      } catch {
        // Fallback for Firebase-only Admin sessions without server cookie
        const todayIso = new Date().toISOString().slice(0, 10);
        let targetDate = todayIso;
        if (scheduleMode === 'next') {
          targetDate = addIsoDaysLocal(todayIso, 1);
        } else if (scheduleMode === 'queue') {
          const taken = new Set(
            queuedFunFacts
              .filter((f) => !f.id.startsWith('bank_fact_'))
              .map((f) => f.activeDate)
          );
          let cursor = addIsoDaysLocal(todayIso, 1);
          for (let i = 0; i < 365 && taken.has(cursor); i++) {
            cursor = addIsoDaysLocal(cursor, 1);
          }
          targetDate = cursor;
        }
        scheduledFact = {
          id: sanitizeId('fact'),
          fact: factText,
          sourceCitation: creditCitation,
          category: 'Community Research',
          activeDate: targetDate,
          isFeatured: true,
        };
        creditEmailReason = 'server_session_unavailable';
      }

      if (scheduledFact) {
        await saveFunFact(scheduledFact);
      }
      await updateAdminRecordStatus('suggestions', suggestion.id, 'status', 'approved').catch(
        () => {}
      );
      await Promise.all([loadData(), onRefreshPublicData()]);

      const whenLabel =
        scheduleMode === 'today'
          ? `for today (${scheduledFact?.activeDate})`
          : scheduleMode === 'next'
            ? `as the next fun fact (${scheduledFact?.activeDate})`
            : `in the upcoming queue (${scheduledFact?.activeDate})`;
      const emailNote = suggestion.authorEmail
        ? creditEmailSent
          ? ` Emailed ${suggestion.authorEmail} to let them know their fact is featured!`
          : ` Credit email prepared for ${suggestion.authorEmail} (${creditEmailReason || 'configure SMTP to send live email'}).`
        : '';
      setStatusBanner(
        `Scheduled fun fact ${whenLabel}${creditName ? ` · Credited to ${creditName}` : ''}.${emailNote}`
      );
    } catch (err) {
      setStatusBanner(
        err instanceof Error ? err.message : 'Could not schedule fun fact.'
      );
    } finally {
      setPromotingFactKey(null);
    }
  };

  const handleRunSystemTests = () => {
    const results = runWebsiteSystemTestSuite({
      members,
      hourLogs,
      signups,
      partnerships,
      suggestions,
      chapters: chapterDirectoryPreview,
      reachEntries,
    });
    setTestResults(results);
    const passed = results.filter((r) => r.passed).length;
    setStatusBanner(
      `System Test Run complete: ${passed}/${results.length} checks passed.`
    );
  };

  const handleDispatchTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const checks =
        testResults ||
        runWebsiteSystemTestSuite({
          members,
          hourLogs,
          signups,
          partnerships,
          suggestions,
          chapters: chapterDirectoryPreview,
          reachEntries,
        });
      setTestResults(checks);
      const passedCount = checks.filter((c) => c.passed).length;
      const summary = `[TEST RUN] ${passedCount}/${checks.length} website verification checks passed. Geographic reach: ${report.countriesReached.length} countries (${report.countriesReached.join(', ')}), ${report.statesReached.length} states. Chapters: ${report.chaptersApproved} approved, ${report.chaptersPending} pending.`;
      const status = await dispatchSystemTestRunEmail(summary);
      await loadData();
      setStatusBanner(
        status === 'emailed'
          ? `[TEST RUN] preview email sent to ${ADMIN_EMAIL}!`
          : `[TEST RUN] preview logged to Email Queue for ${ADMIN_EMAIL}.`
      );
    } finally {
      setSendingTestEmail(false);
    }
  };

  const loadSampleAiScenario = (mode: 'pass' | 'fail') => {
    setAiTestResult(null);
    setAiTestError(null);
    if (mode === 'pass') {
      setAiTestCategory('Short Research Article');
      setAiTestTitle('Hypertension in Young Adults (620 words)');
      setAiTestUrl('https://docs.google.com/document/d/sample-heart-article');
      setAiTestText(
        'Submitted 620-word original research article titled "Rising Blood Pressure Trends in Young Adults" with an engaging introduction, 3 subheaded body sections (Epidemiology, Lifestyle Modulators, Community Screening), and a conclusion. Includes in-text citations (CDC, 2024; AHA, 2025; Whelton et al., 2023) and a complete APA 7th Edition reference list citing CDC, Circulation (AHA), and PubMed/NIH.'
      );
    } else {
      setAiTestCategory('Digital Graphic Design');
      setAiTestTitle('Heart Cure Graphic Draft');
      setAiTestUrl('https://www.shutterstock.com/watermarked-preview');
      setAiTestText(
        'Used a watermarked stock photo background with neon green text saying "Eating lemons cures heart disease!" No AHA/CDC citation at the bottom, and 65 words crammed onto one slide without the AHU Health logo.'
      );
    }
  };

  const handleRunAiTestReview = async () => {
    setAiRunningTest(true);
    setAiTestResult(null);
    setAiTestError(null);
    const matchingTrack =
      tracks.find((t) => t.id === CATEGORY_TO_TRACK_ID[aiTestCategory]) || tracks[0];
    const allotment = ACTIVITY_ALLOTMENTS.find((a) => a.category === aiTestCategory);
    try {
      const verdict = await runDryRunAiReview({
        opportunityTitle: aiTestTitle,
        category: aiTestCategory,
        claimedHours: allotment?.fixedHours || 1,
        projectUrl: aiTestUrl,
        submissionText: aiTestText,
        trackTutorials: matchingTrack?.tutorials || [],
        trackRules: matchingTrack?.rules || [],
        trackRestrictions: matchingTrack?.restrictions || [],
      });
      setAiTestResult(verdict);
      setStatusBanner(
        `Gemini AI Reviewer dry-run completed (${verdict.approved ? 'APPROVED' : 'DENIED — Personalized Email Generated'}). No real hours modified.`
      );
    } catch (err) {
      setAiTestError(err instanceof Error ? err.message : 'Unable to run AI check.');
    } finally {
      setAiRunningTest(false);
    }
  };

  const handleSendTestEmailPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTestEmail(true);
    setTestEmailResult(null);
    setStatusBanner(null);
    try {
      const res = await sendFounderTestEmail({
        to: testEmailTo,
        templateType: testEmailTemplate,
        customSubject: testEmailSubject,
        customBody: testEmailBody,
        sampleMemberName: 'Jane Doe',
        sampleCategory: aiTestCategory,
      });
      setTestEmailResult(res);
      await loadData();
      setStatusBanner(
        res.emailed
          ? `Test email dispatched directly to ${res.recipientEmail}!`
          : `Test email compiled & logged to Email Queue for ${res.recipientEmail}. Configure SMTP_USER + SMTP_PASS to send live to external inboxes.`
      );
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'Could not send test email.');
    } finally {
      setSendingTestEmail(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="organizer-hub-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-[#1D1716]/60 backdrop-blur-xs"
    >
      <div className="w-full max-w-6xl max-h-[92vh] bg-white border border-[#EBD8CE] rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-4 sm:px-6 py-4 border-b border-[#EBD8CE] flex items-center justify-between gap-3 bg-[#FFF9F6]">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo className="w-9 h-9 sm:w-10 sm:h-10 shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-semibold uppercase tracking-widest text-[#801824] truncate">
                Private Organizer Hub · Founder {FOUNDER_NAME}
              </p>
              <h2 id="organizer-hub-title" className="font-serif text-lg sm:text-2xl font-semibold text-[#1D1716] truncate">
                Members Sheet, AI Rules, Reviews, Test Emails &amp; Inbox
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={loadData}
              aria-label="Refresh organizer inbox"
              className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close organizer hub"
              className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="px-4 sm:px-6 pt-3 border-b border-[#EBD8CE] flex flex-nowrap sm:flex-wrap overflow-x-auto no-scrollbar gap-1.5 shrink-0">
          {(
            [
              { id: 'sheet', label: `Members & Locations (${memberLocationRows.length})` },
              { id: 'rules', label: 'AI Rules & Tracks' },
              { id: 'hours', label: `Projects & Hours (${hourLogs.length})` },
              { id: 'events', label: `Events (${events.length})` },
              { id: 'media', label: 'Site Photos' },
              { id: 'emails', label: 'All Emails & Variables (10)' },
              { id: 'tests', label: 'AI Test Run & Test Emails' },
              { id: 'reports', label: 'Monthly Reports' },
              { id: 'chapters', label: `Chapters (${mergedAdminChapters.length})` },
              { id: 'certificates', label: 'Certificates (4)' },
              { id: 'signups', label: `Sign-Ups (${signups.length})` },
              { id: 'partnerships', label: `Partnerships (${partnerships.length})` },
              { id: 'suggestions', label: `Suggestions (${suggestions.length})` },
              { id: 'notifications', label: `Email Log (${notifications.length})` },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-3 py-2 min-h-[40px] text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-[#801824] text-[#801824]'
                  : 'border-transparent text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {statusBanner && (
            <div className="p-3 rounded-lg bg-[#14532D]/8 border border-[#14532D]/20 text-xs text-[#14532D] flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{statusBanner}</span>
            </div>
          )}

          {/* LIVE MEMBERS & LOCATIONS SHEET TAB */}
          {tab === 'sheet' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-[#FFF0E7] border border-[#F7B99B] rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <TableProperties className="w-5 h-5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1716]">
                      Live Auto-Updating Member Names &amp; Locations Sheet
                    </h3>
                    <p className="text-xs text-[#5E514C] mt-0.5">
                      Includes your {PRE_REGISTERED_MEMBERS.length} pre-loaded official members &amp; officers plus {dbPreRegistered.length} imported roster records, merged automatically with live Google sign-ins, Volunteer Sign-Ups, and verified hours.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowBulkImporter(!showBulkImporter)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#801824]/40 text-[#801824] text-xs font-semibold rounded-lg hover:bg-[#FFF9F6]"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{showBulkImporter ? 'Hide Bulk Importer' : 'Import / Add Members'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadSheetCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Download Live CSV</span>
                  </button>
                </div>
              </div>

              {showBulkImporter && (
                <form
                  onSubmit={handleBulkRosterImport}
                  className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-3"
                >
                  <div>
                    <h4 className="text-xs font-semibold text-[#1D1716]">
                      Paste Remaining Spreadsheet Emails or &ldquo;Name, Email, Location&rdquo; Rows
                    </h4>
                    <p className="text-[11px] text-[#5E514C] mt-0.5">
                      One member per line (either plain email, or comma/tab separated Name, Email, City State Country). School email domains automatically infer Texas / Michigan districts and existing emails deduplicate safely.
                    </p>
                  </div>
                  <textarea
                    rows={4}
                    value={bulkRosterDraft}
                    onChange={(e) => setBulkRosterDraft(e.target.value)}
                    placeholder={'elizabeth@example.com\nMaya Patel, maya.patel@student.allenisd.org, Allen, TX, USA'}
                    className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#EBD8CE] rounded-lg"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowBulkImporter(false)}
                      className="px-3 py-1.5 text-xs text-[#5E514C]"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={importingRoster}
                      className="px-4 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                    >
                      {importingRoster ? 'Importing...' : 'Save Imported Members'}
                    </button>
                  </div>
                </form>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="search"
                  value={sheetSearch}
                  onChange={(e) => setSheetSearch(e.target.value)}
                  placeholder="Search member name, email, city, state, country, or track..."
                  aria-label="Search member names and locations"
                  className="w-full sm:max-w-md px-3.5 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
                <p className="text-xs font-mono text-[#5E514C] tabular-nums">
                  Showing {filteredLocationRows.length} of {memberLocationRows.length} unique people
                </p>
              </div>

              <div className="border border-[#EBD8CE] rounded-xl overflow-hidden">
                {filteredLocationRows.length === 0 ? (
                  <p className="p-6 text-xs text-[#5E514C]">
                    No members or sign-ups match yet. New member sign-ins and volunteer form submissions appear here automatically.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#FDF2EC] text-[#5E514C] border-b border-[#EBD8CE]">
                          <th className="py-2.5 px-4 font-medium">Name &amp; Email</th>
                          <th className="py-2.5 px-4 font-medium">Location (City, State, Country)</th>
                          <th className="py-2.5 px-4 font-medium">Source &amp; Track</th>
                          <th className="py-2.5 px-4 font-medium text-right">Verified Hrs</th>
                          <th className="py-2.5 px-4 font-medium text-right">Pending</th>
                          <th className="py-2.5 px-4 font-medium">Latest Submission</th>
                          <th className="py-2.5 px-4 font-medium text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#EBD8CE]">
                        {filteredLocationRows.map((row) => {
                          const rowEmailLower = row.email.trim().toLowerCase();
                          const matchedMember = members.find(
                            (m) => (m.email || '').trim().toLowerCase() === rowEmailLower
                          );
                          const validTracks: MemberTrack[] = [
                            'Community Outreach',
                            'Cardio Research',
                            'CPR & Education',
                            'General Member',
                          ];
                          const matchedTrack = validTracks.includes(row.trackOrRole as MemberTrack)
                            ? (row.trackOrRole as MemberTrack)
                            : matchedMember?.track;
                          return (
                            <tr key={row.key} className="hover:bg-[#FFF9F6]">
                              <td className="py-2.5 px-4">
                                <p className="font-semibold text-[#1D1716]">{row.fullName}</p>
                                <p className="text-[11px] text-[#5E514C]">{row.email}</p>
                              </td>
                              <td className="py-2.5 px-4 text-[#1D1716]">{row.location}</td>
                              <td className="py-2.5 px-4 text-[#5E514C]">
                                <p className="font-medium text-[#1D1716]">{row.source}</p>
                                <p className="text-[11px]">{row.trackOrRole}</p>
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono font-semibold text-[#14532D] tabular-nums">
                                {row.verifiedHours.toFixed(1)}
                              </td>
                              <td className="py-2.5 px-4 text-right font-mono text-[#5E514C] tabular-nums">
                                {row.pendingHours.toFixed(1)}
                              </td>
                              <td className="py-2.5 px-4 text-[#5E514C]">
                                {row.latestActivity}
                                {row.deniedEntries > 0 ? ` · ${row.deniedEntries} denied` : ''}
                              </td>
                              <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingUser({
                                      id: matchedMember?.uid,
                                      originalEmail: row.email.includes('@') ? row.email : undefined,
                                      email: row.email.includes('@') ? row.email : '',
                                      displayName: row.fullName,
                                      location:
                                        row.location === 'Location not listed' ? '' : row.location,
                                      track: matchedTrack,
                                      goalHours: matchedMember?.goalHours,
                                      roleLabel: row.source,
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#EBD8CE] rounded text-[11px] font-semibold text-[#1D1716] hover:bg-[#FFF0E7]"
                                >
                                  <Pencil className="w-3 h-3 text-[#801824]" />
                                  Edit
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* LIVE AI RULES & TRACK GUIDELINES EDITOR */}
          {tab === 'rules' && (
            <form onSubmit={handleSaveTrackRules} className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs space-y-1">
                <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
                  <ShieldAlert className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Edit Rules, Restrictions &amp; Tutorials Enforced by Gemini AI</span>
                </div>
                <p className="text-[#5E514C]">
                  Insert or edit custom rules below for any of the 10 activities. Saving updates both the public Volunteer Playbook and the exact checklist Gemini evaluates before crediting hours or emailing revision reasons.
                </p>
              </div>

              <div>
                <label htmlFor="hub-rule-track-select" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                  Select Activity Track to Edit
                </label>
                <select
                  id="hub-rule-track-select"
                  value={activeRuleTrack?.id || ''}
                  onChange={(e) => setSelectedRuleTrackId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                >
                  {tracks.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="hub-rules-textarea" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Rules Checked by AI (one per line, max 15)
                  </label>
                  <textarea
                    id="hub-rules-textarea"
                    rows={5}
                    value={rulesDraft}
                    onChange={(e) => setRulesDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="hub-restrictions-textarea" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Restrictions / Disqualifiers (one per line, max 15)
                  </label>
                  <textarea
                    id="hub-restrictions-textarea"
                    rows={5}
                    value={restrictionsDraft}
                    onChange={(e) => setRestrictionsDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="hub-tutorials-textarea" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Tutorial / How-To Steps (one per line, max 15)
                  </label>
                  <textarea
                    id="hub-tutorials-textarea"
                    rows={4}
                    value={tutorialsDraft}
                    onChange={(e) => setTutorialsDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={savingRules}
                className="px-5 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
              >
                {savingRules ? 'Saving Rules...' : 'Save Rules for Playbook & AI Reviewer'}
              </button>
            </form>
          )}

          {tab === 'reports' && (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 bg-[#FFF0E7] border border-[#F7B99B] rounded-xl p-4">
                <div className="flex items-start gap-3">
                  <FileBarChart2 className="w-5 h-5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1716]">
                      Monthly Member Report Generator
                    </h3>
                    <p className="text-xs text-[#5E514C] mt-0.5">
                      Compiles deduplicated members, geographic reach (countries &amp; states), approved/pending chapters, hours, and milestone tiers directly from the website.
                    </p>
                  </div>
                </div>
                <div className="shrink-0">
                  <label htmlFor="report-month-input" className="block text-[11px] font-semibold text-[#5E514C] mb-1">
                    Report Month
                  </label>
                  <input
                    id="report-month-input"
                    type="month"
                    value={reportMonth}
                    onChange={(e) => setReportMonth(e.target.value)}
                    className="px-3 py-1.5 text-xs font-mono bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <div className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6]">
                  <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                    Registered Members
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#1D1716] tabular-nums">
                    {report.totalMembers}
                  </p>
                  <p className="text-[11px] text-[#5E514C]">
                    +{report.newMembersThisMonth} joined in {report.monthKey}
                  </p>
                </div>
                <div className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6]">
                  <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                    Reach (Countries / States)
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#801824] tabular-nums">
                    {report.countriesReached.length} / {report.statesReached.length}
                  </p>
                  <p className="text-[11px] text-[#5E514C] truncate">
                    {report.countriesReached.join(', ')}
                  </p>
                </div>
                <div className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6]">
                  <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                    Month Verified Hours
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#1D1716] tabular-nums">
                    {report.monthVerifiedHours.toFixed(1)}
                  </p>
                  <p className="text-[11px] text-[#5E514C]">
                    {report.monthPendingHours.toFixed(1)} hrs pending
                  </p>
                </div>
                <div className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6]">
                  <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                    Chapters Status
                  </p>
                  <p className="mt-1 font-mono text-2xl font-semibold text-[#1D1716] tabular-nums">
                    {report.chaptersApproved} / {report.chaptersPending}
                  </p>
                  <p className="text-[11px] text-[#5E514C]">
                    Approved / Pending approval
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={sendingReport}
                  onClick={handleSendMonthlyReport}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {sendingReport
                      ? 'Sending Report...'
                      : `Email Monthly Report to ${ADMIN_EMAIL}`}
                  </span>
                </button>
                <a
                  href={mailtoReportHref}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>Open in Email App</span>
                </a>
                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadHtml}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <Download className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>Download HTML Report</span>
                </button>
              </div>
            </div>
          )}

          {tab === 'chapters' && (
            <div className="space-y-3">
              {mergedAdminChapters.length === 0 ? (
                <p className="text-sm text-[#5E514C]">No chapters or applications listed yet.</p>
              ) : (
                mergedAdminChapters.map(({ directoryEntry: ch, application }) => {
                  const founderValue =
                    chapterFounderDrafts[ch.id] !== undefined
                      ? chapterFounderDrafts[ch.id]
                      : ch.founderName || application?.applicantName || '';
                  return (
                    <div
                      key={ch.id}
                      className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm text-[#1D1716]">
                            {ch.chapterName} · {ch.location}
                          </p>
                          <p className="text-xs text-[#5E514C]">
                            Founder &amp; Chapter President:{' '}
                            <strong className="text-[#1D1716]">
                              {ch.founderName || application?.applicantName || 'Chapter Founder'}
                            </strong>
                            {application?.applicantEmail ? ` (${application.applicantEmail})` : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Status for ${ch.chapterName}`}
                            value={ch.status}
                            onChange={async (e) => {
                              const nextStatus = e.target.value as 'pending' | 'approved' | 'declined';
                              const res = await updateChapterStatus(ch, nextStatus);
                              await Promise.all([loadData(), onRefreshPublicData()]);
                              setStatusBanner(
                                res?.certificateSentTo
                                  ? `Updated "${ch.chapterName}" to ${nextStatus} and dispatched Official Chapter Recognition certificate to ${res.certificateSentTo}.`
                                  : `Updated "${ch.chapterName}" to ${nextStatus}.`
                              );
                            }}
                            className="px-2.5 py-1 text-xs bg-white border border-[#EBD8CE] rounded-md font-semibold"
                          >
                            <option value="pending">Pending Approval</option>
                            <option value="approved">Approved Chapter</option>
                            <option value="declined">Declined</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => {
                              setCertPrefill({
                                key: Date.now(),
                                templateId: 'chapter_welcome',
                                chapterName: ch.chapterName,
                                leaderName:
                                  ch.founderName ||
                                  application?.applicantName ||
                                  'Chapter Founder',
                              });
                              setTab('certificates');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1D1716] bg-white border border-[#EBD8CE] rounded-md hover:bg-[#FFF0E7]"
                          >
                            <Award className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                            <span>Chapter Certificate</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCertPrefill({
                                key: Date.now(),
                                templateId: 'chapter_milestone',
                                chapterName: ch.chapterName,
                                leaderName:
                                  ch.founderName ||
                                  application?.applicantName ||
                                  'Chapter Founder',
                                hours: 50,
                              });
                              setTab('certificates');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#1D1716] bg-white border border-[#EBD8CE] rounded-md hover:bg-[#FFF0E7]"
                          >
                            <Award className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                            <span>Milestone Certificate</span>
                          </button>
                          {application && (
                            <button
                              type="button"
                              onClick={async () => {
                                await deleteChapterEntry(ch.id);
                                await Promise.all([loadData(), onRefreshPublicData()]);
                                setStatusBanner(`Removed "${ch.chapterName}".`);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#801824] bg-white border border-[#EBD8CE] rounded-md hover:bg-[#FFF0E7]"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-end gap-2 bg-white border border-[#EBD8CE] rounded-lg p-3">
                        <div className="flex-1">
                          <label
                            htmlFor={`hub-chap-founder-${ch.id}`}
                            className="block text-[11px] font-semibold text-[#1D1716] mb-1"
                          >
                            Edit Founder &amp; Chapter President Name (Shown on Directory &amp; Certificates)
                          </label>
                          <input
                            id={`hub-chap-founder-${ch.id}`}
                            type="text"
                            value={founderValue}
                            onChange={(e) =>
                              setChapterFounderDrafts((prev) => ({
                                ...prev,
                                [ch.id]: e.target.value,
                              }))
                            }
                            placeholder="Enter chapter founder's full name"
                            className="w-full px-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-md"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={
                            savingFounderId === ch.id || founderValue.trim().length < 2
                          }
                          onClick={async () => {
                            setSavingFounderId(ch.id);
                            setStatusBanner(null);
                            try {
                              await updateChapterDirectoryDetails(ch, {
                                founderName: founderValue.trim(),
                              });
                              await Promise.all([loadData(), onRefreshPublicData()]);
                              setStatusBanner(
                                `Updated Founder & Chapter President for "${ch.chapterName}" to "${founderValue.trim()}".`
                              );
                            } finally {
                              setSavingFounderId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-md hover:bg-[#63111B] disabled:opacity-60 shrink-0"
                        >
                          {savingFounderId === ch.id ? 'Saving...' : 'Save Founder'}
                        </button>
                      </div>

                      <p className="text-xs text-[#5E514C]">
                        <strong className="text-[#1D1716]">Sponsor:</strong>{' '}
                        {application
                          ? `${application.sponsorName} (${application.sponsorAffiliation}) · ${application.sponsorEmail}`
                          : ch.sponsorSummary}
                      </p>
                      <p className="text-xs text-[#5E514C]">
                        <strong className="text-[#1D1716]">Ideas &amp; What They Offer:</strong>{' '}
                        {ch.ideasAndOfferings}
                      </p>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {tab === 'certificates' && (
            <CertificateStudio
              key={certPrefill.key}
              chapters={chapterDirectoryPreview}
              memberRows={memberLocationRows}
              initialTemplateId={certPrefill.templateId}
              initialChapterName={certPrefill.chapterName}
              initialLeaderName={certPrefill.leaderName}
              initialVolunteerName={certPrefill.volunteerName}
              initialHours={certPrefill.hours ?? 50}
              isAdmin
              emailConfigured={emailConfigured}
              onEmailCertificate={async (params) => {
                const res = await sendCertificateEmail(params);
                await loadData();
                return res;
              }}
            />
          )}

          {tab === 'partnerships' && (
            <div className="space-y-3">
              {partnerships.length === 0 ? (
                <p className="text-sm text-[#5E514C]">No partnership requests yet.</p>
              ) : (
                partnerships.map((p) => (
                  <div
                    key={p.id}
                    className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-sm text-[#1D1716]">
                        {p.organizationName} · {p.contactName} ({p.email})
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`mailto:${encodeURIComponent(p.email)}?subject=${encodeURIComponent(
                            `Re: Partnership Inquiry — ${p.organizationName}`
                          )}&body=${encodeURIComponent(
                            `Hi ${p.contactName},\n\nWe are so incredibly grateful that you reached out to partner with the All Hearts United for Health family! Your willingness to collaborate and share your mission with us means so much.\n\nRegarding your message:\n"${p.whatTheyWantToDo}"\n\nWith profound gratitude and appreciation,\n\nPari Desai\nFounder & President, All Hearts United for Health`
                          )}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-[#801824] text-white hover:bg-[#63111B]"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Email Back</span>
                        </a>
                        <select
                          aria-label={`Status for ${p.organizationName}`}
                          value={p.status}
                          onChange={async (e) => {
                            await updateAdminRecordStatus(
                              'partnership_requests',
                              p.id,
                              'status',
                              e.target.value
                            );
                            await loadData();
                          }}
                          className="px-2.5 py-1 text-xs bg-white border border-[#EBD8CE] rounded-md"
                        >
                          <option value="new">New (Partnerships)</option>
                          <option value="contacted">Contacted</option>
                          <option value="active">Active Partner</option>
                        </select>
                        <button
                          type="button"
                          disabled={deletingRecordId === p.id}
                          onClick={() =>
                            void handleDeleteAdminRecord(
                              'partnership_requests',
                              p.id,
                              p.organizationName
                            )
                          }
                          aria-label={`Delete partnership ${p.organizationName}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-white border border-[#801824]/30 text-[#801824] hover:bg-[#801824]/10 disabled:opacity-60"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{deletingRecordId === p.id ? 'Deleting...' : 'Delete'}</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-xs text-[#5E514C]">
                      <strong className="text-[#1D1716]">Who they are:</strong> {p.whoTheyAre}
                    </p>
                    <p className="text-xs text-[#5E514C]">
                      <strong className="text-[#1D1716]">What they want to do:</strong>{' '}
                      {p.whatTheyWantToDo}
                    </p>
                    <p className="text-xs text-[#5E514C]">
                      <strong className="text-[#1D1716]">How to partner:</strong> {p.howToPartner}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'signups' && (
            <div className="space-y-3">
              <p className="text-xs bg-[#ECFDF3] border border-[#BBF7D0] text-[#14532D] px-3.5 py-2.5 rounded-xl">
                Every volunteer &amp; research sign-up is <strong>automatically counted as a member</strong>—no manual confirmation needed.
              </p>
              {signups.length === 0 ? (
                <p className="text-sm text-[#5E514C]">No volunteer or research sign-ups yet.</p>
              ) : (
                signups.map((s) => (
                  <div
                    key={s.id}
                    className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-[#1D1716]">
                        {s.fullName} ({s.email}) — {s.signupType}
                      </p>
                      <p className="text-xs text-[#5E514C]">
                        Location: {s.location || `${s.state}, ${s.country}`} · Track: {s.trackTitle} · Availability: {s.availability}
                      </p>
                      {s.experienceNotes && (
                        <p className="text-xs text-[#5E514C]">Notes: {s.experienceNotes}</p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-md bg-[#ECFDF3] border border-[#BBF7D0] text-[#14532D] shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Counted as Member</span>
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'hours' && (() => {
            const publishedBySourceId = new Map(
              publishedWorks.map((w) => [w.sourceHourLogId, w])
            );
            return (
              <div className="space-y-3">
                {hourLogs.length === 0 ? (
                  <p className="text-sm text-[#5E514C]">No member projects or hours submitted yet.</p>
                ) : (
                  hourLogs.map((h) => {
                    const isWriting = isWritingResearchCategory(h.category);
                    const optedIn = isWebsitePublishOptIn(h.publicationConsent);
                    const hasLegalPermission = canPublishHourLogWork(h);
                    const publishedRecord = publishedBySourceId.get(h.id);

                    return (
                      <div
                        key={h.id}
                        className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                      >
                        <div className="space-y-1 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-semibold text-[#1D1716]">
                              {h.memberName} · {h.opportunityTitle}
                            </p>
                            {h.projectUrl && (
                              <a
                                href={h.projectUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#801824] hover:underline"
                              >
                                <span>View Project</span>
                                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                          <p className="text-xs text-[#5E514C]">
                            {h.category} · {h.date} ·{' '}
                            <span className="font-mono font-semibold tabular-nums">
                              {h.hours} hrs
                            </span>
                            {h.submitterEmail ? ` · ${h.submitterEmail}` : ''}
                            {(h.attachmentCount || h.attachedFileNames?.length || 0) > 0
                              ? ` · ${h.attachmentCount || h.attachedFileNames?.length} file(s): ${(h.attachedFileNames || []).join(', ')}`
                              : ''}
                          </p>
                          {isWriting && (
                            <p className="text-[11px] font-medium pt-0.5">
                              {publishedRecord ? (
                                <span className="text-[#14532D]">
                                  ✓ Published on Published Works slide as &ldquo;{publishedRecord.authorDisplay}&rdquo;
                                </span>
                              ) : hasLegalPermission ? (
                                <span className="text-[#14532D]">
                                  ✓ Author consented to publish ({h.publicationConsent}) &amp; accepted Copyright Terms &amp; Conditions
                                </span>
                              ) : optedIn && !h.copyrightTermsAccepted ? (
                                <span className="text-[#801824]">
                                  Cannot publish: Copyright Terms &amp; Conditions checkbox was not accepted.
                                </span>
                              ) : (
                                <span className="text-[#5E514C]">
                                  Internal only — author did not opt in to public website publication.
                                </span>
                              )}
                            </p>
                          )}
                          {h.instagramOptIn && (
                            <p className="text-[11px] font-medium pt-0.5">
                              {h.copyrightTermsAccepted ? (
                                <span className="text-[#14532D]">
                                  ✓ Socials Feature Opt-In (IG / YouTube / TikTok) · Copyright &amp; Likeness Release Accepted
                                </span>
                              ) : (
                                <span className="text-[#801824]">
                                  Socials Opt-In checked without Copyright Release — do not repost externally until released.
                                </span>
                              )}
                            </p>
                          )}
                          {h.submissionText && (
                            <p className="text-xs text-[#1D1716] bg-white border border-[#EBD8CE] rounded-lg p-2.5 mt-1">
                              {h.submissionText.slice(0, 320)}
                              {h.submissionText.length > 320 ? '…' : ''}
                            </p>
                          )}
                          {h.aiFeedback && (
                            <p
                              className={`text-xs mt-1 ${
                                h.status === 'denied' ? 'text-[#801824]' : 'text-[#14532D]'
                              }`}
                            >
                              <strong>AI Review ({h.status}):</strong> {h.aiFeedback}
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {isWriting && (publishedRecord || hasLegalPermission) && (
                            <button
                              type="button"
                              disabled={publishingLogId === h.id}
                              onClick={async () => {
                                setPublishingLogId(h.id);
                                setStatusBanner(null);
                                try {
                                  if (publishedRecord) {
                                    await unpublishWork(publishedRecord.id);
                                    setStatusBanner(
                                      `Unpublished "${h.opportunityTitle}" from the Published Works slide.`
                                    );
                                  } else {
                                    await publishHourLogWork(h);
                                    setStatusBanner(
                                      `Published "${h.opportunityTitle}" to the public Published Works slide!`
                                    );
                                  }
                                  await Promise.all([loadData(), onRefreshPublicData()]);
                                } catch (err) {
                                  setStatusBanner(
                                    err instanceof Error
                                      ? err.message
                                      : 'Unable to update publication status.'
                                  );
                                } finally {
                                  setPublishingLogId(null);
                                }
                              }}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                                publishedRecord
                                  ? 'bg-[#14532D] text-white hover:bg-[#14532D]/90'
                                  : 'bg-[#801824] text-white hover:bg-[#63111B]'
                              } disabled:opacity-60`}
                            >
                              {publishingLogId === h.id
                                ? 'Updating...'
                                : publishedRecord
                                  ? 'Published ✓ (Unpublish)'
                                  : 'Publish to Published Works'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await verifyHourLogAndCheckMilestone(h, hourLogs);
                              if (res.milestoneReached || res.goalReached) {
                                const reasonLabel = res.milestoneReached
                                  ? `reached the ${res.milestoneReached}-hour verified milestone`
                                  : 'reached their verified service goal';
                                setStatusBanner(
                                  res.certificateSentTo
                                    ? `${h.memberName} ${reasonLabel}! Individual Volunteer Certificate dispatched to ${res.certificateSentTo}.`
                                    : `${h.memberName} ${reasonLabel}!`
                                );
                              }
                              await loadData();
                            }}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                              h.status === 'verified'
                                ? 'bg-[#14532D] text-white'
                                : 'bg-white border border-[#EBD8CE] text-[#1D1716]'
                            }`}
                          >
                            {h.status === 'verified' ? 'Verified' : 'Verify Hours'}
                          </button>
                          {h.status !== 'denied' && (
                            <button
                              type="button"
                              onClick={async () => {
                                await denyHourLogWithReason(
                                  h,
                                  'Denied manually by founder organizer: please review the category rules & restrictions and resubmit.'
                                );
                                await loadData();
                              }}
                              className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white border border-[#EBD8CE] text-[#801824] hover:bg-[#FFF0E7]"
                            >
                              Deny
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })()}

          {/* UPCOMING EVENTS & FLYERS TAB */}
          {tab === 'events' && (() => {
            const { closestUpcoming, otherUpcoming, comingSoon, pastEvents } =
              classifyAndSortEvents(events);
            const ordered = [
              ...(closestUpcoming ? [{ label: 'Next Closest', evt: closestUpcoming }] : []),
              ...otherUpcoming.map((evt) => ({ label: 'Upcoming', evt })),
              ...comingSoon.map((evt) => ({ label: 'Coming Soon', evt })),
              ...pastEvents.map((evt) => ({
                label: formatDaysAgo(evt.eventDateTime),
                evt,
              })),
            ];
            return (
              <div className="space-y-6">
                <form
                  onSubmit={handleCreateHubEvent}
                  className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CalendarClock className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-[#1D1716]">
                        Add Upcoming Event &amp; Optional Flyer
                      </h3>
                    </div>
                    <a
                      href="#events"
                      onClick={onClose}
                      className="text-xs font-semibold text-[#801824] hover:underline"
                    >
                      Jump to Events Section &rarr;
                    </a>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="hub-evt-title" className="block text-[11px] font-semibold mb-1">
                        Event Title
                      </label>
                      <input
                        id="hub-evt-title"
                        type="text"
                        required
                        value={evtTitle}
                        onChange={(e) => setEvtTitle(e.target.value)}
                        placeholder="e.g. CPR & Blood Pressure Night"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="hub-evt-status" className="block text-[11px] font-semibold mb-1">
                        Schedule Type
                      </label>
                      <select
                        id="hub-evt-status"
                        value={evtStatus}
                        onChange={(e) =>
                          setEvtStatus(e.target.value as UpcomingEventStatus)
                        }
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      >
                        <option value="scheduled">Scheduled Date &amp; Countdown</option>
                        <option value="coming_soon">Coming Soon (TBA)</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="hub-evt-date" className="block text-[11px] font-semibold mb-1">
                        Date &amp; Time
                      </label>
                      <input
                        id="hub-evt-date"
                        type="datetime-local"
                        disabled={evtStatus === 'coming_soon'}
                        value={evtDateLocal}
                        onChange={(e) => setEvtDateLocal(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg disabled:opacity-50"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="hub-evt-loc" className="block text-[11px] font-semibold mb-1">
                        Location / Zoom Link
                      </label>
                      <input
                        id="hub-evt-loc"
                        type="text"
                        value={evtLocation}
                        onChange={(e) => setEvtLocation(e.target.value)}
                        placeholder="Dallas, TX or Virtual Zoom"
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="hub-evt-rsvp" className="block text-[11px] font-semibold mb-1">
                        RSVP URL (optional)
                      </label>
                      <input
                        id="hub-evt-rsvp"
                        type="url"
                        value={evtRsvpUrl}
                        onChange={(e) => setEvtRsvpUrl(e.target.value)}
                        placeholder="https://..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </div>

                  <div>
                    <label htmlFor="hub-evt-desc" className="block text-[11px] font-semibold mb-1">
                      Description
                    </label>
                    <textarea
                      id="hub-evt-desc"
                      rows={2}
                      value={evtDesc}
                      onChange={(e) => setEvtDesc(e.target.value)}
                      placeholder="Details about the event, activities, or guest speakers..."
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                    <div>
                      <label htmlFor="hub-evt-flyer-url" className="block text-[11px] font-semibold mb-1">
                        Flyer Image (Upload or URL)
                      </label>
                      <div className="flex gap-2">
                        <label
                          htmlFor="hub-evt-flyer-file"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg text-xs font-semibold text-[#1D1716] hover:bg-[#FDF2EC] cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                          <span>{uploadingEvtFlyer ? 'Uploading...' : 'Upload Flyer'}</span>
                        </label>
                        <input
                          id="hub-evt-flyer-file"
                          type="file"
                          accept="image/png,image/jpeg,image/webp"
                          onChange={handleHubFlyerUpload}
                          className="sr-only"
                        />
                        <input
                          id="hub-evt-flyer-url"
                          type="text"
                          value={evtFlyerUrl}
                          onChange={(e) => setEvtFlyerUrl(e.target.value)}
                          placeholder="/uploads/... or https://..."
                          className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="hub-evt-flyer-link" className="block text-[11px] font-semibold mb-1">
                        External Flyer Link (Canva / PDF optional)
                      </label>
                      <input
                        id="hub-evt-flyer-link"
                        type="url"
                        value={evtFlyerLink}
                        onChange={(e) => setEvtFlyerLink(e.target.value)}
                        placeholder="https://www.canva.com/..."
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingEvt}
                    className="px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                  >
                    {savingEvt ? 'Saving Event...' : 'Publish Event'}
                  </button>
                </form>

                <div className="space-y-3">
                  {ordered.map(({ label, evt }) => (
                    <div
                      key={evt.id}
                      className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-semibold text-[#801824] uppercase">
                            {evt.status === 'scheduled' && evt.eventDateTime
                              ? label === 'Next Closest'
                                ? `Next · ${formatEventCountdown(evt.eventDateTime)}`
                                : label === 'Upcoming'
                                  ? formatEventCountdown(evt.eventDateTime)
                                  : label
                              : label}
                          </span>
                          <span className="font-semibold text-sm text-[#1D1716]">
                            {evt.title}
                          </span>
                        </div>
                        <p className="text-[#5E514C]">
                          {evt.location}
                          {evt.flyerUrl || evt.flyerLink ? ' · Flyer attached' : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteEvent(evt.id)}
                        aria-label={`Delete event '${evt.title}'`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-[#801824] font-semibold rounded-lg hover:bg-[#FFF0E7] shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Delete</span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* EDITABLE WEBSITE PHOTOS TAB */}
          {tab === 'media' && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs space-y-1">
                <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
                  <ImageIcon className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Editable Website Photos</span>
                </div>
                <p className="text-[#5E514C]">
                  Upload replacement photos or paste an image URL below for your Hero outreach photo, Volunteer Playbook card photo, and Research Playbook card photo. You can also reset any photo back to the default image anytime.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {SEED_SITE_MEDIA.map((seed) => {
                  const draft = mediaDrafts[seed.id] || {
                    imageUrl: seed.imageUrl,
                    altText: seed.altText,
                  };
                  return (
                    <div
                      key={seed.id}
                      className="border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="aspect-[16/10] bg-[#FDF2EC] overflow-hidden">
                          <img
                            src={draft.imageUrl}
                            alt={draft.altText}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-4 space-y-3 text-xs">
                          <p className="font-semibold text-[#1D1716]">{seed.label}</p>
                          <div>
                            <label
                              htmlFor={`media-file-${seed.id}`}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg font-semibold text-[#1D1716] hover:bg-[#FDF2EC] cursor-pointer"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                              <span>
                                {uploadingMediaId === seed.id
                                  ? 'Uploading...'
                                  : 'Upload New Photo'}
                              </span>
                            </label>
                            <input
                              id={`media-file-${seed.id}`}
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={(e) => handleHubSitePhotoUpload(seed.id, e)}
                              className="sr-only"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`media-url-${seed.id}`}
                              className="block text-[11px] font-semibold mb-1"
                            >
                              Photo URL
                            </label>
                            <input
                              id={`media-url-${seed.id}`}
                              type="text"
                              value={draft.imageUrl}
                              onChange={(e) =>
                                setMediaDrafts((prev) => ({
                                  ...prev,
                                  [seed.id]: {
                                    ...draft,
                                    imageUrl: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`media-alt-${seed.id}`}
                              className="block text-[11px] font-semibold mb-1"
                            >
                              Alt Text
                            </label>
                            <input
                              id={`media-alt-${seed.id}`}
                              type="text"
                              value={draft.altText}
                              onChange={(e) =>
                                setMediaDrafts((prev) => ({
                                  ...prev,
                                  [seed.id]: {
                                    ...draft,
                                    altText: e.target.value,
                                  },
                                }))
                              }
                              className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={savingMediaId === seed.id}
                          onClick={async () => {
                            setSavingMediaId(seed.id);
                            try {
                              await onSaveSiteMedia({
                                id: seed.id,
                                label: seed.label,
                                imageUrl: draft.imageUrl.trim() || seed.imageUrl,
                                altText: draft.altText.trim() || seed.altText,
                              });
                              setStatusBanner(`Saved updated "${seed.label}".`);
                            } finally {
                              setSavingMediaId(null);
                            }
                          }}
                          className="px-3.5 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                        >
                          {savingMediaId === seed.id ? 'Saving...' : 'Save Photo'}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await onResetSiteMedia(seed.id);
                            setStatusBanner(`Reset "${seed.label}" to default.`);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#5E514C] rounded-lg hover:text-[#1D1716]"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Reset</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'suggestions' && (() => {
            const todayIso = new Date().toISOString().slice(0, 10);
            const tomorrowIso = addIsoDaysLocal(todayIso, 1);
            const upcomingFacts = [...queuedFunFacts]
              .filter((f) => f.activeDate >= todayIso && !f.id.startsWith('bank_fact_'))
              .sort((a, b) => a.activeDate.localeCompare(b.activeDate));

            return (
              <div className="space-y-5">
                {upcomingFacts.length > 0 && (
                  <div className="p-4 border border-[#EBD8CE] rounded-xl bg-white space-y-2.5">
                    <p className="text-xs font-semibold text-[#1D1716]">
                      Upcoming Fun Fact Queue ({upcomingFacts.length})
                    </p>
                    <div className="space-y-2">
                      {upcomingFacts.map((fact) => {
                        const dateLabel =
                          fact.activeDate === todayIso
                            ? 'Today'
                            : fact.activeDate === tomorrowIso
                              ? 'Tomorrow · Next'
                              : fact.activeDate;
                        return (
                          <div
                            key={fact.id}
                            className="p-2.5 rounded-lg bg-[#FFF9F6] border border-[#EBD8CE] text-xs space-y-1"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-2 py-0.5 rounded bg-[#801824] text-white font-mono text-[10px] font-semibold">
                                {dateLabel}
                              </span>
                              <span className="font-mono text-[10px] text-[#5E514C]">
                                {fact.activeDate}
                              </span>
                              {fact.suggestedByName && (
                                <span className="px-2 py-0.5 rounded bg-[#ECFDF3] border border-[#BBF7D0] text-[#14532D] text-[10px] font-semibold">
                                  Credit: {fact.suggestedByName}
                                </span>
                              )}
                            </div>
                            <p className="text-[#1D1716]">{fact.fact}</p>
                            <p className="text-[11px] text-[#5E514C]">
                              Source: {fact.sourceCitation}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  {suggestions.length === 0 ? (
                    <p className="text-sm text-[#5E514C]">No community suggestions yet.</p>
                  ) : (
                    suggestions.map((sg) => (
                      <div
                        key={sg.id}
                        className="p-4 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] space-y-2.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-[#1D1716]">
                              {sg.title} · {sg.category}
                            </p>
                            <p className="text-xs text-[#5E514C]">
                              By <strong>{sg.authorName}</strong>
                              {sg.authorEmail ? ` (${sg.authorEmail})` : ''} · Status: {sg.status}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={deletingRecordId === sg.id}
                            onClick={() =>
                              void handleDeleteAdminRecord('suggestions', sg.id, sg.title)
                            }
                            aria-label={`Delete suggestion ${sg.title}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md bg-white border border-[#801824]/30 text-[#801824] hover:bg-[#801824]/10 disabled:opacity-60"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>{deletingRecordId === sg.id ? 'Deleting...' : 'Delete'}</span>
                          </button>
                        </div>
                        <p className="text-xs text-[#5E514C]">{sg.details}</p>
                        {sg.researchCitation && (
                          <p className="text-xs text-[#1D1716]">
                            Source: {sg.researchCitation}
                          </p>
                        )}
                        {sg.category === 'Research-Backed Fun Fact' && (
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <button
                              type="button"
                              disabled={promotingFactKey?.startsWith(`${sg.id}_`)}
                              onClick={() => void handlePromoteFunFact(sg, 'next')}
                              className="px-3 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                            >
                              {promotingFactKey === `${sg.id}_next` ? 'Scheduling...' : 'Set as Next'}
                            </button>
                            <button
                              type="button"
                              disabled={promotingFactKey?.startsWith(`${sg.id}_`)}
                              onClick={() => void handlePromoteFunFact(sg, 'queue')}
                              className="px-3 py-1.5 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] disabled:opacity-60"
                            >
                              {promotingFactKey === `${sg.id}_queue` ? 'Adding...' : 'Add to Line'}
                            </button>
                            <button
                              type="button"
                              disabled={promotingFactKey?.startsWith(`${sg.id}_`)}
                              onClick={() => void handlePromoteFunFact(sg, 'today')}
                              className="px-3 py-1.5 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-60"
                            >
                              {promotingFactKey === `${sg.id}_today` ? 'Publishing...' : 'Use Today'}
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })()}

          {tab === 'notifications' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] text-xs space-y-1.5">
                <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
                  <Mail className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Direct Website Email Delivery</span>
                </div>
                <p className="text-[#5E514C] leading-relaxed">
                  {emailConfigured
                    ? `Direct SMTP email delivery is active for ${ADMIN_EMAIL} and personalized member denial/approval emails.`
                    : `All inquiries, chapter proposals, AI review emails, and monthly reports are saved automatically here. To send live to external Gmail/volunteer inboxes, add SMTP_USER and SMTP_PASS (Gmail App Password) in your app environment secrets.`}
                </p>
              </div>

              <div className="space-y-2 max-h-80 overflow-y-auto">
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#5E514C]">No notification records yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className="p-3 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg text-xs flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="font-semibold text-[#1D1716]">{n.subject}</p>
                        <p className="text-[#5E514C]">
                          Channel: {n.channel} · To: {n.recipientEmail}
                        </p>
                      </div>
                      <span className="font-mono text-[#5E514C] shrink-0">
                        {n.deliveryStatus}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'emails' && (
            <EmailTemplatesExplorer
              isAdmin
              members={members}
              signups={signups}
              events={events}
              emailConfigured={emailConfigured}
              onDispatchCadenceBatch={sendCadenceBatchEmail}
              onAfterDispatch={loadData}
            />
          )}

          {/* LIVE AI DRY-RUN TESTER + TEST SEND EMAILS + SYSTEM TEST SUITE */}
          {tab === 'tests' && (
            <div className="space-y-6">
              {/* 1. Live Gemini AI Project & Hours Reviewer Test Run */}
              <div className="border border-[#EBD8CE] rounded-2xl p-5 bg-[#FFF9F6] space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1716]">
                      1. Test Run: Live Gemini AI Project &amp; Rule Reviewer (Dry Run)
                    </h3>
                    <p className="text-xs text-[#5E514C] mt-0.5">
                      Tests Gemini against your active rules &amp; restrictions without changing real member hours or sending real emails.
                      {geminiConfigured === false &&
                        ' (Note: Add GEMINI_API_KEY in server environment secrets to run live checks.)'}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => loadSampleAiScenario('pass')}
                      className="px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#14532D] rounded-lg hover:bg-[#FDF2EC]"
                    >
                      Load Passing Example
                    </button>
                    <button
                      type="button"
                      onClick={() => loadSampleAiScenario('fail')}
                      className="px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FDF2EC]"
                    >
                      Load Rule-Violating Example
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ai-test-cat" className="block text-[11px] font-semibold mb-1">
                      Category Rules to Test
                    </label>
                    <select
                      id="ai-test-cat"
                      value={aiTestCategory}
                      onChange={(e) => setAiTestCategory(e.target.value as HourCategory)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    >
                      {ACTIVITY_ALLOTMENTS.map((a) => (
                        <option key={a.category} value={a.category}>
                          {a.category}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ai-test-title" className="block text-[11px] font-semibold mb-1">
                      Sample Submission Title
                    </label>
                    <input
                      id="ai-test-title"
                      type="text"
                      value={aiTestTitle}
                      onChange={(e) => setAiTestTitle(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="ai-test-url" className="block text-[11px] font-semibold mb-1">
                      Sample Link
                    </label>
                    <input
                      id="ai-test-url"
                      type="text"
                      value={aiTestUrl}
                      onChange={(e) => setAiTestUrl(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="ai-test-text" className="block text-[11px] font-semibold mb-1">
                    Sample Written Deliverable / Caption / Card Details
                  </label>
                  <textarea
                    id="ai-test-text"
                    rows={3}
                    value={aiTestText}
                    onChange={(e) => setAiTestText(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>

                <button
                  type="button"
                  disabled={aiRunningTest}
                  onClick={handleRunAiTestReview}
                  className="px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                >
                  {aiRunningTest ? 'Running Gemini Check...' : 'Run Live Gemini AI Check'}
                </button>

                {aiTestError && (
                  <p className="text-xs text-[#801824] flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{aiTestError}</span>
                  </p>
                )}

                {aiTestResult && (
                  <div
                    className={`p-4 rounded-xl border text-xs space-y-2 ${
                      aiTestResult.approved
                        ? 'bg-white border-[#14532D]/30 text-[#14532D]'
                        : 'bg-white border-[#801824]/30 text-[#801824]'
                    }`}
                  >
                    <p className="font-semibold">
                      AI Verdict: {aiTestResult.approved ? 'APPROVED (Hours Credited)' : 'DENIED (Personalized Denial Email Triggered)'}
                    </p>
                    <p className="text-[#1D1716]">{aiTestResult.summary}</p>
                    {aiTestResult.violatedRules.length > 0 && (
                      <ul className="list-disc pl-4 text-[#801824]">
                        {aiTestResult.violatedRules.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    )}
                    <div className="pt-2 border-t border-[#EBD8CE] text-[#5E514C]">
                      <p className="font-semibold text-[#1D1716]">
                        Generated Email Subject: {aiTestResult.personalizedEmailSubject}
                      </p>
                      <p className="mt-1 whitespace-pre-line">{aiTestResult.personalizedEmailBody}</p>
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Test Send Emails Tool */}
              <form
                onSubmit={handleSendTestEmailPreview}
                className="border border-[#EBD8CE] rounded-2xl p-5 bg-[#FFF9F6] space-y-4"
              >
                <div>
                  <h3 className="text-sm font-semibold text-[#1D1716]">
                    2. Test Send Emails (Denial, Approval, Sign-Up, or Custom)
                  </h3>
                  <p className="text-xs text-[#5E514C] mt-0.5">
                    Send a real test email to your inbox to inspect formatting and verify SMTP delivery (SMTP status:{' '}
                    <strong>{emailConfigured ? 'Connected' : 'Pending SMTP Secrets'}</strong>).
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="test-email-to" className="block text-[11px] font-semibold mb-1">
                      Recipient Test Email Address
                    </label>
                    <input
                      id="test-email-to"
                      type="email"
                      required
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="test-email-tpl" className="block text-[11px] font-semibold mb-1">
                      Email Template to Test
                    </label>
                    <select
                      id="test-email-tpl"
                      value={testEmailTemplate}
                      onChange={(e) =>
                        setTestEmailTemplate(
                          e.target.value as
                            | 'welcome_certificate_preview'
                            | 'denial_preview'
                            | 'approval_preview'
                            | 'signup_preview'
                            | 'biweekly_preview'
                            | 'event_blast_preview'
                            | 'custom'
                        )
                      }
                      className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                    >
                      <option value="welcome_certificate_preview">Welcome Email + PDF Certificate (Official Original)</option>
                      <option value="denial_preview">Personalized AI Denial Email Preview</option>
                      <option value="approval_preview">Hours Verified / Approval Email Preview</option>
                      <option value="signup_preview">Unified Volunteer &amp; Research Sign-Up Alert</option>
                      <option value="biweekly_preview">Biweekly Personalized Opportunity Digest</option>
                      <option value="event_blast_preview">Monday/Thursday Event Countdown Blast</option>
                      <option value="custom">Custom Test Email</option>
                    </select>
                  </div>
                </div>

                {testEmailTemplate === 'custom' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="test-custom-subj" className="block text-[11px] font-semibold mb-1">
                        Custom Subject
                      </label>
                      <input
                        id="test-custom-subj"
                        type="text"
                        value={testEmailSubject}
                        onChange={(e) => setTestEmailSubject(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="test-custom-body" className="block text-[11px] font-semibold mb-1">
                        Custom Body
                      </label>
                      <input
                        id="test-custom-body"
                        type="text"
                        value={testEmailBody}
                        onChange={(e) => setTestEmailBody(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={sendingTestEmail}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{sendingTestEmail ? 'Sending Test Email...' : 'Send Test Email Now'}</span>
                </button>

                {testEmailResult && (
                  <div className="p-3.5 bg-white border border-[#EBD8CE] rounded-xl text-xs space-y-3">
                    <div className="space-y-1">
                      <p className="font-semibold text-[#1D1716]">
                        Preview Sent/Compiled (
                        {testEmailResult.emailed
                          ? 'Sent via SMTP'
                          : `Preview Ready — ${testEmailResult.reason || 'SMTP not configured on host'}`}
                        )
                      </p>
                      <p className="text-[#5E514C]">
                        <strong>To:</strong> {testEmailResult.recipientEmail} ·{' '}
                        <strong>Subject:</strong> {testEmailResult.previewSubject}
                      </p>
                    </div>
                    {testEmailResult.previewHtml ? (
                      <iframe
                        title="Test Email HTML Preview"
                        sandbox=""
                        srcDoc={testEmailResult.previewHtml}
                        className="w-full h-[280px] bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                      />
                    ) : (
                      <p className="text-[#1D1716] whitespace-pre-line pt-1">
                        {testEmailResult.previewText}
                      </p>
                    )}
                    {testEmailResult.attachedPdfFilename &&
                      testEmailResult.attachedPdfBase64 && (
                        <PdfAttachmentPreview
                          filename={testEmailResult.attachedPdfFilename}
                          base64={testEmailResult.attachedPdfBase64}
                        />
                      )}
                  </div>
                )}
              </form>

              {/* 3. Automated Website System Verification Checks */}
              <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <FlaskConical className="w-5 h-5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <h3 className="text-sm font-semibold text-[#1D1716]">
                      3. End-to-End Logic Suite (with Jane Doe Fixtures)
                    </h3>
                    <p className="text-xs text-[#5E514C] mt-0.5">
                      Verifies location parser, all 10 hour allotments, milestones, chapters, and monthly report builders.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleRunSystemTests}
                    className="px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                  >
                    Run System Checks
                  </button>
                  <button
                    type="button"
                    disabled={sendingTestEmail}
                    onClick={handleDispatchTestEmail}
                    className="px-4 py-2 bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC]"
                  >
                    Send [TEST RUN] Summary
                  </button>
                </div>
              </div>

              {testResults && (
                <div className="space-y-2">
                  {testResults.map((check) => (
                    <div
                      key={check.name}
                      className="p-3.5 border border-[#EBD8CE] rounded-xl bg-[#FFF9F6] flex items-start justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#1D1716]">{check.name}</p>
                        <p className="text-[#5E514C] mt-0.5">{check.detail}</p>
                      </div>
                      <span
                        className={`font-mono font-semibold uppercase shrink-0 ${
                          check.passed ? 'text-[#14532D]' : 'text-[#801824]'
                        }`}
                      >
                        {check.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <EditUserModal
        isOpen={Boolean(editingUser)}
        initialUser={editingUser}
        onClose={() => setEditingUser(null)}
        onSaved={async (msg) => {
          setStatusBanner(msg);
          await Promise.all([loadData(), onRefreshPublicData()]);
        }}
      />
    </div>
  );
};
