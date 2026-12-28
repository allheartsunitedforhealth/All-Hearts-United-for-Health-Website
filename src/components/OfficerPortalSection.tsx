import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  FileCheck2,
  FileSpreadsheet,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lightbulb,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Users,
  XCircle,
} from 'lucide-react';
import type {
  AdminMemberAccountEntry,
  AdminMemberAccountsSummary,
  AdminSignInDiagnosticResult,
  AppSessionUser,
  CommunitySuggestion,
  EventTypeTag,
  GoogleFormResponseRecord,
  GoogleFormSyncStatus,
  HourLog,
  MemberTrack,
  OfficerMemberContact,
  UpcomingEvent,
  UpcomingEventStatus,
} from '../types';
import type { AdminTab } from './OrganizerHubModal';
import { EditUserModal, type EditableUserDraft } from './EditUserModal';
import { MonthlyTrafficForecastChart } from './MonthlyTrafficForecastChart';
import {
  decideSuggestionViaOfficer,
  deleteUpcomingEvent,
  fetchAdminMemberAccounts,
  fetchGoogleFormResponsesAdmin,
  fetchLiveOfficerAnalytics,
  fetchOfficerDashboardData,
  mergeExecutiveAnalytics,
  notifyVolunteersForEvent,
  type OfficerDashboardPayload,
  promoteFunFactViaOfficer,
  publishWorkViaOfficer,
  recordMemberJoinManually,
  runAdminSignInCheck,
  saveUpcomingEvent,
  sendBiweeklyExecutiveReportNow,
  sendFounderTestEmail,
  type FounderTestEmailTemplateType,
  submitOfficerReviewDecision,
  subscribeLiveVisitorAnalytics,
  syncGoogleFormAdmin,
  unpublishWorkViaOfficer,
  updateEventAttendanceViaOfficer,
  updateOfficerRosterViaAdmin,
  uploadFounderMediaFile,
} from '../services/cardioStore';
import {
  clearCachedGmailAccessToken,
  connectGoogleWithGmail,
  connectGoogleWithWorkspace,
  GMAIL_TOKEN_CHANGED_EVENT,
  getCachedGmailAccessToken,
  getCachedGmailConnectedEmail,
} from '../firebase';
import { sendEmailViaConnectedGmail } from '../utils/gmailClient';
import { getOfficerRoleDisplayLabel, isAnyOfficerRole, isWritingOrResearchCategory } from '../utils/rbac';
import {
  BASELINE_HOURS_LOGGED,
  BASELINE_MEMBER_COUNT,
  roundHours,
  sanitizeId,
} from '../utils/cardioDomain';
import { EMAIL_TEMPLATE_CATALOG } from '../utils/emailTemplates';
import { PdfAttachmentPreview } from './PdfAttachmentPreview';
import { FUN_FACT_BANK_SIZE } from '../data/funFactBank';
import {
  DEFAULT_GOOGLE_FORM_VIEW_URL,
  filterGoogleFormResponses,
} from '../utils/googleFormsSync';

interface OfficerPortalSectionProps {
  sectionNumber?: string;
  currentUser: AppSessionUser | null;
  onOpenAuthModal: (mode?: 'signup' | 'existing') => void;
  onOpenAdminHub?: (tab?: AdminTab) => void;
  onOpenEmailExplorer?: () => void;
  onCatalogUpdated?: () => Promise<void> | void;
}

type OfficerPortalTab =
  | 'research'
  | 'fun_facts'
  | 'volunteer'
  | 'suggestions'
  | 'events'
  | 'attendance'
  | 'directory'
  | 'emails'
  | 'audit'
  | 'executive';

function formatJoinDateLabel(iso?: string): string {
  if (!iso) return 'Pre-Loaded Roster';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function formatSignupSourceLabel(source?: string): string {
  switch (source) {
    case 'self_registered':
      return 'Direct Sign Up';
    case 'volunteer_signup':
      return 'Volunteer Form Sign-Up';
    case 'google_form':
      return 'Google Form Sync';
    case 'chapter_application':
      return 'Chapter Application';
    case 'event_rsvp':
      return 'Event RSVP';
    case 'google':
      return 'Google Sign-In';
    case 'tab3_roster':
      return 'Spreadsheet Tab 3';
    case 'officer_roster':
      return 'Officer Roster';
    default:
      return source || 'Member Sign Up';
  }
}

export const OfficerPortalSection: React.FC<OfficerPortalSectionProps> = ({
  sectionNumber = '03',
  currentUser,
  onOpenAdminHub,
  onOpenEmailExplorer,
  onCatalogUpdated,
}) => {
  const [data, setData] = useState<OfficerDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OfficerPortalTab | null>(null);
  const [analyticsScope, setAnalyticsScope] = useState<'lifetime' | '14d'>('lifetime');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Per-submission denial note and awarded-hours overrides
  const [denialReasonDrafts, setDenialReasonDrafts] = useState<Record<string, string>>({});
  const [awardedHoursDrafts, setAwardedHoursDrafts] = useState<Record<string, string>>({});
  // Member outreach email directory search
  const [directorySearch, setDirectorySearch] = useState('');
  // Highlighted submission id from deep email link (?submission=<id>)
  const [highlightedSubId, setHighlightedSubId] = useState<string | null>(null);

  // Fun fact composer
  const [newFactText, setNewFactText] = useState('');
  const [newFactSource, setNewFactSource] = useState('');
  const [newFactCategory, setNewFactCategory] = useState('Cardiovascular Science');
  const [newFactScheduleMode, setNewFactScheduleMode] = useState<'today' | 'next' | 'queue'>('next');
  const [newFactCreditName, setNewFactCreditName] = useState('');
  const [newFactCreditEmail, setNewFactCreditEmail] = useState('');

  // Executive admin roster editor
  const [rosterDrafts, setRosterDrafts] = useState<Record<string, string>>({});

  // Executive Admin: Member Accounts & Sign-In Diagnostic Checker
  const [accountsData, setAccountsData] = useState<{
    summary: AdminMemberAccountsSummary;
    accounts: AdminMemberAccountEntry[];
  } | null>(null);
  const [accountSearch, setAccountSearch] = useState('');
  const [diagnosticEmail, setDiagnosticEmail] = useState('');
  const [diagnosticResult, setDiagnosticResult] = useState<AdminSignInDiagnosticResult | null>(null);
  const [diagnosticBusy, setDiagnosticBusy] = useState(false);
  const [editingUser, setEditingUser] = useState<EditableUserDraft | null>(null);

  // Executive Admin: Add / Sync Member to New Members & Cloud Join List
  const [newMemberEmailInput, setNewMemberEmailInput] = useState('');
  const [newMemberNameInput, setNewMemberNameInput] = useState('');
  const [newMemberLocationInput, setNewMemberLocationInput] = useState('');
  const [newMemberDateInput, setNewMemberDateInput] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newMemberBusy, setNewMemberBusy] = useState(false);

  // Client-side Google Gmail (gmail.send) in-memory session + confirmation modal
  const [gmailToken, setGmailToken] = useState<string | null>(() => getCachedGmailAccessToken());
  const [gmailConnectedEmail, setGmailConnectedEmail] = useState<string | null>(() =>
    getCachedGmailConnectedEmail()
  );
  const [gmailConnecting, setGmailConnecting] = useState(false);
  const [gmailTo, setGmailTo] = useState('nickdesail@gmail.com');
  const [gmailSubject, setGmailSubject] = useState('All Hearts United Executive Update');
  const [gmailBody, setGmailBody] = useState(
    'Hello Team,\n\nSharing our latest All Hearts United for Health executive highlights, volunteer impact metrics, and upcoming community initiatives.\n\nWarm regards,\nAll Hearts United Leadership'
  );
  const [showGmailConfirmModal, setShowGmailConfirmModal] = useState(false);
  const [gmailSending, setGmailSending] = useState(false);

  // Executive Admin: Google Form Sign-Up Sync (Chromebook Bypass + Past & Live Responses)
  const [formStatus, setFormStatus] = useState<GoogleFormSyncStatus | null>(null);
  const [formResponses, setFormResponses] = useState<GoogleFormResponseRecord[]>([]);
  const [formUrlInput, setFormUrlInput] = useState(DEFAULT_GOOGLE_FORM_VIEW_URL);
  const [formSyncBusy, setFormSyncBusy] = useState(false);
  const [formScopeFilter, setFormScopeFilter] = useState<'all' | 'us' | 'international' | 'unknown'>('all');
  const [formActivityFilter, setFormActivityFilter] = useState('all');
  const [formSearchQuery, setFormSearchQuery] = useState('');
  const [showCsvBackup, setShowCsvBackup] = useState(false);
  const [csvPasteDraft, setCsvPasteDraft] = useState('');
  const [showWebhookHelp, setShowWebhookHelp] = useState(false);

  // All-Officer Event Builder & Event Idea Adoption State
  const [evtEditingId, setEvtEditingId] = useState<string | null>(null);
  const [evtAdoptedSuggestionId, setEvtAdoptedSuggestionId] = useState<string | null>(null);
  const [evtAdoptedSourceLabel, setEvtAdoptedSourceLabel] = useState<string | null>(null);
  const [evtTitle, setEvtTitle] = useState('');
  const [evtType, setEvtType] = useState<EventTypeTag>('Social Event');
  const [evtStatus, setEvtStatus] = useState<UpcomingEventStatus>('scheduled');
  const [evtLocation, setEvtLocation] = useState('Virtual (Zoom) & Local Chapters');
  const [evtDateTimeLocal, setEvtDateTimeLocal] = useState('');
  const [evtDescription, setEvtDescription] = useState('');
  const [evtFlyerUrl, setEvtFlyerUrl] = useState('');
  const [evtFlyerLink, setEvtFlyerLink] = useState('');
  const [evtRsvpUrl, setEvtRsvpUrl] = useState('');
  const [evtNotifyVolunteers, setEvtNotifyVolunteers] = useState(true);
  const [evtCustomEmailNote, setEvtCustomEmailNote] = useState('');
  const [evtUploadingFlyer, setEvtUploadingFlyer] = useState(false);
  const [evtSaving, setEvtSaving] = useState(false);

  // All-Officer Automated Email Test & Self Test Run State
  const [testTemplateType, setTestTemplateType] =
    useState<FounderTestEmailTemplateType>('full_test_run');
  const [testRecipient, setTestRecipient] = useState('');
  const [testCustomSubject, setTestCustomSubject] = useState('');
  const [testCustomBody, setTestCustomBody] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState<{
    emailed: boolean;
    reason?: string;
    recipientEmail: string;
    smtpConfigured?: boolean;
    volunteerRecipientCount?: number;
    previewSubject: string;
    previewText: string;
    previewHtml?: string;
    attachedPdfFilename?: string;
    attachedPdfBase64?: string;
  } | null>(null);
  const [liveAnalyticsConnected, setLiveAnalyticsConnected] = useState(false);
  const [liveAnalyticsUpdatedAt, setLiveAnalyticsUpdatedAt] = useState('');
  const [liveAnalyticsRefreshing, setLiveAnalyticsRefreshing] = useState(false);

  const isOfficer = Boolean(currentUser && isAnyOfficerRole(currentUser.role));

  const loadPortal = useCallback(async () => {
    if (!isOfficer) {
      setData(null);
      setActiveTab(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchOfficerDashboardData();
      setData(payload);
      if (payload.googleFormStatus) {
        setFormStatus(payload.googleFormStatus);
        if (payload.googleFormStatus.viewUrl) {
          setFormUrlInput(payload.googleFormStatus.viewUrl);
        }
      }
      if (Array.isArray(payload.googleFormResponses)) {
        setFormResponses(payload.googleFormResponses);
      }

      const drafts: Record<string, string> = {};
      for (const entry of payload.roster) {
        drafts[entry.id] = entry.emails.join(', ');
      }
      setRosterDrafts(drafts);

      // Select appropriate default tab for the officer's role on initial load
      setActiveTab((prev) => {
        if (prev === 'executive' && payload.capabilities.canAccessExecutiveAdmin) return 'executive';
        if (prev === 'events' && payload.capabilities.canCreateOrManageEvents) return 'events';
        if (prev === 'directory' && (payload.capabilities.canViewMemberDirectory ?? true)) return 'directory';
        if (prev === 'emails') return 'emails';
        if (prev === 'research' && payload.capabilities.canAccessResearchPublishing) return 'research';
        if (prev === 'fun_facts' && payload.capabilities.canAccessFunFactPortal) return 'fun_facts';
        if (prev === 'volunteer' && payload.capabilities.canReviewVolunteerHours) return 'volunteer';
        if (prev === 'suggestions' && payload.capabilities.canReviewSuggestions) return 'suggestions';
        if (prev === 'attendance' && payload.capabilities.canManageEventAttendance) return 'attendance';
        if (prev === 'audit') return 'audit';
        if (payload.capabilities.canAccessExecutiveAdmin) return 'executive';
        if (payload.capabilities.canAccessResearchPublishing) return 'research';
        if (payload.capabilities.canReviewVolunteerHours) return 'volunteer';
        return 'events';
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Please sign in with an officer account to unlock review tools.'
      );
    } finally {
      setLoading(false);
    }
  }, [isOfficer]);

  useEffect(() => {
    void loadPortal();
  }, [loadPortal]);

  const loadMemberAccounts = useCallback(
    async (queryText?: string) => {
      if (!data?.capabilities.canAccessExecutiveAdmin) return;
      try {
        const res = await fetchAdminMemberAccounts(queryText);
        setAccountsData(res);
      } catch (err) {
        setStatusMessage(
          err instanceof Error ? err.message : 'Unable to load member accounts summary.'
        );
      }
    },
    [data?.capabilities.canAccessExecutiveAdmin]
  );

  useEffect(() => {
    if (activeTab === 'executive' && data?.capabilities.canAccessExecutiveAdmin) {
      void loadMemberAccounts(accountSearch);
    }
  }, [activeTab, data?.capabilities.canAccessExecutiveAdmin, loadMemberAccounts, accountSearch]);

  const canWatchLiveAnalytics =
    activeTab === 'executive' && Boolean(data?.capabilities.canAccessExecutiveAdmin);

  const handleRefreshLiveAnalytics = useCallback(async () => {
    if (!canWatchLiveAnalytics) return;
    setLiveAnalyticsRefreshing(true);
    try {
      const latest = await fetchLiveOfficerAnalytics();
      if (latest) {
        setData((prev) =>
          prev
            ? {
                ...prev,
                analytics: mergeExecutiveAnalytics(prev.analytics, latest),
              }
            : prev
        );
        setLiveAnalyticsUpdatedAt(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
        );
      }
    } finally {
      setLiveAnalyticsRefreshing(false);
    }
  }, [canWatchLiveAnalytics]);

  useEffect(() => {
    if (!canWatchLiveAnalytics) {
      setLiveAnalyticsConnected(false);
      return;
    }

    setLiveAnalyticsUpdatedAt(
      new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    );

    const unsubscribe = subscribeLiveVisitorAnalytics(
      (cloudLatest) => {
        setLiveAnalyticsConnected(true);
        setData((prev) =>
          prev
            ? {
                ...prev,
                analytics: mergeExecutiveAnalytics(prev.analytics, cloudLatest),
              }
            : prev
        );
        setLiveAnalyticsUpdatedAt(
          new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        );
      },
      () => {
        setLiveAnalyticsConnected(false);
      }
    );

    const onLocalVisitRecorded = () => {
      void handleRefreshLiveAnalytics();
    };
    window.addEventListener('ahu:visitor-recorded', onLocalVisitRecorded);
    void handleRefreshLiveAnalytics();
    const pollTimer = window.setInterval(() => {
      void handleRefreshLiveAnalytics();
    }, 30_000);

    return () => {
      unsubscribe();
      window.removeEventListener('ahu:visitor-recorded', onLocalVisitRecorded);
      window.clearInterval(pollTimer);
    };
  }, [canWatchLiveAnalytics, handleRefreshLiveAnalytics]);

  useEffect(() => {
    const syncGmailSession = () => {
      const token = getCachedGmailAccessToken();
      setGmailToken(token);
      setGmailConnectedEmail(token ? getCachedGmailConnectedEmail() : null);
    };
    syncGmailSession();
    if (typeof window !== 'undefined') {
      window.addEventListener(GMAIL_TOKEN_CHANGED_EVENT, syncGmailSession);
      return () => {
        window.removeEventListener(GMAIL_TOKEN_CHANGED_EVENT, syncGmailSession);
      };
    }
    return undefined;
  }, [currentUser]);

  // Support #officer-portal?submission=<id> deep linking from officer emails
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const hash = window.location.hash || '';
    const qIdx = hash.indexOf('?submission=');
    const searchParams = new URLSearchParams(window.location.search);
    const fromHash = qIdx >= 0 ? hash.slice(qIdx + '?submission='.length).split('&')[0] : '';
    const subId = fromHash || searchParams.get('submission') || '';
    if (subId) {
      setHighlightedSubId(subId);
      if (data) {
        const match = data.submissions.find((s) => s.id === subId);
        if (match) {
          setActiveTab(isWritingOrResearchCategory(match.category) ? 'research' : 'volunteer');
        }
      }
    }
  }, [data]);

  const handleDecision = async (sub: HourLog, decision: 'verified' | 'denied') => {
    const rawHoursDraft = awardedHoursDrafts[sub.id];
    const resolvedAwardedHours =
      rawHoursDraft !== undefined && rawHoursDraft.trim() !== ''
        ? Number(rawHoursDraft)
        : sub.hours;

    if (
      decision === 'verified' &&
      (!Number.isFinite(resolvedAwardedHours) ||
        resolvedAwardedHours < 0 ||
        resolvedAwardedHours > 2000)
    ) {
      setStatusMessage(
        'Please enter a valid number of hours to award between 0 and 2,000.'
      );
      return;
    }

    const roundedAwarded = Math.round(resolvedAwardedHours * 100) / 100;
    const requestedVal =
      typeof sub.requestedHours === 'number' ? sub.requestedHours : sub.hours;

    setActionBusyId(sub.id);
    setStatusMessage(null);
    try {
      const reason =
        denialReasonDrafts[sub.id]?.trim() ||
        (decision === 'verified'
          ? `Approved by ${currentUser?.displayName || 'Officer'}`
          : sub.suggestedDenialReasons?.[0] || 'Please review submission requirements and resubmit.');
      await submitOfficerReviewDecision({
        submissionId: sub.id,
        decision,
        reason,
        awardedHours: decision === 'verified' ? roundedAwarded : undefined,
      });
      const emailSuffix = sub.submitterEmail || sub.memberEmail ? ` (${sub.submitterEmail || sub.memberEmail})` : '';
      setStatusMessage(
        decision === 'verified'
          ? `Awarded +${roundedAwarded.toFixed(2)} hours${
              Math.abs(roundedAwarded - requestedVal) > 0.001
                ? ` (requested ${requestedVal.toFixed(2)})`
                : ''
            } for "${sub.opportunityTitle}" and notified ${sub.memberName}${emailSuffix}.`
          : `Denied "${sub.opportunityTitle}" and emailed feedback to ${sub.memberName}${emailSuffix}.`
      );
      await loadPortal();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Decision could not be recorded.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleCopyText = async (value: string, successLabel: string) => {
    if (!value.trim()) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      }
      setStatusMessage(successLabel);
    } catch {
      setStatusMessage(value);
    }
  };

  const handlePublish = async (subId: string) => {
    setActionBusyId(`pub_${subId}`);
    setStatusMessage(null);
    try {
      const res = await publishWorkViaOfficer({ submissionId: subId });
      setStatusMessage(`Published "${res.work.title}" to the public Published Works archive.`);
      await loadPortal();
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not publish work.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleUnpublish = async (workId: string) => {
    setActionBusyId(`unpub_${workId}`);
    try {
      await unpublishWorkViaOfficer(workId);
      setStatusMessage('Removed work from public Published Works archive.');
      await loadPortal();
      await onCatalogUpdated?.();
    } finally {
      setActionBusyId(null);
    }
  };

  const formatFactScheduleNote = (
    activeDate: string,
    mode: 'today' | 'next' | 'queue',
    creditName?: string,
    creditEmail?: string,
    creditEmailSent?: boolean,
    creditEmailReason?: string
  ) => {
    const when =
      mode === 'today'
        ? `for today (${activeDate})`
        : mode === 'next'
          ? `as the next fun fact (${activeDate})`
          : `in the upcoming queue (${activeDate})`;
    const creditPart = creditName ? ` Credited to ${creditName}.` : '';
    const emailPart = creditEmail
      ? creditEmailSent
        ? ` Emailed ${creditEmail} to let them know their fact is being featured!`
        : ` Credit email prepared for ${creditEmail} (${creditEmailReason || 'configure SMTP to deliver live email'}).`
      : '';
    return `Scheduled fun fact ${when}.${creditPart}${emailPart}`;
  };

  const handlePromoteFunFact = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusyId('promote_fact');
    setStatusMessage(null);
    try {
      const creditName = newFactCreditName.trim() || undefined;
      const creditEmail = newFactCreditEmail.trim() || undefined;
      const res = await promoteFunFactViaOfficer({
        fact: newFactText,
        sourceCitation: newFactSource,
        category: newFactCategory,
        scheduleMode: newFactScheduleMode,
        suggestedByName: creditName,
        suggestedByEmail: creditEmail,
      });
      setNewFactText('');
      setNewFactSource('');
      setNewFactCreditName('');
      setNewFactCreditEmail('');
      setStatusMessage(
        formatFactScheduleNote(
          res.funFact.activeDate,
          newFactScheduleMode,
          res.funFact.suggestedByName || creditName,
          creditEmail,
          res.creditEmailSent,
          res.creditEmailReason
        )
      );
      await loadPortal();
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not add fun fact.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handlePromoteSuggestionAsFact = async (
    sug: CommunitySuggestion,
    scheduleMode: 'today' | 'next' | 'queue'
  ) => {
    setActionBusyId(`${sug.id}_${scheduleMode}`);
    setStatusMessage(null);
    try {
      const res = await promoteFunFactViaOfficer({
        fact: `${sug.title}: ${sug.details}`.slice(0, 480),
        sourceCitation: sug.researchCitation || 'Member Research-Backed Fun Fact',
        category: 'Community Suggestion Spotlight',
        suggestionId: sug.id,
        suggestedByName: sug.authorName,
        suggestedByEmail: sug.authorEmail,
        scheduleMode,
      });
      setStatusMessage(
        formatFactScheduleNote(
          res.funFact.activeDate,
          scheduleMode,
          res.funFact.suggestedByName || sug.authorName,
          sug.authorEmail,
          res.creditEmailSent,
          res.creditEmailReason
        )
      );
      await loadPortal();
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not promote fun fact.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSuggestionStatus = async (
    sugId: string,
    status: 'reviewed' | 'adopted' | 'archived'
  ) => {
    setActionBusyId(sugId);
    try {
      await decideSuggestionViaOfficer({ suggestionId: sugId, status });
      setStatusMessage(`Marked suggestion as ${status}.`);
      await loadPortal();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleAttendanceUpdate = async (
    rsvpId: string,
    status: 'confirmed' | 'attended' | 'cancelled'
  ) => {
    setActionBusyId(rsvpId);
    try {
      await updateEventAttendanceViaOfficer({ rsvpId, status });
      setStatusMessage(`Updated attendee RSVP status to ${status}.`);
      await loadPortal();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveRoster = async () => {
    if (!data) return;
    setActionBusyId('save_roster');
    setStatusMessage(null);
    try {
      const updates = data.roster.map((entry) => ({
        id: entry.id,
        emails: (rosterDrafts[entry.id] || '')
          .split(/[,;\n]/)
          .map((s) => s.trim())
          .filter(Boolean),
      }));
      await updateOfficerRosterViaAdmin(updates);
      setStatusMessage('Updated officer directory email routing.');
      await loadPortal();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not save roster.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSendBiweeklyNow = async () => {
    setActionBusyId('send_biweekly');
    setStatusMessage(null);
    try {
      const res = await sendBiweeklyExecutiveReportNow();
      setStatusMessage(
        res.emailed
          ? `Biweekly Executive Report emailed to ${res.recipients.join(', ')}!`
          : `Biweekly Executive Report generated (${res.reason || 'configure SMTP to deliver live email'}) for ${res.recipients.join(', ')}.`
      );
      await loadPortal();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to trigger biweekly report.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleDiagnosticAction = async (
    action: 'inspect' | 'ensure_account' | 'reset_password_access' | 'run_self_test',
    overrideEmail?: string
  ) => {
    const targetEmail = (overrideEmail ?? diagnosticEmail).trim();
    if (action !== 'run_self_test' && !targetEmail.includes('@')) {
      setStatusMessage('Enter a valid email address to check or update.');
      return;
    }
    setDiagnosticBusy(true);
    setStatusMessage(null);
    try {
      const result = await runAdminSignInCheck({
        email: targetEmail || undefined,
        action,
      });
      setDiagnosticResult(result);
      setStatusMessage(result.summary);
      await loadMemberAccounts(accountSearch);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Sign-in diagnostic check failed.');
    } finally {
      setDiagnosticBusy(false);
    }
  };

  const handleRecordNewMemberJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewMemberBusy(true);
    setStatusMessage(null);
    try {
      const res = await recordMemberJoinManually({
        email: newMemberEmailInput,
        displayName: newMemberNameInput,
        location: newMemberLocationInput,
        joinedDate: newMemberDateInput,
      });
      setNewMemberEmailInput('');
      setNewMemberNameInput('');
      setNewMemberLocationInput('');
      setStatusMessage(res.message);
      await Promise.all([loadPortal(), loadMemberAccounts(accountSearch)]);
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not sync member record.');
    } finally {
      setNewMemberBusy(false);
    }
  };

  const handleConnectGmail = async () => {
    setGmailConnecting(true);
    setStatusMessage(null);
    try {
      const connected = await connectGoogleWithGmail({
        loginHint: currentUser?.email || undefined,
      });
      if (connected.status === 'redirecting') {
        setStatusMessage('Redirecting to Google to grant Gmail send permission...');
        return;
      }
      setGmailToken(connected.accessToken);
      setGmailConnectedEmail(connected.user.email || 'Google Account');
      setStatusMessage(
        `Connected Google Gmail for ${connected.user.email || 'your account'}. Review & confirm any email before sending.`
      );
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not connect Google Gmail.');
    } finally {
      setGmailConnecting(false);
    }
  };

  const handleDisconnectGmail = () => {
    clearCachedGmailAccessToken();
    setGmailToken(null);
    setGmailConnectedEmail(null);
    setShowGmailConfirmModal(false);
    setStatusMessage('Disconnected in-memory Gmail send session.');
  };

  const handleConfirmedGmailSend = async () => {
    const token = gmailToken || getCachedGmailAccessToken();
    if (!token) {
      setShowGmailConfirmModal(false);
      setStatusMessage('Please connect Google Gmail first.');
      return;
    }
    setGmailSending(true);
    try {
      await sendEmailViaConnectedGmail({
        accessToken: token,
        to: gmailTo,
        subject: gmailSubject,
        bodyText: gmailBody,
      });
      setShowGmailConfirmModal(false);
      setStatusMessage(`Email sent directly via your connected Gmail to ${gmailTo}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gmail send failed.';
      if (/401|403|unauthorized|invalid credentials|expired/i.test(msg)) {
        clearCachedGmailAccessToken();
        setGmailToken(null);
        setGmailConnectedEmail(null);
      }
      setShowGmailConfirmModal(false);
      setStatusMessage(msg);
    } finally {
      setGmailSending(false);
    }
  };

  const handleRefreshGoogleFormResponses = async () => {
    setFormSyncBusy(true);
    setStatusMessage(null);
    try {
      const res = await fetchGoogleFormResponsesAdmin();
      setFormStatus(res.status);
      setFormResponses(res.responses);
      setStatusMessage(`Loaded ${res.responses.length} synced Google Form response(s).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to refresh Google Form responses.');
    } finally {
      setFormSyncBusy(false);
    }
  };

  const handleSyncGoogleFormOAuth = async () => {
    setFormSyncBusy(true);
    setStatusMessage(null);
    try {
      let token = gmailToken || getCachedGmailAccessToken();
      if (!token) {
        const connected = await connectGoogleWithWorkspace({
          loginHint: currentUser?.email || undefined,
        });
        if (connected.status === 'redirecting') {
          setStatusMessage('Redirecting to Google to grant Forms & Gmail permission...');
          return;
        }
        token = connected.accessToken;
        setGmailToken(token);
        setGmailConnectedEmail(connected.user.email || 'Google Account');
      }
      const res = await syncGoogleFormAdmin({
        formUrlOrId: formUrlInput.trim() || DEFAULT_GOOGLE_FORM_VIEW_URL,
        googleAccessToken: token,
      });
      setFormStatus(res.status);
      setFormResponses(res.responses);
      setStatusMessage(
        `Synced Google Form! Added ${res.addedCount} new, updated ${res.updatedCount}, and created/linked ${res.accountsCreatedCount} website member account(s).`
      );
      await Promise.all([loadPortal(), loadMemberAccounts(accountSearch)]);
      await onCatalogUpdated?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Form API sync failed.';
      if (/401|403|unauthorized|scope|permission|credentials/i.test(msg)) {
        clearCachedGmailAccessToken();
        setGmailToken(null);
      }
      setStatusMessage(msg);
    } finally {
      setFormSyncBusy(false);
    }
  };

  const handleImportGoogleFormCsv = async (rawCsvText?: string) => {
    const csvToSync = (rawCsvText ?? csvPasteDraft).trim();
    if (!csvToSync) {
      setStatusMessage('Please paste exported Google Form / Google Sheets CSV data or upload a .csv file.');
      return;
    }
    setFormSyncBusy(true);
    setStatusMessage(null);
    try {
      const res = await syncGoogleFormAdmin({
        formUrlOrId: formUrlInput.trim() || DEFAULT_GOOGLE_FORM_VIEW_URL,
        csvText: csvToSync,
      });
      setFormStatus(res.status);
      setFormResponses(res.responses);
      setCsvPasteDraft('');
      setShowCsvBackup(false);
      setStatusMessage(
        `Imported CSV! Added ${res.addedCount} new, updated ${res.updatedCount}, and created/linked ${res.accountsCreatedCount} website member account(s).`
      );
      await Promise.all([loadPortal(), loadMemberAccounts(accountSearch)]);
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to import Google Form CSV.');
    } finally {
      setFormSyncBusy(false);
    }
  };

  const handleUploadGoogleFormCsvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      await handleImportGoogleFormCsv(text);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not read CSV file.');
    } finally {
      e.target.value = '';
    }
  };

  useEffect(() => {
    if (currentUser?.email && !testRecipient) {
      setTestRecipient(currentUser.email);
    }
  }, [currentUser?.email, testRecipient]);

  const toLocalDateTimeInput = (iso: string): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
      d.getHours()
    )}:${pad(d.getMinutes())}`;
  };

  const resetOfficerEventForm = () => {
    setEvtEditingId(null);
    setEvtAdoptedSuggestionId(null);
    setEvtAdoptedSourceLabel(null);
    setEvtTitle('');
    setEvtType('Social Event');
    setEvtStatus('scheduled');
    setEvtLocation('Virtual (Zoom) & Local Chapters');
    setEvtDateTimeLocal('');
    setEvtDescription('');
    setEvtFlyerUrl('');
    setEvtFlyerLink('');
    setEvtRsvpUrl('');
    setEvtNotifyVolunteers(true);
    setEvtCustomEmailNote('');
  };

  const prefillEventFromIdea = (sug: CommunitySuggestion) => {
    setEvtEditingId(null);
    setEvtAdoptedSuggestionId(sug.id);
    setEvtAdoptedSourceLabel(`${sug.authorName || 'Community Member'} · "${sug.title}"`);
    setEvtTitle(sug.title);
    setEvtType(
      /competi|challenge|contest|essay/i.test(`${sug.title} ${sug.details}`)
        ? 'Competition'
        : 'Social Event'
    );
    setEvtStatus('scheduled');
    setEvtLocation('Virtual (Zoom) & Local Chapters');
    setEvtDateTimeLocal('');
    setEvtDescription(sug.details);
    setEvtFlyerUrl('');
    setEvtFlyerLink('');
    setEvtRsvpUrl('');
    setEvtNotifyVolunteers(true);
    setEvtCustomEmailNote(
      `Inspired by a community idea from ${sug.authorName || 'one of our volunteers'} — come participate!`
    );
    setActiveTab('events');
    setStatusMessage(
      `Loaded Event Idea "${sug.title}" into the Event Publisher below. Make any adjustments you wish and save to add it & email volunteers!`
    );
  };

  const loadExistingEventIntoForm = (evt: UpcomingEvent) => {
    setEvtEditingId(evt.id);
    setEvtAdoptedSuggestionId(null);
    setEvtAdoptedSourceLabel(null);
    setEvtTitle(evt.title);
    setEvtType(evt.eventType || 'Social Event');
    setEvtStatus(evt.status);
    setEvtLocation(evt.location || 'Virtual (Zoom) & Local Chapters');
    setEvtDateTimeLocal(toLocalDateTimeInput(evt.eventDateTime));
    setEvtDescription(evt.description);
    setEvtFlyerUrl(evt.flyerUrl || '');
    setEvtFlyerLink(evt.flyerLink || '');
    setEvtRsvpUrl(evt.rsvpUrl || '');
    setEvtNotifyVolunteers(false);
    setEvtCustomEmailNote('');
    setActiveTab('events');
  };

  const handleOfficerFlyerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setEvtUploadingFlyer(true);
    setStatusMessage(null);
    try {
      const url = await uploadFounderMediaFile(file, 'flyer');
      setEvtFlyerUrl(url);
      setStatusMessage('Uploaded flyer image cleanly.');
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to upload flyer image.');
    } finally {
      setEvtUploadingFlyer(false);
    }
  };

  const handleOfficerSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMessage(null);
    if (evtTitle.trim().length < 2 || evtDescription.trim().length < 4) {
      setStatusMessage('Please enter an event title and brief description.');
      return;
    }
    if (evtStatus === 'scheduled' && !evtDateTimeLocal) {
      setStatusMessage('Select a date and time for a scheduled event (or switch to Coming Soon).');
      return;
    }
    const isoDate =
      evtStatus === 'coming_soon' ? '' : new Date(evtDateTimeLocal).toISOString();

    setEvtSaving(true);
    try {
      const res = await saveUpcomingEvent({
        id: evtEditingId || sanitizeId('event'),
        title: evtTitle.trim(),
        description: evtDescription.trim(),
        location: evtLocation.trim() || 'Details Coming Soon',
        eventDateTime: isoDate,
        status: evtStatus,
        eventType: evtType,
        flyerUrl: evtFlyerUrl.trim(),
        flyerLink: evtFlyerLink.trim(),
        rsvpUrl: evtRsvpUrl.trim(),
        notifyVolunteers: evtNotifyVolunteers,
        adoptedSuggestionId: evtAdoptedSuggestionId || undefined,
        customEmailNote: evtCustomEmailNote.trim() || undefined,
      });

      const blast = res.emailNotification;
      const blastSummary = blast
        ? blast.emailedCount > 0
          ? ` Automatically emailed ${blast.emailedCount} volunteer(s) inviting them to participate!`
          : ` Volunteer invitation prepared (${blast.totalRecipients} opted-in recipient(s); ${blast.reason || 'configure SMTP to deliver live email'}).`
        : '';
      const ideaSummary = evtAdoptedSuggestionId
        ? ' Accepted and promoted the Community Event Idea into the live calendar.'
        : '';

      setStatusMessage(`Published "${res.event.title}".${ideaSummary}${blastSummary}`);
      resetOfficerEventForm();
      await Promise.all([loadPortal(), onCatalogUpdated?.()]);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to save event.');
    } finally {
      setEvtSaving(false);
    }
  };

  const handleOfficerEmailVolunteers = async (evt: UpcomingEvent) => {
    setActionBusyId(`blast_${evt.id}`);
    setStatusMessage(null);
    try {
      const { emailNotification: res } = await notifyVolunteersForEvent({ eventId: evt.id });
      setStatusMessage(
        res.emailedCount > 0
          ? `Sent volunteer participation email for "${evt.title}" to ${res.emailedCount} recipient(s)!`
          : `Prepared participation blast for "${evt.title}" (${res.totalRecipients} opted-in volunteer(s); ${res.reason || 'configure SMTP to send live email'}).`
      );
      await loadPortal();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to email volunteers for this event.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleOfficerDeleteEvent = async (eventId: string, title: string) => {
    setActionBusyId(`del_${eventId}`);
    setStatusMessage(null);
    try {
      await deleteUpcomingEvent(eventId);
      setStatusMessage(`Removed "${title}" from Upcoming Events.`);
      await Promise.all([loadPortal(), onCatalogUpdated?.()]);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Unable to delete event.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSendTestRunToSelf = async (overrideTemplate?: FounderTestEmailTemplateType) => {
    const recipient = (testRecipient || currentUser?.email || '').trim();
    const chosenTemplate = overrideTemplate ?? testTemplateType;
    if (!recipient.includes('@')) {
      setStatusMessage('Please enter a valid recipient email address for the test run.');
      return;
    }
    setTestBusy(true);
    setStatusMessage(null);
    try {
      const res = await sendFounderTestEmail({
        to: recipient,
        templateType: chosenTemplate,
        customSubject: chosenTemplate === 'custom' ? testCustomSubject : undefined,
        customBody: chosenTemplate === 'custom' ? testCustomBody : undefined,
      });
      setTestResult(res);
      setStatusMessage(
        res.emailed
          ? `Sent automated email test run directly to ${res.recipientEmail}!`
          : `Prepared automated test email for ${res.recipientEmail} (${res.reason || 'SMTP email credentials are not configured on the server; you can still preview or send via Connected Gmail below'}).`
      );
      await loadPortal();
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to run automated email test.'
      );
    } finally {
      setTestBusy(false);
    }
  };

  const researchSubmissions =
    data?.submissions.filter((s) => isWritingOrResearchCategory(s.category)) || [];
  const generalSubmissions =
    data?.submissions.filter((s) => !isWritingOrResearchCategory(s.category)) || [];
  const funFactSuggestions =
    data?.suggestions.filter((s) => s.category === 'Research-Backed Fun Fact') || [];

  const allContacts: OfficerMemberContact[] = React.useMemo(() => {
    const byEmail = new Map<string, OfficerMemberContact>();
    const addContact = (c: OfficerMemberContact) => {
      const em = (c.email || '').trim();
      if (!em.includes('@')) return;
      const key = em.toLowerCase();
      if (!byEmail.has(key)) {
        byEmail.set(key, c);
      }
    };
    for (const c of data?.memberContacts || []) addContact(c);
    for (const m of data?.newMembersJoined || []) {
      addContact({
        id: m.id,
        displayName: m.displayName,
        email: m.email,
        altEmails: m.altEmails || [],
        location: m.location || '',
        track: m.track,
        role: m.role,
        signupSource: m.signupSource,
        createdAtIso: m.createdAtIso,
      });
    }
    for (const a of accountsData?.accounts || []) {
      addContact({
        id: a.id,
        displayName: a.displayName,
        email: a.email,
        altEmails: a.altEmails || [],
        location: a.location || '',
        track: a.track,
        role: a.role,
        signupSource: a.signupSource,
        createdAtIso: a.createdAtIso,
      });
    }
    return Array.from(byEmail.values());
  }, [data?.memberContacts, data?.newMembersJoined, accountsData?.accounts]);

  const filteredDirectoryContacts = React.useMemo(() => {
    const q = directorySearch.trim().toLowerCase();
    if (!q) return allContacts;
    return allContacts.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q) ||
        c.altEmails.some((alt) => alt.toLowerCase().includes(q)) ||
        c.location.toLowerCase().includes(q) ||
        (c.track || '').toLowerCase().includes(q) ||
        formatSignupSourceLabel(c.signupSource).toLowerCase().includes(q)
    );
  }, [allContacts, directorySearch]);

  const handleExportContactsCsv = () => {
    const safeCell = (raw: string) => {
      const clean = String(raw || '').replace(/"/g, '""');
      const guarded = /^[=+\-@]/.test(clean) ? `'${clean}` : clean;
      return `"${guarded}"`;
    };
    const header = ['Name', 'Email', 'Location', 'Track', 'Role', 'Source', 'Date Joined'];
    const rows = filteredDirectoryContacts.map((c) =>
      [
        c.displayName,
        c.email,
        c.location,
        c.track || '',
        getOfficerRoleDisplayLabel(c.role),
        formatSignupSourceLabel(c.signupSource),
        c.createdAtIso ? c.createdAtIso.slice(0, 10) : '',
      ]
        .map(safeCell)
        .join(',')
    );
    const csvContent = [header.map(safeCell).join(','), ...rows].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ahu-member-emails-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOfficer) {
    return null;
  }

  return (
    <section
      id="officer-portal"
      data-testid="officer-portal-section"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FFF9F6] border-b border-[#EBD8CE]"
    >
      <span id="founder-view" className="sr-only" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] tabular-nums">
              {sectionNumber}. Officer Portal
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Officer Workspace &amp; Review Queue
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Signed-in officers can review volunteer hours, publish student articles, organize events, and check member activity—with updates recorded by officer name.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadPortal()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
            >
              <RefreshCw className="w-3.5 h-3.5 text-[#801824]" />
              <span>Refresh Portal</span>
            </button>
            {data?.capabilities.canAccessExecutiveAdmin && onOpenAdminHub && (
              <button
                type="button"
                onClick={() => onOpenAdminHub('reports')}
                className="px-4 py-2 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A]"
              >
                Open Chapters &amp; Certificates Hub
              </button>
            )}
          </div>
        </div>

        {/* Authenticated Officer Dashboard */}
        <div className="space-y-6">
            {/* Officer Identity Strip */}
            <div className="bg-white border border-[#EBD8CE] rounded-2xl px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-3">
                <ShieldCheck className="w-5 h-5 text-[#801824] shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#1D1716]">
                    {currentUser?.displayName} ({currentUser?.email})
                  </p>
                  <p className="text-[#5E514C]">
                    Role: <strong className="text-[#801824]">{getOfficerRoleDisplayLabel(currentUser!.role)}</strong>
                  </p>
                </div>
              </div>
              {loading && <span className="text-[#5E514C]">Syncing portal records...</span>}
            </div>

            {error && (
              <div role="alert" className="p-4 rounded-xl bg-[#801824]/10 border border-[#801824]/30 text-xs text-[#801824]">
                {error}
              </div>
            )}

            {statusMessage && (
              <div role="status" className="p-3.5 rounded-xl bg-[#14532D]/10 border border-[#14532D]/25 text-xs font-medium text-[#14532D] flex items-center justify-between gap-3">
                <span>{statusMessage}</span>
                <button type="button" onClick={() => setStatusMessage(null)} className="underline">
                  Dismiss
                </button>
              </div>
            )}

            {data && (
              <>
                {/* Role-Scoped Portal Tabs */}
                <div className="flex flex-wrap gap-2 border-b border-[#EBD8CE] pb-3">
                  {data.capabilities.canAccessResearchPublishing && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('research')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'research'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Publishing &amp; Research ({researchSubmissions.length})</span>
                    </button>
                  )}

                  {data.capabilities.canAccessFunFactPortal && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('fun_facts')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'fun_facts'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <Lightbulb className="w-3.5 h-3.5" />
                      <span>Fun Fact Portal ({funFactSuggestions.length})</span>
                    </button>
                  )}

                  {data.capabilities.canReviewVolunteerHours && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('volunteer')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'volunteer'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <FileCheck2 className="w-3.5 h-3.5" />
                      <span>Volunteer Hours ({generalSubmissions.length})</span>
                    </button>
                  )}

                  {data.capabilities.canReviewSuggestions && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('suggestions')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'suggestions'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Suggestions ({data.suggestions.length})</span>
                    </button>
                  )}

                  {data.capabilities.canManageEventAttendance && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('attendance')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'attendance'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <CalendarCheck className="w-3.5 h-3.5" />
                      <span>Event Attendance ({data.eventRsvps.length})</span>
                    </button>
                  )}

                  {data.capabilities.canCreateOrManageEvents && (
                    <button
                      type="button"
                      data-testid="officer-tab-events"
                      onClick={() => setActiveTab('events')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'events'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        Events &amp; Event Ideas ({(data.events || []).length} · {(data.eventIdeas || []).length} Ideas)
                      </span>
                    </button>
                  )}

                  {(data.capabilities.canViewMemberDirectory ?? true) && (
                    <button
                      type="button"
                      data-testid="officer-tab-directory"
                      onClick={() => setActiveTab('directory')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'directory'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>Member Emails ({allContacts.length})</span>
                    </button>
                  )}

                  <button
                    type="button"
                    data-testid="officer-tab-emails"
                    onClick={() => setActiveTab('emails')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                      activeTab === 'emails'
                        ? 'bg-[#801824] text-white border-[#801824]'
                        : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                    }`}
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Emails &amp; Self Test</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('audit')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                      activeTab === 'audit'
                        ? 'bg-[#801824] text-white border-[#801824]'
                        : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" />
                    <span>Audit Log ({data.auditLogs.length})</span>
                  </button>

                  {data.capabilities.canAccessExecutiveAdmin && (
                    <button
                      type="button"
                      onClick={() => setActiveTab('executive')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
                        activeTab === 'executive'
                          ? 'bg-[#801824] text-white border-[#801824]'
                          : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                      }`}
                    >
                      <BarChart3 className="w-3.5 h-3.5" />
                      <span>Executive Analytics, Retention &amp; Reports</span>
                    </button>
                  )}
                </div>

                {/* TAB: RESEARCH & PUBLISHING PORTAL (Nikhil + Exec Admin) */}
                {activeTab === 'research' && data.capabilities.canAccessResearchPublishing && (
                  <div className="space-y-6">
                    <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                      <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                        Research, Essays &amp; Impact Statements Queue
                      </h3>
                      {researchSubmissions.length === 0 ? (
                        <p className="text-xs text-[#5E514C]">
                          No research submissions waiting in the queue right now.
                        </p>
                      ) : (
                        <div className="space-y-4">
                          {researchSubmissions.map((sub) => {
                            const subEmail = (sub.submitterEmail || sub.memberEmail || '').trim();
                            const reqHours =
                              typeof sub.requestedHours === 'number' ? sub.requestedHours : sub.hours;
                            const draftVal = awardedHoursDrafts[sub.id] ?? String(sub.hours);
                            return (
                              <article
                                key={sub.id}
                                className={`p-4 rounded-xl border space-y-3 ${
                                  highlightedSubId === sub.id
                                    ? 'bg-[#FFF0E7] border-[#801824]'
                                    : 'bg-[#FFF9F6] border-[#EBD8CE]'
                                }`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="font-semibold text-sm text-[#1D1716]">
                                        {sub.opportunityTitle}
                                      </span>
                                      <span className="px-2 py-0.5 bg-white border border-[#EBD8CE] rounded text-[11px] font-mono text-[#801824]">
                                        {sub.category} · Requested {reqHours.toFixed(2)} hrs
                                        {sub.status === 'verified' && Math.abs(sub.hours - reqHours) > 0.001
                                          ? ` · Awarded ${sub.hours.toFixed(2)} hrs`
                                          : ''}
                                      </span>
                                      {sub.competitionTitle && (
                                        <span className="px-2 py-0.5 bg-[#FFF5F8] border border-[#C93262]/40 rounded text-[11px] font-semibold text-[#801824]">
                                          Competition: {sub.competitionTitle}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-xs text-[#5E514C] flex flex-wrap items-center gap-1.5">
                                      <span>
                                        By <strong>{sub.memberName}</strong>
                                      </span>
                                      {subEmail ? (
                                        <span className="inline-flex items-center gap-1">
                                          (
                                          <a
                                            href={`mailto:${subEmail}`}
                                            className="font-mono text-[#801824] underline underline-offset-2"
                                          >
                                            {subEmail}
                                          </a>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              void handleCopyText(subEmail, `Copied ${subEmail}`)
                                            }
                                            title="Copy email address"
                                            className="p-0.5 text-[#5E514C] hover:text-[#801824]"
                                          >
                                            <Copy className="w-3 h-3" aria-hidden="true" />
                                          </button>
                                          )
                                        </span>
                                      ) : (
                                        <span>(no email on record)</span>
                                      )}
                                      <span>
                                        · Status: <strong className="uppercase">{sub.status}</strong>
                                        {sub.reviewedByOfficerName ? ` by ${sub.reviewedByOfficerName}` : ''}
                                      </span>
                                    </p>
                                  </div>
                                  {sub.meritsVolunteerHours !== undefined && (
                                    <span
                                      className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                                        sub.meritsVolunteerHours
                                          ? 'bg-[#14532D]/10 text-[#14532D]'
                                          : 'bg-[#801824]/10 text-[#801824]'
                                      }`}
                                    >
                                      {sub.meritsVolunteerHours
                                        ? 'AI: Merits Volunteer Hours'
                                        : 'AI Flag: Review Denial Reasons'}
                                    </span>
                                  )}
                                </div>

                                {sub.aiOverview && (
                                  <p className="text-xs text-[#1D1716] bg-white border border-[#EBD8CE] rounded-lg p-3 leading-relaxed">
                                    <strong>AI Overview:</strong> {sub.aiOverview}
                                  </p>
                                )}

                                {((sub.automatedFlags && sub.automatedFlags.length > 0) ||
                                  (sub.suggestedDenialReasons && sub.suggestedDenialReasons.length > 0)) && (
                                  <div className="p-3 bg-[#FFF0E7] border border-[#F7B99B] rounded-lg text-xs text-[#801824] space-y-1">
                                    <p className="font-semibold flex items-center gap-1.5">
                                      <AlertTriangle className="w-3.5 h-3.5" />
                                      <span>Automated Flags &amp; Suggested Reasons to Deny (Final Decision Yours):</span>
                                    </p>
                                    <ul className="list-disc pl-5 space-y-0.5 text-[#1D1716]">
                                      {[...(sub.automatedFlags || []), ...(sub.suggestedDenialReasons || [])].map(
                                        (flag, idx) => (
                                          <li key={idx}>{flag}</li>
                                        )
                                      )}
                                    </ul>
                                  </div>
                                )}

                                {sub.submissionText && (
                                  <details className="text-xs">
                                    <summary className="cursor-pointer font-semibold text-[#801824]">
                                      Read Submitted Text ({sub.submissionText.length} chars)
                                    </summary>
                                    <div className="mt-2 p-3 bg-white border border-[#EBD8CE] rounded-lg whitespace-pre-line text-[#1D1716] max-h-60 overflow-y-auto">
                                      {sub.submissionText}
                                    </div>
                                  </details>
                                )}

                                <div className="flex flex-col md:flex-row md:items-center gap-2 pt-2 border-t border-[#EBD8CE]">
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <label
                                      htmlFor={`award-res-${sub.id}`}
                                      className="text-[11px] font-semibold text-[#1D1716] whitespace-nowrap"
                                    >
                                      Hours to Give:
                                    </label>
                                    <input
                                      id={`award-res-${sub.id}`}
                                      data-testid={`awarded-hours-input-${sub.id}`}
                                      type="number"
                                      min="0"
                                      max="2000"
                                      step="0.25"
                                      value={draftVal}
                                      onChange={(e) =>
                                        setAwardedHoursDrafts((prev) => ({
                                          ...prev,
                                          [sub.id]: e.target.value,
                                        }))
                                      }
                                      className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#EBD8CE] rounded-lg tabular-nums"
                                    />
                                  </div>
                                  <input
                                    type="text"
                                    value={denialReasonDrafts[sub.id] ?? ''}
                                    onChange={(e) =>
                                      setDenialReasonDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                                    }
                                    placeholder="Optional officer note / denial reason..."
                                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                                  />
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={actionBusyId === sub.id}
                                      onClick={() => void handleDecision(sub, 'verified')}
                                      className="px-3.5 py-2 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-60"
                                    >
                                      Grant Hours
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actionBusyId === sub.id}
                                      onClick={() => void handleDecision(sub, 'denied')}
                                      className="px-3.5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                                    >
                                      Deny Hours
                                    </button>
                                    {sub.copyrightTermsAccepted && sub.publicationConsent && sub.publicationConsent !== 'internal_only' && (
                                      <button
                                        type="button"
                                        disabled={actionBusyId === `pub_${sub.id}`}
                                        onClick={() => void handlePublish(sub.id)}
                                        className="px-3.5 py-2 bg-white border border-[#801824] text-[#801824] text-xs font-semibold rounded-lg hover:bg-[#FFF0E7]"
                                      >
                                        Publish to Slide Archive
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </article>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Published Works Manager */}
                    {data.publishedWorks.length > 0 && (
                      <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                        <h4 className="font-serif text-lg font-semibold text-[#1D1716]">
                          Currently Published Works ({data.publishedWorks.length})
                        </h4>
                        <div className="divide-y divide-[#EBD8CE]">
                          {data.publishedWorks.map((w) => (
                            <div key={w.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                              <div>
                                <p className="font-semibold text-[#1D1716]">{w.title}</p>
                                <p className="text-[#5E514C]">By {w.authorDisplay} · {w.category}</p>
                              </div>
                              <button
                                type="button"
                                disabled={actionBusyId === `unpub_${w.id}`}
                                onClick={() => void handleUnpublish(w.id)}
                                className="px-3 py-1.5 border border-[#EBD8CE] rounded-lg text-[#801824] font-semibold hover:bg-[#FFF0E7]"
                              >
                                Unpublish
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: FUN FACT PORTAL (Nikhil + Exec Admin) */}
                {activeTab === 'fun_facts' && data.capabilities.canAccessFunFactPortal && (() => {
                  const todayIso = new Date().toISOString().slice(0, 10);
                  const tomorrowDate = new Date();
                  tomorrowDate.setUTCDate(tomorrowDate.getUTCDate() + 1);
                  const tomorrowIso = tomorrowDate.toISOString().slice(0, 10);
                  const queuedFacts = [...(data.funFacts || [])]
                    .filter((f) => f.activeDate >= todayIso && !f.id.startsWith('bank_fact_'))
                    .sort((a, b) => a.activeDate.localeCompare(b.activeDate));

                  return (
                    <div className="space-y-6">
                      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                        <form
                          onSubmit={handlePromoteFunFact}
                          className="lg:col-span-5 bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3"
                        >
                          <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                            Schedule a Daily Heart Fun Fact
                          </h3>
                          <p className="text-[11px] text-[#5E514C]">
                            Rotates automatically every day across{' '}
                            <strong className="text-[#801824]">
                              {FUN_FACT_BANK_SIZE.toLocaleString()}+
                            </strong>{' '}
                            built-in facts—schedule custom facts for tomorrow, add them to the upcoming line, or publish right away.
                          </p>
                          <div>
                            <label htmlFor="ofc-fact-text" className="block text-xs font-semibold mb-1">
                              Fact Statement
                            </label>
                            <textarea
                              id="ofc-fact-text"
                              rows={3}
                              required
                              value={newFactText}
                              onChange={(e) => setNewFactText(e.target.value)}
                              placeholder="Evidence-backed cardiovascular health fact..."
                              className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor="ofc-fact-source" className="block text-xs font-semibold mb-1">
                              Citation / Journal Source
                            </label>
                            <input
                              id="ofc-fact-source"
                              type="text"
                              required
                              value={newFactSource}
                              onChange={(e) => setNewFactSource(e.target.value)}
                              placeholder="American Heart Association (2025)"
                              className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="ofc-fact-cat" className="block text-xs font-semibold mb-1">
                                Topic Tag
                              </label>
                              <input
                                id="ofc-fact-cat"
                                type="text"
                                value={newFactCategory}
                                onChange={(e) => setNewFactCategory(e.target.value)}
                                className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                            <div>
                              <label htmlFor="ofc-fact-schedule" className="block text-xs font-semibold mb-1">
                                When to Publish
                              </label>
                              <select
                                id="ofc-fact-schedule"
                                value={newFactScheduleMode}
                                onChange={(e) =>
                                  setNewFactScheduleMode(
                                    e.target.value as 'today' | 'next' | 'queue'
                                  )
                                }
                                className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              >
                                <option value="next">Set as Next (Tomorrow)</option>
                                <option value="queue">Add to Line (Next Open Day)</option>
                                <option value="today">Publish Today</option>
                              </select>
                            </div>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="ofc-fact-credit-name" className="block text-xs font-semibold mb-1">
                                Credit Name (optional)
                              </label>
                              <input
                                id="ofc-fact-credit-name"
                                type="text"
                                value={newFactCreditName}
                                onChange={(e) => setNewFactCreditName(e.target.value)}
                                placeholder="e.g. Maya Patel"
                                className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                            <div>
                              <label htmlFor="ofc-fact-credit-email" className="block text-xs font-semibold mb-1">
                                Credit Email (optional)
                              </label>
                              <input
                                id="ofc-fact-credit-email"
                                type="email"
                                value={newFactCreditEmail}
                                onChange={(e) => setNewFactCreditEmail(e.target.value)}
                                placeholder="Emails them credit"
                                className="w-full px-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                          </div>
                          <button
                            type="submit"
                            disabled={actionBusyId === 'promote_fact'}
                            className="w-full py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                          >
                            {newFactScheduleMode === 'today'
                              ? 'Publish Fun Fact Today'
                              : newFactScheduleMode === 'queue'
                                ? 'Add Fun Fact to Upcoming Line'
                                : 'Set Fun Fact as Next (Tomorrow)'}
                          </button>
                        </form>

                        <div className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                          <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                            Member Research-Backed Fun Fact Suggestions
                          </h3>
                          <p className="text-[11px] text-[#5E514C]">
                            Clicking <strong>Set as Next</strong>, <strong>Add to Line</strong>, or <strong>Use Today</strong> automatically gives the member public credit on the homepage and emails them that their fact is being featured.
                          </p>
                          {funFactSuggestions.length === 0 ? (
                            <p className="text-xs text-[#5E514C]">
                              No Research-Backed Fun Fact suggestions submitted yet.
                            </p>
                          ) : (
                            <div className="space-y-3">
                              {funFactSuggestions.map((sug) => (
                                <div key={sug.id} className="p-3.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-2.5 text-xs">
                                  <div className="flex items-start justify-between gap-2">
                                    <div>
                                      <p className="font-semibold text-[#1D1716]">{sug.title}</p>
                                      <p className="text-[11px] text-[#5E514C]">
                                        From <strong>{sug.authorName}</strong>
                                        {sug.authorEmail ? (
                                          <>
                                            {' '}
                                            (
                                            <a
                                              href={`mailto:${sug.authorEmail}`}
                                              className="font-mono text-[#801824] underline underline-offset-2"
                                            >
                                              {sug.authorEmail}
                                            </a>
                                            )
                                          </>
                                        ) : null}
                                      </p>
                                    </div>
                                    <span className="px-2 py-0.5 bg-white border border-[#EBD8CE] rounded uppercase text-[10px] font-mono">
                                      {sug.status}
                                    </span>
                                  </div>
                                  <p className="text-[#5E514C]">{sug.details}</p>
                                  {sug.researchCitation && (
                                    <p className="text-[#801824] font-medium">Citation: {sug.researchCitation}</p>
                                  )}
                                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                    <button
                                      type="button"
                                      disabled={actionBusyId?.startsWith(`${sug.id}_`)}
                                      onClick={() => void handlePromoteSuggestionAsFact(sug, 'next')}
                                      className="px-3 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                                    >
                                      {actionBusyId === `${sug.id}_next` ? 'Scheduling...' : 'Set as Next'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actionBusyId?.startsWith(`${sug.id}_`)}
                                      onClick={() => void handlePromoteSuggestionAsFact(sug, 'queue')}
                                      className="px-3 py-1.5 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] disabled:opacity-60"
                                    >
                                      {actionBusyId === `${sug.id}_queue` ? 'Adding...' : 'Add to Line'}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={actionBusyId?.startsWith(`${sug.id}_`)}
                                      onClick={() => void handlePromoteSuggestionAsFact(sug, 'today')}
                                      className="px-3 py-1.5 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90 disabled:opacity-60"
                                    >
                                      {actionBusyId === `${sug.id}_today` ? 'Publishing...' : 'Use Today'}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Upcoming Fun Fact Queue */}
                      <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                              Upcoming Fun Fact Queue ({queuedFacts.length})
                            </h3>
                            <p className="text-[11px] text-[#5E514C]">
                              Ordered by publish date. Setting a new fact as &ldquo;Next&rdquo; automatically moves existing queued facts forward by a day.
                            </p>
                          </div>
                        </div>
                        {queuedFacts.length === 0 ? (
                          <p className="text-xs text-[#5E514C]">
                            No custom fun facts are scheduled right now—the daily spotlight will rotate through the built-in fact bank.
                          </p>
                        ) : (
                          <div className="divide-y divide-[#EBD8CE] border border-[#EBD8CE] rounded-xl overflow-hidden">
                            {queuedFacts.map((fact) => {
                              const dateBadge =
                                fact.activeDate === todayIso
                                  ? 'Today'
                                  : fact.activeDate === tomorrowIso
                                    ? 'Tomorrow · Next'
                                    : fact.activeDate;
                              const creditName = fact.suggestedByName;
                              return (
                                <div
                                  key={fact.id}
                                  className="p-3.5 bg-[#FFF9F6] flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                                >
                                  <div className="space-y-1 min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="px-2 py-0.5 rounded bg-[#801824] text-white font-mono text-[10px] font-semibold">
                                        {dateBadge}
                                      </span>
                                      <span className="font-mono text-[10px] text-[#5E514C]">
                                        {fact.activeDate}
                                      </span>
                                      {creditName && (
                                        <span className="px-2 py-0.5 rounded bg-[#ECFDF3] border border-[#BBF7D0] text-[#14532D] text-[10px] font-semibold">
                                          Credit: {creditName}
                                        </span>
                                      )}
                                    </div>
                                    <p className="font-serif text-sm text-[#1D1716]">{fact.fact}</p>
                                    <p className="text-[11px] text-[#5E514C]">
                                      Source: {fact.sourceCitation}
                                    </p>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* TAB: GENERAL VOLUNTEER HOURS (Yuvi, Vini + Exec Admin) */}
                {activeTab === 'volunteer' && data.capabilities.canReviewVolunteerHours && (
                  <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                      General Volunteer Hour Requests (Graphics, Cards, Social, Events &amp; AEDs)
                    </h3>
                    {generalSubmissions.length === 0 ? (
                      <p className="text-xs text-[#5E514C]">
                        No general volunteer submissions awaiting review.
                      </p>
                    ) : (
                      <div className="space-y-4">
                        {generalSubmissions.map((sub) => {
                          const subEmail = (sub.submitterEmail || sub.memberEmail || '').trim();
                          const reqHours =
                            typeof sub.requestedHours === 'number' ? sub.requestedHours : sub.hours;
                          const draftVal = awardedHoursDrafts[sub.id] ?? String(sub.hours);
                          return (
                            <article
                              key={sub.id}
                              className={`p-4 rounded-xl border space-y-3 ${
                                highlightedSubId === sub.id
                                  ? 'bg-[#FFF0E7] border-[#801824]'
                                  : 'bg-[#FFF9F6] border-[#EBD8CE]'
                              }`}
                            >
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div>
                                  <p className="font-semibold text-sm text-[#1D1716]">
                                    {sub.opportunityTitle}{' '}
                                    <span className="font-mono text-xs text-[#801824]">
                                      (Requested {reqHours.toFixed(2)} hrs
                                      {sub.status === 'verified' && Math.abs(sub.hours - reqHours) > 0.001
                                        ? ` · Awarded ${sub.hours.toFixed(2)} hrs`
                                        : ''}{' '}
                                      · {sub.category})
                                    </span>
                                  </p>
                                  <p className="text-xs text-[#5E514C] flex flex-wrap items-center gap-1.5">
                                    <span>
                                      By <strong>{sub.memberName}</strong>
                                    </span>
                                    {subEmail ? (
                                      <span className="inline-flex items-center gap-1">
                                        (
                                        <a
                                          href={`mailto:${subEmail}`}
                                          className="font-mono text-[#801824] underline underline-offset-2"
                                        >
                                          {subEmail}
                                        </a>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            void handleCopyText(subEmail, `Copied ${subEmail}`)
                                          }
                                          title="Copy email address"
                                          className="p-0.5 text-[#5E514C] hover:text-[#801824]"
                                        >
                                          <Copy className="w-3 h-3" aria-hidden="true" />
                                        </button>
                                        )
                                      </span>
                                    ) : (
                                      <span>(no email on record)</span>
                                    )}
                                    <span>
                                      · Status: <strong className="uppercase">{sub.status}</strong>
                                      {sub.reviewedByOfficerName ? ` by ${sub.reviewedByOfficerName}` : ''}
                                    </span>
                                  </p>
                                </div>
                                {sub.projectUrl && (
                                  <a
                                    href={sub.projectUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-semibold text-[#801824] underline"
                                  >
                                    Open Link
                                  </a>
                                )}
                              </div>

                              {sub.instagramOptIn && (
                                <p className="text-xs font-medium px-3 py-1.5 rounded-lg border bg-white border-[#EBD8CE]">
                                  {sub.copyrightTermsAccepted ? (
                                    <span className="text-[#14532D]">
                                      ✓ Official Socials Feature Opt-In (Instagram, YouTube, TikTok) · Copyright &amp; Likeness Release Accepted
                                    </span>
                                  ) : (
                                    <span className="text-[#801824]">
                                      Socials Opt-In requested without Copyright Release — review rights before reposting on IG/YT/TT.
                                    </span>
                                  )}
                                </p>
                              )}

                              {sub.aiOverview && (
                                <p className="text-xs text-[#1D1716] bg-white border border-[#EBD8CE] rounded-lg p-3">
                                  <strong>AI Pre-Check:</strong> {sub.aiOverview}
                                </p>
                              )}

                              {((sub.automatedFlags && sub.automatedFlags.length > 0) ||
                                (sub.suggestedDenialReasons && sub.suggestedDenialReasons.length > 0)) && (
                                <div className="p-3 bg-[#FFF0E7] border border-[#F7B99B] rounded-lg text-xs text-[#801824] space-y-1">
                                  <p className="font-semibold">AI Flags &amp; Suggested Denial Reasons:</p>
                                  <ul className="list-disc pl-5 text-[#1D1716]">
                                    {[...(sub.automatedFlags || []), ...(sub.suggestedDenialReasons || [])].map(
                                      (f, idx) => (
                                        <li key={idx}>{f}</li>
                                      )
                                    )}
                                  </ul>
                                </div>
                              )}

                              <div className="flex flex-col md:flex-row md:items-center gap-2 pt-2 border-t border-[#EBD8CE]">
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <label
                                    htmlFor={`award-vol-${sub.id}`}
                                    className="text-[11px] font-semibold text-[#1D1716] whitespace-nowrap"
                                  >
                                    Hours to Give:
                                  </label>
                                  <input
                                    id={`award-vol-${sub.id}`}
                                    data-testid={`awarded-hours-input-${sub.id}`}
                                    type="number"
                                    min="0"
                                    max="2000"
                                    step="0.25"
                                    value={draftVal}
                                    onChange={(e) =>
                                      setAwardedHoursDrafts((prev) => ({
                                        ...prev,
                                        [sub.id]: e.target.value,
                                      }))
                                    }
                                    className="w-24 px-2.5 py-1.5 text-xs font-mono bg-white border border-[#EBD8CE] rounded-lg tabular-nums"
                                  />
                                </div>
                                <input
                                  type="text"
                                  value={denialReasonDrafts[sub.id] ?? ''}
                                  onChange={(e) =>
                                    setDenialReasonDrafts((prev) => ({ ...prev, [sub.id]: e.target.value }))
                                  }
                                  placeholder="Optional officer note / reason..."
                                  className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                                />
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={actionBusyId === sub.id}
                                    onClick={() => void handleDecision(sub, 'verified')}
                                    className="px-3.5 py-2 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90"
                                  >
                                    Approve Hours
                                  </button>
                                  <button
                                    type="button"
                                    disabled={actionBusyId === sub.id}
                                    onClick={() => void handleDecision(sub, 'denied')}
                                    className="px-3.5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                                  >
                                    Deny Request
                                  </button>
                                </div>
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: COMMUNITY SUGGESTIONS */}
                {activeTab === 'suggestions' && data.capabilities.canReviewSuggestions && (
                  <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                      All Community Suggestions (Emailed to Yuvi &amp; Vini)
                    </h3>
                    {data.suggestions.length === 0 ? (
                      <p className="text-xs text-[#5E514C]">No community suggestions logged yet.</p>
                    ) : (
                      <div className="space-y-3">
                        {data.suggestions.map((sug) => (
                          <div key={sug.id} className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-2 text-xs">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="font-semibold text-sm text-[#1D1716]">{sug.title}</p>
                                <p className="text-[#5E514C]">
                                  {sug.category} · From <strong>{sug.authorName}</strong> (
                                  {sug.authorEmail ? (
                                    <a
                                      href={`mailto:${sug.authorEmail}`}
                                      className="font-mono text-[#801824] underline underline-offset-2"
                                    >
                                      {sug.authorEmail}
                                    </a>
                                  ) : (
                                    'no email'
                                  )}
                                  ) · Status: <strong className="uppercase">{sug.status}</strong>
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {sug.category === 'Community Event Idea' && data.capabilities.canCreateOrManageEvents && (
                                  <button
                                    type="button"
                                    onClick={() => prefillEventFromIdea(sug)}
                                    className="px-2.5 py-1 bg-[#801824] text-white rounded font-semibold hover:bg-[#63111B]"
                                  >
                                    Accept &amp; Adjust into Event
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => void handleSuggestionStatus(sug.id, 'reviewed')}
                                  className="px-2.5 py-1 bg-white border border-[#EBD8CE] rounded hover:bg-[#FDF2EC] font-semibold"
                                >
                                  Reviewed
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSuggestionStatus(sug.id, 'adopted')}
                                  className="px-2.5 py-1 bg-[#14532D] text-white rounded font-semibold"
                                >
                                  Adopt
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleSuggestionStatus(sug.id, 'archived')}
                                  className="px-2.5 py-1 bg-white border border-[#EBD8CE] rounded text-[#801824] font-semibold"
                                >
                                  Archive
                                </button>
                              </div>
                            </div>
                            <p className="text-[#1D1716]">{sug.details}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: EVENTS & EVENT IDEAS (ALL OFFICERS) */}
                {activeTab === 'events' && data.capabilities.canCreateOrManageEvents && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                      {/* Event & Competition Builder */}
                      <form
                        onSubmit={handleOfficerSaveEvent}
                        className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                              {evtEditingId
                                ? 'Edit Published Event'
                                : 'Add New Event / Competition & Email Volunteers'}
                            </h3>
                            <p className="text-xs text-[#5E514C]">
                              All officers can publish opportunities here. Opted-in volunteers receive an automated invitation encouraging them to participate.
                            </p>
                          </div>
                          {(evtEditingId || evtAdoptedSuggestionId) && (
                            <button
                              type="button"
                              onClick={resetOfficerEventForm}
                              className="text-xs font-semibold text-[#801824] underline"
                            >
                              Reset Form
                            </button>
                          )}
                        </div>

                        {evtAdoptedSourceLabel && (
                          <div className="p-3 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs flex items-center justify-between gap-2">
                            <span>
                              <strong className="text-[#801824]">Adopting Event Idea:</strong>{' '}
                              {evtAdoptedSourceLabel} — adjust any fields below before publishing.
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setEvtAdoptedSuggestionId(null);
                                setEvtAdoptedSourceLabel(null);
                              }}
                              className="text-[#801824] font-semibold underline shrink-0"
                            >
                              Detach
                            </button>
                          </div>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                          <div className="sm:col-span-2">
                            <label htmlFor="ofc-evt-title" className="block font-semibold text-[#1D1716] mb-1">
                              Event Title
                            </label>
                            <input
                              id="ofc-evt-title"
                              type="text"
                              required
                              value={evtTitle}
                              onChange={(e) => setEvtTitle(e.target.value)}
                              placeholder="e.g. Community CPR & Heart Health Card Night"
                              className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>

                          <div>
                            <label htmlFor="ofc-evt-type" className="block font-semibold text-[#1D1716] mb-1">
                              Opportunity Type
                            </label>
                            <select
                              id="ofc-evt-type"
                              value={evtType}
                              onChange={(e) => setEvtType(e.target.value as EventTypeTag)}
                              className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            >
                              <option value="Social Event">Social Event</option>
                              <option value="Competition">Competition</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="ofc-evt-status" className="block font-semibold text-[#1D1716] mb-1">
                              Schedule Status
                            </label>
                            <select
                              id="ofc-evt-status"
                              value={evtStatus}
                              onChange={(e) => setEvtStatus(e.target.value as UpcomingEventStatus)}
                              className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            >
                              <option value="scheduled">Scheduled (Live Countdown)</option>
                              <option value="coming_soon">Coming Soon (No Date Yet)</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="ofc-evt-loc" className="block font-semibold text-[#1D1716] mb-1">
                              Location / Format
                            </label>
                            <input
                              id="ofc-evt-loc"
                              type="text"
                              value={evtLocation}
                              onChange={(e) => setEvtLocation(e.target.value)}
                              className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>

                          {evtStatus === 'scheduled' && (
                            <div>
                              <label htmlFor="ofc-evt-dt" className="block font-semibold text-[#1D1716] mb-1">
                                Event Date &amp; Time
                              </label>
                              <input
                                id="ofc-evt-dt"
                                type="datetime-local"
                                required
                                value={evtDateTimeLocal}
                                onChange={(e) => setEvtDateTimeLocal(e.target.value)}
                                className="w-full px-3 py-2 text-sm font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                          )}
                        </div>

                        <div className="text-xs">
                          <label htmlFor="ofc-evt-desc" className="block font-semibold text-[#1D1716] mb-1">
                            Description, Agenda &amp; How to Participate
                          </label>
                          <textarea
                            id="ofc-evt-desc"
                            rows={3}
                            required
                            value={evtDescription}
                            onChange={(e) => setEvtDescription(e.target.value)}
                            placeholder="Share activities, hour allotments, and how volunteers can jump in..."
                            className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs items-end">
                          <div>
                            <label htmlFor="ofc-evt-flyer-upload" className="block font-semibold text-[#1D1716] mb-1">
                              Flyer Image (Optional)
                            </label>
                            <label
                              htmlFor="ofc-evt-flyer-upload"
                              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg font-semibold cursor-pointer hover:bg-[#FDF2EC]"
                            >
                              <ImageIcon className="w-3.5 h-3.5 text-[#801824]" />
                              <span>
                                {evtUploadingFlyer
                                  ? 'Uploading...'
                                  : evtFlyerUrl
                                    ? 'Replace Flyer'
                                    : 'Upload Flyer'}
                              </span>
                            </label>
                            <input
                              id="ofc-evt-flyer-upload"
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handleOfficerFlyerUpload}
                              className="sr-only"
                            />
                          </div>
                          <div>
                            <label htmlFor="ofc-evt-flyer-link" className="block font-semibold text-[#1D1716] mb-1">
                              Flyer Canva / PDF Link
                            </label>
                            <input
                              id="ofc-evt-flyer-link"
                              type="url"
                              value={evtFlyerLink}
                              onChange={(e) => setEvtFlyerLink(e.target.value)}
                              placeholder="https://www.canva.com/..."
                              className="w-full px-3 py-2 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                          <div>
                            <label htmlFor="ofc-evt-rsvp-link" className="block font-semibold text-[#1D1716] mb-1">
                              Zoom / External Link
                            </label>
                            <input
                              id="ofc-evt-rsvp-link"
                              type="url"
                              value={evtRsvpUrl}
                              onChange={(e) => setEvtRsvpUrl(e.target.value)}
                              placeholder="https://..."
                              className="w-full px-3 py-2 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-2 text-xs">
                          <label className="flex items-start gap-2.5 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={evtNotifyVolunteers}
                              onChange={(e) => setEvtNotifyVolunteers(e.target.checked)}
                              className="mt-0.5 rounded border-[#EBD8CE] text-[#801824]"
                            />
                            <span>
                              <strong className="text-[#1D1716]">
                                Automatically email volunteers &amp; members to participate when published
                              </strong>{' '}
                              <span className="text-[#5E514C]">
                                (Broadcasts the event details and RSVP/submission invite to all opted-in volunteers.)
                              </span>
                            </span>
                          </label>
                          {evtNotifyVolunteers && (
                            <input
                              type="text"
                              value={evtCustomEmailNote}
                              onChange={(e) => setEvtCustomEmailNote(e.target.value)}
                              placeholder="Optional personal note in the email (e.g., Earn 2 service hours!)"
                              className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          )}
                        </div>

                        <button
                          type="submit"
                          disabled={evtSaving || evtUploadingFlyer}
                          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {evtSaving
                              ? 'Publishing & Dispatching...'
                              : evtEditingId
                                ? 'Save Event Changes'
                                : evtNotifyVolunteers
                                  ? 'Publish Event & Email Volunteers'
                                  : 'Publish Event'}
                          </span>
                        </button>
                      </form>

                      {/* Community Event Ideas Queue */}
                      <div className="lg:col-span-5 bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                        <div>
                          <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                            Community Event Ideas ({(data.eventIdeas || []).length})
                          </h3>
                          <p className="text-xs text-[#5E514C]">
                            Accept any member event suggestion to load it into the publisher with editable adjustments.
                          </p>
                        </div>

                        {(data.eventIdeas || []).length === 0 ? (
                          <p className="text-xs text-[#5E514C]">
                            No Community Event Ideas submitted yet.
                          </p>
                        ) : (
                          <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1">
                            {(data.eventIdeas || []).map((idea) => (
                              <div
                                key={idea.id}
                                className="p-3.5 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-2 text-xs"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <p className="font-semibold text-[#1D1716]">{idea.title}</p>
                                    <p className="text-[11px] text-[#5E514C]">
                                      From <strong>{idea.authorName}</strong>
                                      {idea.authorEmail ? (
                                        <>
                                          {' '}
                                          (
                                          <a
                                            href={`mailto:${idea.authorEmail}`}
                                            className="font-mono text-[#801824] underline underline-offset-2"
                                          >
                                            {idea.authorEmail}
                                          </a>
                                          )
                                        </>
                                      ) : null}{' '}
                                      · <span className="uppercase font-mono">{idea.status}</span>
                                    </p>
                                  </div>
                                </div>
                                <p className="text-[#1D1716] leading-relaxed">{idea.details}</p>
                                <div className="flex flex-wrap items-center gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => prefillEventFromIdea(idea)}
                                    className="px-3 py-1.5 bg-[#801824] text-white rounded-lg font-semibold hover:bg-[#63111B]"
                                  >
                                    Accept &amp; Adjust as Event
                                  </button>
                                  {idea.status !== 'adopted' && (
                                    <button
                                      type="button"
                                      onClick={() => void handleSuggestionStatus(idea.id, 'archived')}
                                      className="px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg text-[#5E514C] font-semibold hover:text-[#1D1716]"
                                    >
                                      Archive
                                    </button>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Published Events Manager */}
                    <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                      <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                        Live Events &amp; Competitions ({(data.events || []).length})
                      </h3>
                      {(data.events || []).length === 0 ? (
                        <p className="text-xs text-[#5E514C]">
                          No events published yet. Create one above!
                        </p>
                      ) : (
                        <div className="divide-y divide-[#EBD8CE]">
                          {(data.events || []).map((evt) => (
                            <div
                              key={evt.id}
                              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                            >
                              <div className="space-y-0.5">
                                <p className="font-semibold text-sm text-[#1D1716]">
                                  {evt.title}{' '}
                                  <span className="font-mono text-[11px] text-[#801824]">
                                    ({evt.eventType || 'Social Event'} ·{' '}
                                    {evt.status === 'coming_soon' ? 'Coming Soon' : evt.eventDateTime?.slice(0, 16).replace('T', ' ')})
                                  </span>
                                </p>
                                <p className="text-[#5E514C]">
                                  {evt.location} · {evt.description}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={actionBusyId === `blast_${evt.id}`}
                                  onClick={() => void handleOfficerEmailVolunteers(evt)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#FFF0E7] border border-[#F7B99B] text-[#801824] rounded-lg font-semibold hover:bg-[#FFE5D6]"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                  <span>
                                    {actionBusyId === `blast_${evt.id}`
                                      ? 'Sending...'
                                      : 'Email Volunteers'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => loadExistingEventIntoForm(evt)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg font-semibold hover:bg-[#FDF2EC]"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-[#801824]" />
                                  <span>Edit</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={actionBusyId === `del_${evt.id}`}
                                  onClick={() => void handleOfficerDeleteEvent(evt.id, evt.title)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-[#801824] rounded-lg font-semibold hover:bg-[#FFF0E7]"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Delete</span>
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB: AUTOMATED EMAILS & SELF TEST RUN (ALL OFFICERS — HIDDEN FROM PUBLIC) */}
                {activeTab === 'emails' && (
                  <div className="space-y-6">
                    <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-5">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                        <div className="space-y-1 max-w-2xl">
                          <p className="text-[11px] font-semibold uppercase tracking-widest text-[#801824]">
                            Officer-Only Email Controls (Never Visible to Public)
                          </p>
                          <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                            Automated Emails &amp; Test Run to Yourself
                          </h3>
                          <p className="text-xs text-[#5E514C] leading-relaxed">
                            Preview all {EMAIL_TEMPLATE_CATALOG.length} automated email templates or send a live test run directly to your own email address to verify delivery and formatting.
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            data-testid="send-test-run-self-btn"
                            disabled={testBusy}
                            onClick={() => void handleSendTestRunToSelf('full_test_run')}
                            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>
                              {testBusy
                                ? 'Sending Test Run...'
                                : `Send Test Run to Myself (${currentUser?.email})`}
                            </span>
                          </button>

                          {onOpenEmailExplorer && (
                            <button
                              type="button"
                              data-testid="officer-open-email-explorer-btn"
                              onClick={onOpenEmailExplorer}
                              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFF9F6] border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7]"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              <span>
                                Preview All {EMAIL_TEMPLATE_CATALOG.length} Automated Emails &amp; Variables &rarr;
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label htmlFor="self-test-template" className="block font-semibold text-[#1D1716] mb-1">
                              Email Template to Test
                            </label>
                            <select
                              id="self-test-template"
                              value={testTemplateType}
                              onChange={(e) =>
                                setTestTemplateType(e.target.value as FounderTestEmailTemplateType)
                              }
                              className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                            >
                              <option value="full_test_run">Full System Automated Test Run (Recommended)</option>
                              <option value="welcome_certificate_preview">Welcome Email + PDF Certificate (Official Original)</option>
                              <option value="event_opportunity_preview">New Event Opportunity Volunteer Invite</option>
                              <option value="signup_preview">Volunteer &amp; Research Sign-Up Alert</option>
                              <option value="approval_preview">Approved Hours Email</option>
                              <option value="denial_preview">Personalized Denial &amp; Feedback Email</option>
                              <option value="biweekly_preview">Biweekly Opportunity Digest</option>
                              <option value="event_blast_preview">Monday/Thursday Event Countdown Blast</option>
                              <option value="custom">Custom Test Subject &amp; Body</option>
                            </select>
                          </div>

                          <div>
                            <label htmlFor="self-test-email" className="block font-semibold text-[#1D1716] mb-1">
                              Send Test To (Defaults to Your Email)
                            </label>
                            <input
                              id="self-test-email"
                              type="email"
                              value={testRecipient}
                              onChange={(e) => setTestRecipient(e.target.value)}
                              placeholder={currentUser?.email || 'officer@example.com'}
                              className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          </div>

                          <div className="flex items-end">
                            <button
                              type="button"
                              disabled={testBusy}
                              onClick={() => void handleSendTestRunToSelf()}
                              className="w-full py-2 px-4 bg-[#1D1716] text-white font-semibold rounded-lg hover:bg-[#362C2A] disabled:opacity-60"
                            >
                              {testBusy ? 'Running Test...' : 'Send Selected Template Test'}
                            </button>
                          </div>
                        </div>

                        {testTemplateType === 'custom' && (
                          <div className="grid grid-cols-1 gap-2 pt-2 border-t border-[#EBD8CE]">
                            <input
                              type="text"
                              value={testCustomSubject}
                              onChange={(e) => setTestCustomSubject(e.target.value)}
                              placeholder="Custom subject..."
                              className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                            />
                            <textarea
                              rows={3}
                              value={testCustomBody}
                              onChange={(e) => setTestCustomBody(e.target.value)}
                              placeholder="Custom body text..."
                              className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                        )}
                      </div>

                      {testResult && (
                        <div className="p-4 rounded-xl bg-white border border-[#EBD8CE] space-y-3 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className="font-semibold text-[#1D1716]">
                              Test Run Result for {testResult.recipientEmail}:{' '}
                              <span className={testResult.emailed ? 'text-[#14532D]' : 'text-[#801824]'}>
                                {testResult.emailed ? 'Delivered via SMTP' : 'Rendered Preview (SMTP Not Configured on Host)'}
                              </span>
                            </p>
                            {typeof testResult.volunteerRecipientCount === 'number' && (
                              <span className="font-mono text-[11px] text-[#5E514C]">
                                Opted-in Volunteer List: {testResult.volunteerRecipientCount} recipients
                              </span>
                            )}
                          </div>
                          {testResult.reason && (
                            <p className="text-[#801824]">{testResult.reason}</p>
                          )}
                          <p>
                            <strong>Subject:</strong> {testResult.previewSubject}
                          </p>
                          {testResult.previewHtml ? (
                            <iframe
                              title="Officer Test Email HTML Preview"
                              sandbox=""
                              srcDoc={testResult.previewHtml}
                              className="w-full h-[300px] bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          ) : (
                            <pre className="p-3 rounded-lg bg-[#FFF9F6] border border-[#EBD8CE] whitespace-pre-wrap font-sans text-[#1D1716] max-h-60 overflow-y-auto">
                              {testResult.previewText}
                            </pre>
                          )}
                          {testResult.attachedPdfFilename &&
                            testResult.attachedPdfBase64 && (
                              <PdfAttachmentPreview
                                filename={testResult.attachedPdfFilename}
                                base64={testResult.attachedPdfBase64}
                              />
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB: EVENT ATTENDANCE & RSVPS */}
                {activeTab === 'attendance' && data.capabilities.canManageEventAttendance && (
                  <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                      Social Event &amp; Competition RSVPs (One-Click Email Confirmations)
                    </h3>
                    {data.eventRsvps.length === 0 ? (
                      <p className="text-xs text-[#5E514C]">No event RSVPs submitted yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#EBD8CE] bg-[#FFF9F6] text-[#5E514C] uppercase">
                              <th className="py-2.5 px-3">Member</th>
                              <th className="py-2.5 px-3">Event</th>
                              <th className="py-2.5 px-3">RSVP Status</th>
                              <th className="py-2.5 px-3 text-right">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBD8CE]">
                            {data.eventRsvps.map((rsvp) => (
                              <tr key={rsvp.id}>
                                <td className="py-2.5 px-3">
                                  <p className="font-semibold text-[#1D1716]">{rsvp.memberName}</p>
                                  <p className="text-[#5E514C]">{rsvp.memberEmail}</p>
                                </td>
                                <td className="py-2.5 px-3">
                                  <p className="font-medium text-[#1D1716]">{rsvp.eventTitle}</p>
                                  <p className="text-[#5E514C]">{rsvp.eventType}</p>
                                </td>
                                <td className="py-2.5 px-3 font-mono font-semibold uppercase">
                                  {rsvp.status.replace('_', ' ')}
                                </td>
                                <td className="py-2.5 px-3 text-right space-x-1.5 whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => void handleAttendanceUpdate(rsvp.id, 'confirmed')}
                                    className="px-2.5 py-1 bg-white border border-[#EBD8CE] rounded font-semibold hover:bg-[#FDF2EC]"
                                  >
                                    Confirm
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleAttendanceUpdate(rsvp.id, 'attended')}
                                    className="px-2.5 py-1 bg-[#14532D] text-white rounded font-semibold"
                                  >
                                    Check In Attended
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: MEMBER EMAILS & OUTREACH DIRECTORY (Restricted from non-exec VP) */}
                {activeTab === 'directory' && (data.capabilities.canViewMemberDirectory ?? true) && (
                  <div
                    data-testid="officer-member-emails-directory"
                    className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div>
                        <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716]">
                          Member Emails &amp; Outreach Directory ({allContacts.length})
                        </h3>
                        <p className="text-xs text-[#5E514C]">
                          Every member, volunteer, suggestion author, and event RSVP email on file so officers always know who to reach out to.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCopyText(
                              filteredDirectoryContacts.map((c) => c.email).join(', '),
                              `Copied ${filteredDirectoryContacts.length} member email(s) to clipboard!`
                            )
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                        >
                          <Copy className="w-3.5 h-3.5 text-[#801824]" />
                          <span>Copy Emails ({filteredDirectoryContacts.length})</span>
                        </button>
                        <button
                          type="button"
                          onClick={handleExportContactsCsv}
                          className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Export CSV</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="relative flex-1 max-w-md">
                        <Search className="w-3.5 h-3.5 text-[#5E514C] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={directorySearch}
                          onChange={(e) => setDirectorySearch(e.target.value)}
                          placeholder="Search by name, email, location, track, or source..."
                          className="w-full pl-8 pr-3 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                        />
                      </div>
                      <span className="text-[11px] font-mono text-[#5E514C]">
                        Showing {filteredDirectoryContacts.length} of {allContacts.length}
                      </span>
                    </div>

                    {filteredDirectoryContacts.length === 0 ? (
                      <p className="text-xs text-[#5E514C]">No matching member emails found.</p>
                    ) : (
                      <div className="overflow-x-auto max-h-96 border border-[#EBD8CE] rounded-xl">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead className="sticky top-0 bg-[#FFF9F6] border-b border-[#EBD8CE] text-[11px] uppercase text-[#5E514C]">
                            <tr>
                              <th className="py-2.5 px-3">Name</th>
                              <th className="py-2.5 px-3">Email</th>
                              <th className="py-2.5 px-3">Location &amp; Track</th>
                              <th className="py-2.5 px-3">Source</th>
                              <th className="py-2.5 px-3">Joined</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#EBD8CE]">
                            {filteredDirectoryContacts.map((contact) => (
                              <tr key={`${contact.id}-${contact.email}`} className="hover:bg-[#FFF9F6]/60">
                                <td className="py-2.5 px-3 font-semibold text-[#1D1716]">
                                  {contact.displayName}
                                  {contact.role !== 'member' && (
                                    <span className="ml-1.5 text-[10px] font-mono text-[#801824]">
                                      ({getOfficerRoleDisplayLabel(contact.role)})
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="inline-flex items-center gap-1.5">
                                    <a
                                      href={`mailto:${contact.email}`}
                                      className="font-mono text-[#801824] underline underline-offset-2"
                                    >
                                      {contact.email}
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        void handleCopyText(contact.email, `Copied ${contact.email}`)
                                      }
                                      title="Copy email"
                                      className="p-0.5 text-[#5E514C] hover:text-[#801824]"
                                    >
                                      <Copy className="w-3 h-3" aria-hidden="true" />
                                    </button>
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 text-[11px] text-[#5E514C]">
                                  {contact.location || 'Not listed'}
                                  {contact.track ? ` · ${contact.track}` : ''}
                                </td>
                                <td className="py-2.5 px-3 text-[11px] text-[#5E514C]">
                                  {formatSignupSourceLabel(contact.signupSource)}
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] text-[#5E514C] whitespace-nowrap">
                                  {contact.createdAtIso ? formatJoinDateLabel(contact.createdAtIso) : 'Pre-Loaded'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: AUDIT LOG (All Officers) */}
                {activeTab === 'audit' && (
                  <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-4">
                    <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                      Officer Decision &amp; Approval Audit Log
                    </h3>
                    {data.auditLogs.length === 0 ? (
                      <p className="text-xs text-[#5E514C]">
                        Officer approvals, denials, publications, and RSVP confirmations will appear here automatically.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#EBD8CE]">
                        {data.auditLogs.map((log) => (
                          <div key={log.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div className="space-y-0.5">
                              <p className="font-semibold text-[#1D1716]">
                                {log.officerName}{' '}
                                <span className="font-mono text-[11px] text-[#801824]">
                                  ({getOfficerRoleDisplayLabel(log.officerRole)})
                                </span>{' '}
                                &middot; {log.action.replace(/_/g, ' ')}
                              </p>
                              <p className="text-[#5E514C]">{log.summary || log.targetTitle}</p>
                            </div>
                            <span className="font-mono text-[11px] text-[#5E514C] whitespace-nowrap">
                              {log.createdAtIso.slice(0, 16).replace('T', ' ')} ·{' '}
                              {log.source === 'email_one_click' ? 'Email 1-Click' : 'Officer Portal'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* TAB: EXECUTIVE ADMIN (Pari & Kaushik Desai — Executive Board Director / Legal Spokesman) */}
                {activeTab === 'executive' && data.capabilities.canAccessExecutiveAdmin && (
                  <div className="space-y-6">
                    {/* Visitor, Lifetime & Anonymous Retention Stats */}
                    {data.analytics && (
                      <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-5">
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                          <div>
                            <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                              Visitor Traffic, Retention &amp; Lifetime Analytics
                            </h3>
                            <p className="text-xs text-[#5E514C]">
                              Tracks all-time lifetime totals and 14-day retention across non-signed-in visitors and signed-in members
                              {data.analytics.trackingSinceIso
                                ? ` · Tracking since ${data.analytics.trackingSinceIso} (${data.analytics.totalDaysTracked} active days)`
                                : ''}
                              .
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <div
                              role="group"
                              aria-label="Analytics timeframe"
                              className="inline-flex rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] p-0.5 text-xs"
                            >
                              <button
                                type="button"
                                onClick={() => setAnalyticsScope('lifetime')}
                                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                                  analyticsScope === 'lifetime'
                                    ? 'bg-[#801824] text-white'
                                    : 'text-[#5E514C] hover:text-[#1D1716]'
                                }`}
                              >
                                Lifetime All-Time
                              </button>
                              <button
                                type="button"
                                onClick={() => setAnalyticsScope('14d')}
                                className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                                  analyticsScope === '14d'
                                    ? 'bg-[#801824] text-white'
                                    : 'text-[#5E514C] hover:text-[#1D1716]'
                                }`}
                              >
                                Last 14 Days
                              </button>
                            </div>
                            <button
                              type="button"
                              disabled={actionBusyId === 'send_biweekly'}
                              onClick={() => void handleSendBiweeklyNow()}
                              className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] shrink-0"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>
                                {actionBusyId === 'send_biweekly'
                                  ? 'Sending Biweekly Report...'
                                  : 'Send Biweekly Report to Exec Board & President'}
                              </span>
                            </button>
                          </div>
                        </div>

                        {analyticsScope === 'lifetime' ? (
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                                Lifetime Page Views
                              </p>
                              <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                                {data.analytics.totalPageViews.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                {data.analytics.last14DaysPageViews.toLocaleString()} in last 14 days
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                                Lifetime Unique Visitors
                              </p>
                              <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                                {data.analytics.totalUniqueVisitors.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                {data.analytics.anonymousUniqueVisitors} guests · {data.analytics.signedInUniqueVisitors} signed-in
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#B83260]">
                                Lifetime Return Rate
                              </p>
                              <p className="font-mono text-2xl font-semibold text-[#C93262] mt-1 tabular-nums">
                                {data.analytics.lifetimeReturnRatePercent}%
                              </p>
                              <p className="text-[11px] text-[#6E4452]">
                                {data.analytics.returningVisitorsTotal} returning · {data.analytics.averageVisitsPerVisitor} avg visits
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">
                                Guest vs Signed-In Retention
                              </p>
                              <p className="font-mono text-2xl font-semibold text-[#14532D] mt-1 tabular-nums">
                                {data.analytics.anonymousReturnRatePercent}% / {data.analytics.signedInReturnRatePercent}%
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                Non-signed-in vs signed-in return rate
                              </p>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">Total Views (14d)</p>
                              <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                                {data.analytics.last14DaysPageViews.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                {data.analytics.totalPageViews.toLocaleString()} lifetime total
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">Active Visitors (14d)</p>
                              <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                                {data.analytics.activeLast14Days.toLocaleString()}
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                {data.analytics.activeLast7Days} active in last 7 days
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#B83260]">Non-Signed-In Retention</p>
                              <p className="font-mono text-2xl font-semibold text-[#C93262] mt-1 tabular-nums">
                                {data.analytics.anonymousReturnRatePercent}%
                              </p>
                              <p className="text-[11px] text-[#6E4452]">
                                {data.analytics.returningAnonymousVisitors} of {data.analytics.anonymousUniqueVisitors} returned
                              </p>
                            </div>
                            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                              <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">Signed-In Retention</p>
                              <p className="font-mono text-2xl font-semibold text-[#14532D] mt-1 tabular-nums">
                                {data.analytics.signedInReturnRatePercent}%
                              </p>
                              <p className="text-[11px] text-[#5E514C]">
                                {data.analytics.signedInUniqueVisitors} active signed-in accounts
                              </p>
                            </div>
                          </div>
                        )}

                        {/* Frequency Breakdown + Lifetime/14d Trend Bars */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                          <div className="lg:col-span-4 space-y-3">
                            <div className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2 text-xs">
                              <p className="font-semibold text-[#1D1716]">Visitor Depth Breakdown (All-Time)</p>
                              <p className="flex justify-between">
                                <span>1 Visit (New Browsers):</span>
                                <strong className="font-mono">{data.analytics.multiSessionBreakdown.singleVisit}</strong>
                              </p>
                              <p className="flex justify-between">
                                <span>2–3 Repeat Visits:</span>
                                <strong className="font-mono text-[#801824]">
                                  {data.analytics.multiSessionBreakdown.twoToThreeVisits}
                                </strong>
                              </p>
                              <p className="flex justify-between">
                                <span>4+ Loyal Returning Visits:</span>
                                <strong className="font-mono text-[#14532D]">
                                  {data.analytics.multiSessionBreakdown.fourPlusVisits}
                                </strong>
                              </p>
                            </div>

                            {analyticsScope === 'lifetime' && (
                              <div className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2 text-xs">
                                <p className="font-semibold text-[#1D1716]">Lifetime Organization Totals</p>
                                <p className="flex justify-between">
                                  <span>Total Community Members:</span>
                                  <strong className="font-mono">
                                    {(
                                      BASELINE_MEMBER_COUNT +
                                      (data.newMembersJoined?.length ||
                                        accountsData?.summary.volunteerSignupCount ||
                                        0)
                                    ).toLocaleString()}
                                  </strong>
                                </p>
                                <p className="flex justify-between">
                                  <span>New Members Joined (Post-Roster):</span>
                                  <strong className="font-mono text-[#14532D]">
                                    {(data.newMembersJoined?.length ?? 0).toLocaleString()}
                                  </strong>
                                </p>
                                <p className="flex justify-between">
                                  <span>Lifetime Hours Logged:</span>
                                  <strong className="font-mono text-[#801824]">
                                    {roundHours(
                                      BASELINE_HOURS_LOGGED +
                                        data.submissions
                                          .filter((s) => s.status === 'verified')
                                          .reduce((acc, s) => acc + s.hours, 0)
                                    ).toLocaleString()}{' '}
                                    hrs
                                  </strong>
                                </p>
                                <p className="flex justify-between">
                                  <span>Published Works / Fun Facts:</span>
                                  <strong className="font-mono">
                                    {data.publishedWorks.length} / {(data.funFacts.length + FUN_FACT_BANK_SIZE).toLocaleString()}
                                  </strong>
                                </p>
                                <p className="flex justify-between">
                                  <span>Total RSVPs (Confirmed):</span>
                                  <strong className="font-mono text-[#14532D]">
                                    {data.eventRsvps.length} (
                                    {
                                      data.eventRsvps.filter(
                                        (r) => r.status === 'confirmed' || r.status === 'attended'
                                      ).length
                                    }
                                    )
                                  </strong>
                                </p>
                              </div>
                            )}
                          </div>

                          {analyticsScope === 'lifetime' ? (
                            <MonthlyTrafficForecastChart
                              analytics={data.analytics}
                              isLiveConnected={liveAnalyticsConnected}
                              lastUpdatedLabel={liveAnalyticsUpdatedAt}
                              isRefreshing={liveAnalyticsRefreshing}
                              onRefreshLive={() => void handleRefreshLiveAnalytics()}
                            />
                          ) : (
                            <div className="lg:col-span-8 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2 flex flex-col justify-between">
                              <p className="text-xs font-semibold text-[#1D1716]">
                                14-Day Daily Views &amp; Anonymous Visitors Trend
                              </p>
                              <div className="flex items-end gap-1.5 h-36 pt-3">
                                {(() => {
                                  const maxViews = Math.max(
                                    1,
                                    ...data.analytics.dailyTrend.map((d) => d.views)
                                  );
                                  return data.analytics.dailyTrend.map((pt) => {
                                    const hPct = Math.max(6, Math.round((pt.views / maxViews) * 100));
                                    return (
                                      <div key={pt.date} className="flex-1 flex flex-col items-center gap-1 min-w-0">
                                        <span className="text-[9px] font-mono text-[#5E514C]">{pt.views}</span>
                                        <div
                                          title={`${pt.date}: ${pt.views} views (${pt.anonymousVisitors} non-signed-in, ${pt.signedInVisitors} signed-in)`}
                                          className="w-full bg-[#C93262]/85 rounded-t"
                                          style={{ height: `${hPct}%` }}
                                        />
                                        <span className="text-[9px] font-mono text-[#5E514C] truncate w-full text-center">
                                          {pt.date.slice(5)}
                                        </span>
                                      </div>
                                    );
                                  });
                                })()}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Executive Admin: Google Form Sign-Up Sync (Past & Live Responses · Chromebook Bypass) */}
                    {(() => {
                      const usCount = formResponses.filter((r) => r.locationScope === 'us').length;
                      const intlCount = formResponses.filter((r) => r.locationScope === 'international').length;
                      const accountsReadyCount = formResponses.filter((r) => r.accountCreatedOrLinked).length;
                      const distinctFormActivities = Array.from(
                        new Set(formResponses.flatMap((r) => r.selectedActivities || []).filter(Boolean))
                      ).sort((a, b) => a.localeCompare(b));
                      const filteredFormRows = filterGoogleFormResponses(formResponses, {
                        scope: formScopeFilter,
                        activity: formActivityFilter,
                        search: formSearchQuery,
                      });
                      const webhookEndpoint =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}/api/webhooks/google-form`
                          : 'https://YOUR-SITE-URL/api/webhooks/google-form';
                      const appsScriptSnippet = [
                        'function onFormSubmit(e) {',
                        '  var response = e.response;',
                        '  var itemResponses = response.getItemResponses();',
                        '  var answers = {};',
                        '  for (var i = 0; i < itemResponses.length; i++) {',
                        '    var item = itemResponses[i].getItem().getTitle();',
                        '    var val = itemResponses[i].getResponse();',
                        '    answers[item] = Array.isArray(val) ? val.join(", ") : String(val || "");',
                        '  }',
                        '  UrlFetchApp.fetch(' + JSON.stringify(webhookEndpoint) + ', {',
                        '    method: "post",',
                        '    contentType: "application/json",',
                        '    headers: { "X-Webhook-Secret": "YOUR_GOOGLE_FORM_WEBHOOK_SECRET" },',
                        '    payload: JSON.stringify({',
                        '      formId: e.source.getId(),',
                        '      responseId: response.getId(),',
                        '      respondentEmail: response.getRespondentEmail(),',
                        '      submittedAtIso: response.getTimestamp().toISOString(),',
                        '      answers: answers',
                        '    }),',
                        '    muteHttpExceptions: true',
                        '  });',
                        '}',
                      ].join('\n');

                      return (
                        <div
                          data-testid="executive-google-form-sync"
                          className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-4"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                            <div>
                              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#801824]">
                                <FileSpreadsheet className="w-4 h-4" />
                                <span>Google Form Sync · Chromebook Sign-Up Bridge</span>
                              </div>
                              <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716] mt-1">
                                Official Google Form Responses &amp; Auto Member Accounts
                              </h3>
                              <p className="text-xs text-[#5E514C]">
                                Review all past and incoming Google Form responses, filter by United States vs Outside the U.S., and ensure every respondent automatically gets an active account on this website.
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <a
                                href={formUrlInput || DEFAULT_GOOGLE_FORM_VIEW_URL}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[#801824]" />
                                <span>Open Form</span>
                              </a>
                              <button
                                type="button"
                                disabled={formSyncBusy}
                                onClick={() => void handleRefreshGoogleFormResponses()}
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC] disabled:opacity-60"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 text-[#801824] ${formSyncBusy ? 'animate-spin' : ''}`} />
                                <span>Refresh Saved</span>
                              </button>
                              <button
                                type="button"
                                disabled={formSyncBusy}
                                onClick={() => void handleSyncGoogleFormOAuth()}
                                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                              >
                                <Globe className="w-3.5 h-3.5" />
                                <span>
                                  {formSyncBusy
                                    ? 'Syncing Google Form...'
                                    : 'Connect Google & Sync All Past + New'}
                                </span>
                              </button>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                            <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                              <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Total Synced Responses</p>
                              <p className="font-mono text-lg font-semibold text-[#1D1716] mt-0.5 tabular-nums">
                                {formResponses.length}
                              </p>
                            </div>
                            <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                              <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">United States</p>
                              <p className="font-mono text-lg font-semibold text-[#801824] mt-0.5 tabular-nums">
                                {usCount}
                              </p>
                            </div>
                            <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                              <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Outside the U.S.</p>
                              <p className="font-mono text-lg font-semibold text-[#C93262] mt-0.5 tabular-nums">
                                {intlCount}
                              </p>
                            </div>
                            <div className="p-3 rounded-xl bg-[#14532D]/8 border border-[#14532D]/20">
                              <p className="text-[10px] uppercase tracking-wider text-[#14532D]">Website Accounts Created</p>
                              <p className="font-mono text-lg font-semibold text-[#14532D] mt-0.5 tabular-nums">
                                {accountsReadyCount}
                              </p>
                            </div>
                          </div>

                          <div className="flex flex-col md:flex-row gap-2 items-stretch md:items-center">
                            <input
                              type="text"
                              value={formUrlInput}
                              onChange={(e) => setFormUrlInput(e.target.value)}
                              placeholder="Google Form URL or Form ID"
                              className="flex-1 px-3 py-2 text-xs font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setShowCsvBackup((prev) => !prev)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                              >
                                <Upload className="w-3.5 h-3.5 text-[#801824]" />
                                <span>{showCsvBackup ? 'Hide CSV Backup' : 'Import CSV Backup'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setShowWebhookHelp((prev) => !prev)}
                                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-[#801824]" />
                                <span>{showWebhookHelp ? 'Hide Live Auto-Sync Setup' : 'Live Auto-Sync Apps Script'}</span>
                              </button>
                            </div>
                          </div>

                          {formStatus?.lastSyncedAtIso && (
                            <p className="text-[11px] text-[#5E514C]">
                              Last synced: <strong className="text-[#1D1716]">{formatJoinDateLabel(formStatus.lastSyncedAtIso)}</strong>
                              {formStatus.formTitle ? ` · ${formStatus.formTitle}` : ''}
                            </p>
                          )}

                          {showCsvBackup && (
                            <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3 text-xs">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <p className="font-semibold text-[#1D1716]">
                                  Paste or Upload Exported Google Form / Google Sheets CSV
                                </p>
                                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg font-semibold text-[#801824] cursor-pointer hover:bg-[#FDF2EC]">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>Upload .csv File</span>
                                  <input
                                    type="file"
                                    accept=".csv,text/csv"
                                    onChange={(e) => void handleUploadGoogleFormCsvFile(e)}
                                    className="sr-only"
                                  />
                                </label>
                              </div>
                              <textarea
                                rows={4}
                                value={csvPasteDraft}
                                onChange={(e) => setCsvPasteDraft(e.target.value)}
                                placeholder={'Timestamp,Full Name,Email Address,United States or Outside the U.S.?,City,State / Province,Country,Activities\n2026-04-01,Jane Doe,jane@example.com,United States,Dallas,TX,United States,Digital Graphic Design'}
                                className="w-full px-3 py-2 font-mono text-[11px] bg-white border border-[#EBD8CE] rounded-lg"
                              />
                              <button
                                type="button"
                                disabled={formSyncBusy}
                                onClick={() => void handleImportGoogleFormCsv()}
                                className="px-4 py-2 bg-[#801824] text-white font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                              >
                                Import Past CSV Responses &amp; Create Accounts
                              </button>
                            </div>
                          )}

                          {showWebhookHelp && (
                            <div className="p-4 rounded-xl bg-[#FFF5F8] border border-[#F5C6D6] space-y-2.5 text-xs">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="font-semibold text-[#801824]">
                                  Real-Time New Submission Auto-Sync (Google Apps Script Trigger)
                                </p>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleCopyText(
                                      appsScriptSnippet,
                                      'Copied Google Apps Script trigger to clipboard!'
                                    )
                                  }
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg font-semibold text-[#1D1716] hover:bg-[#FDF2EC]"
                                >
                                  <Copy className="w-3.5 h-3.5 text-[#801824]" />
                                  <span>Copy Apps Script</span>
                                </button>
                              </div>
                              <p className="text-[11px] text-[#5E514C]">
                                In your Google Form menu (&hellip; &rarr; <strong>Script editor</strong>), paste this function, replace <code className="font-mono">YOUR_GOOGLE_FORM_WEBHOOK_SECRET</code> with your server <code className="font-mono">GOOGLE_FORM_WEBHOOK_SECRET</code>, and add an <strong>On form submit</strong> trigger so new Chromebook submissions arrive immediately and create member accounts automatically.
                              </p>
                              <pre className="p-3 rounded-lg bg-white border border-[#EBD8CE] text-[10px] font-mono overflow-x-auto text-[#1D1716]">
                                {appsScriptSnippet}
                              </pre>
                            </div>
                          )}

                          {/* Filter Controls for Synced Google Form Responses */}
                          <div className="flex flex-col lg:flex-row gap-2.5 items-stretch lg:items-center justify-between pt-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <div
                                role="group"
                                aria-label="Filter Google Form responses by region"
                                className="inline-flex rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] p-0.5 text-xs"
                              >
                                {(
                                  [
                                    ['all', 'All'],
                                    ['us', 'United States'],
                                    ['international', 'Outside the U.S.'],
                                    ['unknown', 'Unspecified'],
                                  ] as const
                                ).map(([val, label]) => (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => setFormScopeFilter(val)}
                                    className={`px-2.5 py-1.5 rounded-md font-semibold transition-colors ${
                                      formScopeFilter === val
                                        ? 'bg-[#801824] text-white'
                                        : 'text-[#5E514C] hover:text-[#1D1716]'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>

                              <select
                                value={formActivityFilter}
                                onChange={(e) => setFormActivityFilter(e.target.value)}
                                aria-label="Filter by activity"
                                className="px-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              >
                                <option value="all">All Activities</option>
                                {distinctFormActivities.map((act) => (
                                  <option key={act} value={act}>
                                    {act}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="relative flex-1 max-w-sm">
                              <Search className="w-3.5 h-3.5 text-[#5E514C] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={formSearchQuery}
                                onChange={(e) => setFormSearchQuery(e.target.value)}
                                placeholder="Filter name, email, city, state, country..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                          </div>

                          {filteredFormRows.length === 0 ? (
                            <p className="text-xs text-[#5E514C] bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4">
                              {formResponses.length === 0
                                ? 'No Google Form responses synced yet. Click "Connect Google & Sync All Past + New" or import a CSV backup to load past & new responses and auto-create website accounts.'
                                : 'No synced Google Form responses match your current filter.'}
                            </p>
                          ) : (
                            <div className="overflow-x-auto max-h-80 border border-[#EBD8CE] rounded-xl">
                              <table className="w-full text-left border-collapse text-xs">
                                <thead className="sticky top-0 bg-[#FFF9F6] border-b border-[#EBD8CE] text-[11px] uppercase text-[#5E514C]">
                                  <tr>
                                    <th className="py-2 px-3">Respondent</th>
                                    <th className="py-2 px-3">Region &amp; Location</th>
                                    <th className="py-2 px-3">Activities / Interests</th>
                                    <th className="py-2 px-3">Submitted</th>
                                    <th className="py-2 px-3">Website Account</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[#EBD8CE]">
                                  {filteredFormRows.map((row) => (
                                    <tr key={row.id} className="hover:bg-[#FFF9F6]/60">
                                      <td className="py-2.5 px-3">
                                        <p className="font-semibold text-[#1D1716]">{row.fullName}</p>
                                        <a
                                          href={`mailto:${row.email}`}
                                          className="font-mono text-[11px] text-[#801824] underline underline-offset-2"
                                        >
                                          {row.email}
                                        </a>
                                      </td>
                                      <td className="py-2.5 px-3">
                                        <span
                                          className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold mb-1 ${
                                            row.locationScope === 'us'
                                              ? 'bg-[#801824]/10 text-[#801824]'
                                              : row.locationScope === 'international'
                                                ? 'bg-[#C93262]/15 text-[#9E1C46]'
                                                : 'bg-[#FFF9F6] text-[#5E514C]'
                                          }`}
                                        >
                                          {row.locationScope === 'us'
                                            ? 'United States'
                                            : row.locationScope === 'international'
                                              ? 'Outside the U.S.'
                                              : 'Unspecified'}
                                        </span>
                                        <p className="text-[11px] text-[#5E514C]">
                                          {row.location || [row.city, row.state, row.country].filter(Boolean).join(', ') || 'Not listed'}
                                        </p>
                                      </td>
                                      <td className="py-2.5 px-3 text-[11px] text-[#1D1716]">
                                        {row.selectedActivities.length > 0
                                          ? row.selectedActivities.join(', ')
                                          : 'All / No Preference'}
                                        {row.availability && (
                                          <p className="text-[10px] text-[#5E514C] mt-0.5">{row.availability}</p>
                                        )}
                                      </td>
                                      <td className="py-2.5 px-3 font-mono text-[11px] text-[#5E514C] whitespace-nowrap">
                                        {formatJoinDateLabel(row.submittedAtIso)}
                                      </td>
                                      <td className="py-2.5 px-3 whitespace-nowrap">
                                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#14532D]/10 text-[#14532D] text-[11px] font-semibold">
                                          <CheckCircle2 className="w-3 h-3" />
                                          {row.accountCreatedOrLinked ? 'Website Account Ready' : 'Pending Link'}
                                        </span>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Executive Admin: New Members & Dates Joined */}
                    <div
                      data-testid="executive-new-members-joined"
                      className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#801824]">
                            <Users className="w-4 h-4" />
                            <span>Member Growth · Join Dates</span>
                          </div>
                          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716] mt-1">
                            New Members &amp; Dates Joined
                          </h3>
                          <p className="text-xs text-[#5E514C]">
                            New sign-ups beyond the pre-loaded spreadsheet roster, ordered by most recent join date.
                          </p>
                        </div>
                        <span className="font-mono text-xs font-semibold text-[#14532D] bg-[#14532D]/10 border border-[#14532D]/20 px-3 py-1.5 rounded-lg self-start sm:self-auto">
                          {(data.newMembersJoined?.length ?? 0).toLocaleString()} new member
                          {(data.newMembersJoined?.length ?? 0) === 1 ? '' : 's'} joined
                        </span>
                      </div>

                      <form
                        onSubmit={(e) => void handleRecordNewMemberJoin(e)}
                        className="p-3.5 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-2.5"
                      >
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                          Add / Sync a Member Join Record Across Devices
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                          <input
                            type="email"
                            required
                            value={newMemberEmailInput}
                            onChange={(e) => setNewMemberEmailInput(e.target.value)}
                            placeholder="member@icloud.com"
                            className="px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                          />
                          <input
                            type="text"
                            value={newMemberNameInput}
                            onChange={(e) => setNewMemberNameInput(e.target.value)}
                            placeholder="Full Name (optional)"
                            className="px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                          />
                          <input
                            type="text"
                            value={newMemberLocationInput}
                            onChange={(e) => setNewMemberLocationInput(e.target.value)}
                            placeholder="City, State, Country (optional)"
                            className="px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                          />
                          <input
                            type="date"
                            value={newMemberDateInput}
                            onChange={(e) => setNewMemberDateInput(e.target.value)}
                            className="px-3 py-2 text-xs font-mono bg-white border border-[#EBD8CE] rounded-lg"
                          />
                          <button
                            type="submit"
                            disabled={newMemberBusy}
                            className="px-3.5 py-2 text-xs font-semibold text-white bg-[#801824] rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                          >
                            {newMemberBusy ? 'Syncing...' : 'Sync Member'}
                          </button>
                        </div>
                      </form>

                      {!data.newMembersJoined || data.newMembersJoined.length === 0 ? (
                        <p className="text-xs text-[#5E514C] bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4">
                          No new sign-ups beyond the pre-loaded spreadsheet roster yet. Any new member who registers, submits a volunteer sign-up, or applies to start a chapter will appear here automatically with their exact join date.
                        </p>
                      ) : (
                        <div className="overflow-x-auto max-h-72 border border-[#EBD8CE] rounded-xl">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead className="sticky top-0 bg-[#FFF9F6] border-b border-[#EBD8CE] text-[11px] uppercase text-[#5E514C]">
                              <tr>
                                <th className="py-2 px-3">New Member</th>
                                <th className="py-2 px-3">Date Joined</th>
                                <th className="py-2 px-3">How Joined</th>
                                <th className="py-2 px-3">Location</th>
                                <th className="py-2 px-3 text-right">Action</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#EBD8CE]">
                              {data.newMembersJoined.map((member) => {
                                const resolvedEmail =
                                  member.email ||
                                  allContacts.find(
                                    (c) =>
                                      c.displayName.toLowerCase() ===
                                        member.displayName.toLowerCase() &&
                                      c.email.includes('@')
                                  )?.email ||
                                  '';
                                return (
                                <tr key={member.id} className="hover:bg-[#FFF9F6]/60">
                                  <td className="py-2.5 px-3">
                                    <p className="font-semibold text-[#1D1716]">{member.displayName}</p>
                                    {resolvedEmail ? (
                                      <a
                                        href={`mailto:${resolvedEmail}`}
                                        className="text-[11px] text-[#801824] font-mono underline underline-offset-2"
                                      >
                                        {resolvedEmail}
                                      </a>
                                    ) : (
                                      <p className="text-[11px] text-[#5E514C]">Cloud-synced member (verified)</p>
                                    )}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-[11px] text-[#1D1716] whitespace-nowrap">
                                    {formatJoinDateLabel(member.createdAtIso)}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-[#5E514C]">
                                    {formatSignupSourceLabel(member.signupSource)}
                                  </td>
                                  <td className="py-2.5 px-3 text-[11px] text-[#5E514C]">
                                    {member.location || 'Not listed'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setEditingUser({
                                          id: member.id,
                                          originalEmail: resolvedEmail || member.email || undefined,
                                          email: resolvedEmail || member.email || '',
                                          displayName: member.displayName,
                                          location: member.location || '',
                                          joinedDate: member.createdAtIso
                                            ? member.createdAtIso.slice(0, 10)
                                            : '',
                                          track: member.track,
                                          goalHours: member.goalHours,
                                          roleLabel: formatSignupSourceLabel(member.signupSource),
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

                    {/* Executive Admin: Member Accounts & Sign-In Diagnostic Checker */}
                    <div
                      data-testid="admin-member-accounts-checker"
                      className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-5"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#801824]">
                            <UserCheck className="w-4 h-4" />
                            <span>Member Accounts &amp; Sign-In Diagnostic Checker</span>
                          </div>
                          <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#1D1716] mt-1">
                            Verify Spreadsheet Tab 3 &amp; Member Login Health
                          </h3>
                          <p className="text-xs text-[#5E514C]">
                            Confirm every Tab 3 email and member signup has an active record, test any email address live, or unlock password setup if a member gets stuck.
                          </p>
                        </div>

                        <button
                          type="button"
                          disabled={diagnosticBusy}
                          onClick={() => void handleDiagnosticAction('run_self_test')}
                          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 shrink-0"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>
                            {diagnosticBusy ? 'Running Check...' : 'Run Full Sign-In Self-Test'}
                          </span>
                        </button>
                      </div>

                      {accountsData && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                          <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Total Accounts</p>
                            <p className="font-mono text-lg font-semibold text-[#1D1716] mt-0.5 tabular-nums">
                              {accountsData.summary.totalAccounts}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Tab 3 Emails Seeded</p>
                            <p className="font-mono text-lg font-semibold text-[#1D1716] mt-0.5 tabular-nums">
                              {accountsData.summary.tab3SeededCount}
                            </p>
                          </div>
                          <div
                            className={`p-3 rounded-xl border ${
                              accountsData.summary.missingTab3EmailsCount === 0
                                ? 'bg-[#14532D]/8 border-[#14532D]/25'
                                : 'bg-[#801824]/8 border-[#801824]/30'
                            }`}
                          >
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Missing Tab 3 Emails</p>
                            <p
                              className={`font-mono text-lg font-semibold mt-0.5 tabular-nums ${
                                accountsData.summary.missingTab3EmailsCount === 0
                                  ? 'text-[#14532D]'
                                  : 'text-[#801824]'
                              }`}
                            >
                              {accountsData.summary.missingTab3EmailsCount}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Password Set</p>
                            <p className="font-mono text-lg font-semibold text-[#14532D] mt-0.5 tabular-nums">
                              {accountsData.summary.passwordActivatedCount}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Awaiting Password</p>
                            <p className="font-mono text-lg font-semibold text-[#801824] mt-0.5 tabular-nums">
                              {accountsData.summary.awaitingPasswordSetupCount}
                            </p>
                          </div>
                          <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]">
                            <p className="text-[10px] uppercase tracking-wider text-[#5E514C]">Volunteer Sign-Ups</p>
                            <p className="font-mono text-lg font-semibold text-[#1D1716] mt-0.5 tabular-nums">
                              {accountsData.summary.volunteerSignupCount}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Live Single-Email Diagnostic & Unlock Tool */}
                      <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3">
                        <div className="flex flex-col md:flex-row gap-2.5">
                          <input
                            type="email"
                            value={diagnosticEmail}
                            onChange={(e) => setDiagnosticEmail(e.target.value)}
                            placeholder="Check or repair any member email (e.g. member@example.com)"
                            className="flex-1 px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                          />
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={diagnosticBusy}
                              onClick={() => void handleDiagnosticAction('inspect')}
                              className="px-3 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                            >
                              Check Email Status
                            </button>
                            <button
                              type="button"
                              disabled={diagnosticBusy}
                              onClick={() => void handleDiagnosticAction('ensure_account')}
                              className="px-3 py-2 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90"
                            >
                              Ensure Account Exists
                            </button>
                            <button
                              type="button"
                              disabled={diagnosticBusy}
                              onClick={() => void handleDiagnosticAction('reset_password_access')}
                              className="px-3 py-2 bg-white border border-[#801824] text-[#801824] text-xs font-semibold rounded-lg hover:bg-[#FFF0E7]"
                            >
                              Unlock Password Setup
                            </button>
                          </div>
                        </div>

                        {diagnosticResult && (
                          <div className="p-3 rounded-lg bg-white border border-[#EBD8CE] space-y-2 text-xs">
                            <p className="font-semibold text-[#1D1716]">{diagnosticResult.summary}</p>
                            {diagnosticResult.account && (
                              <p className="text-[#5E514C]">
                                Account: <strong>{diagnosticResult.account.displayName}</strong> ({diagnosticResult.account.email}) · Role: <span className="font-mono">{diagnosticResult.account.role}</span> · Source: {diagnosticResult.account.signupSource} · Password:{' '}
                                <strong>
                                  {diagnosticResult.account.hasPasswordSet
                                    ? 'Set & Ready'
                                    : 'Ready for Password Setup'}
                                </strong>
                              </p>
                            )}
                            {diagnosticResult.selfTestSteps && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                                {diagnosticResult.selfTestSteps.map((step, idx) => (
                                  <div
                                    key={idx}
                                    className={`p-2 rounded border flex items-start gap-2 ${
                                      step.passed
                                        ? 'bg-[#14532D]/8 border-[#14532D]/20 text-[#14532D]'
                                        : 'bg-[#801824]/8 border-[#801824]/25 text-[#801824]'
                                    }`}
                                  >
                                    {step.passed ? (
                                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    ) : (
                                      <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    )}
                                    <div>
                                      <p className="font-semibold">{step.label}</p>
                                      <p className="text-[11px] text-[#5E514C]">{step.detail}</p>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Searchable Accounts List */}
                      {accountsData && (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="relative flex-1 max-w-md">
                              <Search className="w-3.5 h-3.5 text-[#5E514C] absolute left-3 top-1/2 -translate-y-1/2" />
                              <input
                                type="text"
                                value={accountSearch}
                                onChange={(e) => setAccountSearch(e.target.value)}
                                placeholder="Search all accounts by name, email, or location..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                            <span className="text-[11px] text-[#5E514C] font-mono">
                              Showing {accountsData.accounts.length} account(s)
                            </span>
                          </div>

                          <div className="overflow-x-auto max-h-72 border border-[#EBD8CE] rounded-xl">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead className="sticky top-0 bg-[#FFF9F6] border-b border-[#EBD8CE] text-[11px] uppercase text-[#5E514C]">
                                <tr>
                                  <th className="py-2 px-3">Member / Officer</th>
                                  <th className="py-2 px-3">Date Joined</th>
                                  <th className="py-2 px-3">Source &amp; Location</th>
                                  <th className="py-2 px-3">Password Status</th>
                                  <th className="py-2 px-3 text-right">Action</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#EBD8CE]">
                                {accountsData.accounts.map((acc) => (
                                  <tr key={acc.id} className="hover:bg-[#FFF9F6]/60">
                                    <td className="py-2 px-3">
                                      <p className="font-semibold text-[#1D1716]">{acc.displayName}</p>
                                      <a
                                        href={`mailto:${acc.email}`}
                                        className="text-[11px] text-[#801824] font-mono underline underline-offset-2"
                                      >
                                        {acc.email}
                                      </a>
                                    </td>
                                    <td className="py-2 px-3 font-mono text-[11px] text-[#5E514C] whitespace-nowrap">
                                      {acc.preRegistered ? 'Roster Seeded' : formatJoinDateLabel(acc.createdAtIso)}
                                    </td>
                                    <td className="py-2 px-3 text-[11px] text-[#5E514C]">
                                      {formatSignupSourceLabel(acc.signupSource)}
                                      {acc.location ? ` · ${acc.location}` : ''}
                                    </td>
                                    <td className="py-2 px-3">
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold ${
                                          acc.hasPasswordSet
                                            ? 'bg-[#14532D]/10 text-[#14532D]'
                                            : 'bg-[#FFF0E7] text-[#801824]'
                                        }`}
                                      >
                                        <KeyRound className="w-3 h-3" />
                                        {acc.hasPasswordSet ? 'Password Active' : 'Needs Setup'}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center justify-end gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setEditingUser({
                                              id: acc.id,
                                              originalEmail: acc.email,
                                              email: acc.email,
                                              displayName: acc.displayName,
                                              location: acc.location || '',
                                              joinedDate: acc.createdAtIso
                                                ? acc.createdAtIso.slice(0, 10)
                                                : '',
                                              track: acc.track as MemberTrack | undefined,
                                              goalHours: acc.goalHours,
                                              roleLabel: getOfficerRoleDisplayLabel(acc.role),
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-[#EBD8CE] rounded text-[11px] font-semibold text-[#1D1716] hover:bg-[#FFF0E7]"
                                        >
                                          <Pencil className="w-3 h-3 text-[#801824]" />
                                          Edit
                                        </button>
                                        <button
                                          type="button"
                                          disabled={diagnosticBusy}
                                          onClick={() => {
                                            setDiagnosticEmail(acc.email);
                                            void handleDiagnosticAction('reset_password_access', acc.email);
                                          }}
                                          className="px-2.5 py-1 bg-white border border-[#EBD8CE] rounded text-[11px] font-semibold text-[#801824] hover:bg-[#FFF0E7]"
                                        >
                                          Unlock Reset
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Executive Admin: Client-Side Google Gmail Integration (with explicit Confirmation) */}
                    <div
                      data-testid="admin-gmail-sender"
                      className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#801824]">
                            <Mail className="w-4 h-4" />
                            <span>Connected Google Gmail Dispatcher</span>
                          </div>
                          <h3 className="font-serif text-xl font-semibold text-[#1D1716] mt-1">
                            Send Executive Outreach &amp; Reports via Gmail
                          </h3>
                          <p className="text-xs text-[#5E514C]">
                            Connect your Google account in memory (never stored on disk) and confirm every message before sending through Gmail. Note: while Gmail sending is in testing mode, add officer emails as Test Users in Google Cloud Console OAuth consent screen.
                          </p>
                        </div>

                        {!gmailToken ? (
                          <button
                            type="button"
                            disabled={gmailConnecting}
                            onClick={() => void handleConnectGmail()}
                            className="inline-flex items-center gap-2.5 px-4 py-2.5 min-h-[44px] bg-white border border-[#747775]/40 rounded-full shadow-xs text-xs font-medium text-[#1F1F1F] hover:bg-[#F8FAFD] disabled:opacity-60 transition-colors shrink-0"
                          >
                            <svg
                              width="18"
                              height="18"
                              viewBox="0 0 48 48"
                              aria-hidden="true"
                            >
                              <path
                                fill="#EA4335"
                                d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                              />
                              <path
                                fill="#4285F4"
                                d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                              />
                              <path
                                fill="#FBBC05"
                                d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                              />
                              <path
                                fill="#34A853"
                                d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                              />
                            </svg>
                            <span>
                              {gmailConnecting ? 'Connecting Google...' : 'Sign in with Google'}
                            </span>
                          </button>
                        ) : (
                          <div className="flex items-center gap-2 text-xs">
                            <span className="px-3 py-1.5 rounded-lg bg-[#14532D]/10 border border-[#14532D]/25 text-[#14532D] font-semibold">
                              Gmail Connected{gmailConnectedEmail ? ` (${gmailConnectedEmail})` : ''}
                            </span>
                            <button
                              type="button"
                              onClick={handleDisconnectGmail}
                              className="px-3 py-1.5 rounded-lg border border-[#EBD8CE] text-[#5E514C] hover:text-[#1D1716]"
                            >
                              Disconnect
                            </button>
                          </div>
                        )}
                      </div>

                      {gmailToken && (
                        <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label htmlFor="gmail-to" className="block font-semibold text-[#1D1716] mb-1">
                                Recipient Email
                              </label>
                              <input
                                id="gmail-to"
                                type="email"
                                value={gmailTo}
                                onChange={(e) => setGmailTo(e.target.value)}
                                className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                            <div>
                              <label htmlFor="gmail-subject" className="block font-semibold text-[#1D1716] mb-1">
                                Email Subject
                              </label>
                              <input
                                id="gmail-subject"
                                type="text"
                                value={gmailSubject}
                                onChange={(e) => setGmailSubject(e.target.value)}
                                className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                              />
                            </div>
                          </div>
                          <div>
                            <label htmlFor="gmail-body" className="block font-semibold text-[#1D1716] mb-1">
                              Message Body
                            </label>
                            <textarea
                              id="gmail-body"
                              rows={4}
                              value={gmailBody}
                              onChange={(e) => setGmailBody(e.target.value)}
                              className="w-full px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (!data.analytics) return;
                                setGmailTo('nickdesail@gmail.com');
                                setGmailSubject('All Hearts United — Live Executive Metrics Summary');
                                setGmailBody(
                                  [
                                    'All Hearts United for Health — Executive Metrics Snapshot',
                                    '',
                                    `• Lifetime Page Views: ${data.analytics.totalPageViews} (${data.analytics.last14DaysPageViews} in last 14 days)`,
                                    `• Lifetime Unique Visitors: ${data.analytics.totalUniqueVisitors} (${data.analytics.anonymousUniqueVisitors} without signing in)`,
                                    `• Overall Lifetime Return Rate: ${data.analytics.lifetimeReturnRatePercent}% (${data.analytics.averageVisitsPerVisitor} avg visits/visitor)`,
                                    `• Non-Signed-In Retention: ${data.analytics.anonymousReturnRatePercent}%`,
                                    `• Signed-In Retention: ${data.analytics.signedInReturnRatePercent}%`,
                                    `• New Members Joined (Post-Roster): ${data.newMembersJoined?.length ?? 0}`,
                                    `• Seeded Accounts: ${accountsData?.summary.totalAccounts ?? 'N/A'}`,
                                    '',
                                    'Sent from All Hearts United Officer Portal.',
                                  ].join('\n')
                                );
                              }}
                              className="px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg font-semibold text-[#1D1716] hover:bg-[#FDF2EC]"
                            >
                              Prefill Live Retention Summary
                            </button>
                            <button
                              type="button"
                              onClick={() => setShowGmailConfirmModal(true)}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-[#801824] text-white font-semibold rounded-lg hover:bg-[#63111B]"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Review &amp; Send via Gmail</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Officer Email Directory */}
                    <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-[#801824]" />
                        <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                          Officer Email Routing &amp; Permissions Roster
                        </h3>
                      </div>
                      <p className="text-xs text-[#5E514C]">
                        Officers sign in directly with Email + Password using any listed email (no invite code needed). Update comma-separated emails below for automated notifications &amp; access.
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {data.roster.map((entry) => (
                          <div key={entry.id} className="space-y-1">
                            <label className="block text-xs font-semibold text-[#1D1716]">
                              {entry.name} · <span className="text-[#801824]">{getOfficerRoleDisplayLabel(entry.accessRole)}</span>
                            </label>
                            <input
                              type="text"
                              value={rosterDrafts[entry.id] || ''}
                              onChange={(e) =>
                                setRosterDrafts((prev) => ({ ...prev, [entry.id]: e.target.value }))
                              }
                              className="w-full px-3 py-1.5 text-xs font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                            />
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        disabled={actionBusyId === 'save_roster'}
                        onClick={() => void handleSaveRoster()}
                        className="px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                      >
                        Save Officer Email Directory
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
      </div>

      {/* Explicit Confirmation Modal Before Sending Gmail Email */}
      {showGmailConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1716]/65 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg bg-white border border-[#EBD8CE] rounded-2xl shadow-2xl p-6 space-y-4">
            <h3
              id="gmail-confirm-title"
              className="font-serif text-xl font-semibold text-[#1D1716]"
            >
              Confirm Sending Email via Gmail
            </h3>
            <p className="text-xs text-[#5E514C]">
              Are you sure you want to send this email from your connected Google Gmail account? Please review the recipient, subject, and message body below.
            </p>
            <div className="p-3.5 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-2 text-xs">
              <p>
                <strong>To:</strong> {gmailTo}
              </p>
              <p>
                <strong>Subject:</strong> {gmailSubject}
              </p>
              <div className="pt-2 border-t border-[#EBD8CE] whitespace-pre-line text-[#1D1716] max-h-48 overflow-y-auto">
                {gmailBody}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={gmailSending}
                onClick={() => setShowGmailConfirmModal(false)}
                className="px-4 py-2 text-xs font-semibold border border-[#EBD8CE] rounded-lg text-[#5E514C] hover:bg-[#FDF2EC]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={gmailSending}
                onClick={() => void handleConfirmedGmailSend()}
                className="px-4 py-2 text-xs font-semibold bg-[#801824] text-white rounded-lg hover:bg-[#63111B] disabled:opacity-60"
              >
                {gmailSending ? 'Sending...' : 'Confirm & Send Email'}
              </button>
            </div>
          </div>
        </div>
      )}
      <EditUserModal
        isOpen={Boolean(editingUser)}
        initialUser={editingUser}
        onClose={() => setEditingUser(null)}
        onSaved={async (msg) => {
          setStatusMessage(msg);
          await Promise.all([loadPortal(), loadMemberAccounts(accountSearch)]);
          await onCatalogUpdated?.();
        }}
      />
    </section>
  );
};

