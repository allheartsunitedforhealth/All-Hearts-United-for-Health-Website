import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  Clock,
  FileCheck2,
  Lightbulb,
  Lock,
  Mail,
  RefreshCw,
  Send,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type { AppSessionUser, HourLog } from '../types';
import type { AdminTab } from './OrganizerHubModal';
import {
  decideSuggestionViaOfficer,
  fetchOfficerDashboardData,
  type OfficerDashboardPayload,
  promoteFunFactViaOfficer,
  publishWorkViaOfficer,
  sendBiweeklyExecutiveReportNow,
  submitOfficerReviewDecision,
  unpublishWorkViaOfficer,
  updateEventAttendanceViaOfficer,
  updateOfficerRosterViaAdmin,
} from '../services/cardioStore';
import { getOfficerRoleDisplayLabel, isAnyOfficerRole, isWritingOrResearchCategory } from '../utils/rbac';

interface OfficerPortalSectionProps {
  currentUser: AppSessionUser | null;
  onOpenAuthModal: (mode?: 'signup' | 'existing') => void;
  onOpenAdminHub?: (tab?: AdminTab) => void;
  onCatalogUpdated?: () => Promise<void> | void;
}

type OfficerPortalTab =
  | 'research'
  | 'fun_facts'
  | 'volunteer'
  | 'suggestions'
  | 'attendance'
  | 'audit'
  | 'executive';

export const OfficerPortalSection: React.FC<OfficerPortalSectionProps> = ({
  currentUser,
  onOpenAuthModal,
  onOpenAdminHub,
  onCatalogUpdated,
}) => {
  const [data, setData] = useState<OfficerDashboardPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<OfficerPortalTab>('research');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Per-submission denial note overrides
  const [denialReasonDrafts, setDenialReasonDrafts] = useState<Record<string, string>>({});
  // Highlighted submission id from deep email link (?submission=<id>)
  const [highlightedSubId, setHighlightedSubId] = useState<string | null>(null);

  // Fun fact composer
  const [newFactText, setNewFactText] = useState('');
  const [newFactSource, setNewFactSource] = useState('');
  const [newFactCategory, setNewFactCategory] = useState('Cardiovascular Science');

  // Executive admin roster editor
  const [rosterDrafts, setRosterDrafts] = useState<Record<string, string>>({});

  const isOfficer = Boolean(currentUser && isAnyOfficerRole(currentUser.role));

  const loadPortal = useCallback(async () => {
    if (!isOfficer) {
      setData(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const payload = await fetchOfficerDashboardData();
      setData(payload);

      const drafts: Record<string, string> = {};
      for (const entry of payload.roster) {
        drafts[entry.id] = entry.emails.join(', ');
      }
      setRosterDrafts(drafts);

      // Select appropriate default tab for the officer's role
      setActiveTab((prev) => {
        if (prev === 'research' && payload.capabilities.canAccessResearchPublishing) return 'research';
        if (prev === 'volunteer' && payload.capabilities.canReviewVolunteerHours) return 'volunteer';
        if (prev === 'executive' && payload.capabilities.canAccessExecutiveAdmin) return 'executive';
        if (payload.capabilities.canAccessResearchPublishing) return 'research';
        if (payload.capabilities.canReviewVolunteerHours) return 'volunteer';
        return 'audit';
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
      });
      setStatusMessage(
        decision === 'verified'
          ? `Granted +${sub.hours.toFixed(2)} hours for "${sub.opportunityTitle}" and notified ${sub.memberName}.`
          : `Denied "${sub.opportunityTitle}" and emailed feedback to ${sub.memberName}.`
      );
      await loadPortal();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Decision could not be recorded.');
    } finally {
      setActionBusyId(null);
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

  const handlePromoteFunFact = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionBusyId('promote_fact');
    setStatusMessage(null);
    try {
      await promoteFunFactViaOfficer({
        fact: newFactText,
        sourceCitation: newFactSource,
        category: newFactCategory,
      });
      setNewFactText('');
      setNewFactSource('');
      setStatusMessage('Fun fact promoted into the Daily Fun Fact spotlight!');
      await loadPortal();
      await onCatalogUpdated?.();
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Could not add fun fact.');
    } finally {
      setActionBusyId(null);
    }
  };

  const handlePromoteSuggestionAsFact = async (sugId: string, fact: string, citation: string) => {
    setActionBusyId(sugId);
    setStatusMessage(null);
    try {
      await promoteFunFactViaOfficer({
        fact,
        sourceCitation: citation || 'Member Research-Backed Fun Fact',
        category: 'Community Suggestion Spotlight',
        suggestionId: sugId,
      });
      setStatusMessage('Promoted suggested fun fact into the Daily Spotlight!');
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

  const researchSubmissions =
    data?.submissions.filter((s) => isWritingOrResearchCategory(s.category)) || [];
  const generalSubmissions =
    data?.submissions.filter((s) => !isWritingOrResearchCategory(s.category)) || [];
  const funFactSuggestions =
    data?.suggestions.filter((s) => s.category === 'Research-Backed Fun Fact') || [];

  return (
    <section
      id="officer-portal"
      data-testid="officer-portal-section"
      className="scroll-mt-20 py-14 sm:py-20 bg-[#FFF9F6] border-t border-[#EBD8CE]"
    >
      <span id="founder-view" className="sr-only" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-3xl space-y-2">
            <p className="text-xs font-medium uppercase tracking-widest text-[#801824]">
              06. Officer Portal · Role-Based Access Control
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]">
              Officer Review, Publishing &amp; Executive Operations Portal
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Officers must be signed in on the website to approve, deny, publish, or manage records. Every decision is logged with the reviewing officer&apos;s identity and timestamp.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!currentUser ? (
              <button
                type="button"
                onClick={() => onOpenAuthModal('existing')}
                className="px-5 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
              >
                Officer Sign In
              </button>
            ) : isOfficer ? (
              <>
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
              </>
            ) : null}
          </div>
        </div>

        {/* Visitor / Non-Officer Gate */}
        {!isOfficer && (
          <div className="bg-white border border-[#EBD8CE] rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-md bg-[#FFF0E7] border border-[#F7B99B] text-xs font-semibold text-[#801824]">
                <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Authenticated Officer Sign-In Required</span>
              </div>
              <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                {currentUser
                  ? `Signed in as ${currentUser.email} (Standard Member Account)`
                  : 'Sign In to Access Your Officer Responsibilities'}
              </h3>
              <p className="text-sm text-[#5E514C] leading-relaxed">
                Sign in with your designated officer email using <strong>Email + Password</strong> (no invite code needed) or Google to unlock review buttons, publishing tools, and audit logs.
              </p>
              <button
                type="button"
                onClick={() => onOpenAuthModal('existing')}
                className="px-5 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
              >
                {currentUser ? 'Switch to an Officer Account' : 'Officer Sign In (Email & Password)'}
              </button>
            </div>

            <div className="lg:col-span-5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2.5 text-xs">
              <p className="font-semibold text-[#1D1716] uppercase tracking-wider text-[11px]">
                Officer Role Directory
              </p>
              <div className="space-y-2 text-[#5E514C]">
                <p>
                  <strong className="text-[#1D1716]">Nikhil:</strong> Publishing &amp; Research Portal + Fun Fact Suggestion Portal.
                </p>
                <p>
                  <strong className="text-[#1D1716]">Yuvi &amp; Vini:</strong> General Volunteer Hour Requests, Community Suggestions &amp; Event Attendance.
                </p>
                <p>
                  <strong className="text-[#1D1716]">Rithvik &amp; Pari:</strong> Executive Admin — Full Portal Access, Non-Signed-In Visitor Retention, Biweekly Reports &amp; Officer Directory.
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Authenticated Officer Dashboard */}
        {isOfficer && (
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
                          {researchSubmissions.map((sub) => (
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
                                      {sub.category} · {sub.hours.toFixed(2)} hrs
                                    </span>
                                    {sub.competitionTitle && (
                                      <span className="px-2 py-0.5 bg-[#FFF5F8] border border-[#C93262]/40 rounded text-[11px] font-semibold text-[#801824]">
                                        Competition: {sub.competitionTitle}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-xs text-[#5E514C]">
                                    By <strong>{sub.memberName}</strong> ({sub.submitterEmail}) · Status:{' '}
                                    <strong className="uppercase">{sub.status}</strong>
                                    {sub.reviewedByOfficerName ? ` by ${sub.reviewedByOfficerName}` : ''}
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

                              <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-[#EBD8CE]">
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
                          ))}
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
                {activeTab === 'fun_facts' && data.capabilities.canAccessFunFactPortal && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <form
                      onSubmit={handlePromoteFunFact}
                      className="lg:col-span-5 bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3"
                    >
                      <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                        Add Directly to Daily Heart Fun Facts
                      </h3>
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
                      <button
                        type="submit"
                        disabled={actionBusyId === 'promote_fact'}
                        className="w-full py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                      >
                        Publish Fun Fact
                      </button>
                    </form>

                    <div className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-5 space-y-3">
                      <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                        Member Research-Backed Fun Fact Suggestions
                      </h3>
                      {funFactSuggestions.length === 0 ? (
                        <p className="text-xs text-[#5E514C]">
                          No Research-Backed Fun Fact suggestions submitted yet.
                        </p>
                      ) : (
                        <div className="space-y-3">
                          {funFactSuggestions.map((sug) => (
                            <div key={sug.id} className="p-3.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-2 text-xs">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-[#1D1716]">{sug.title}</p>
                                <span className="px-2 py-0.5 bg-white border border-[#EBD8CE] rounded uppercase text-[10px] font-mono">
                                  {sug.status}
                                </span>
                              </div>
                              <p className="text-[#5E514C]">{sug.details}</p>
                              {sug.researchCitation && (
                                <p className="text-[#801824] font-medium">Citation: {sug.researchCitation}</p>
                              )}
                              <button
                                type="button"
                                disabled={actionBusyId === sug.id}
                                onClick={() =>
                                  void handlePromoteSuggestionAsFact(
                                    sug.id,
                                    `${sug.title}: ${sug.details}`.slice(0, 480),
                                    sug.researchCitation || ''
                                  )
                                }
                                className="px-3 py-1.5 bg-[#14532D] text-white text-xs font-semibold rounded-lg hover:opacity-90"
                              >
                                Promote to Daily Fun Fact Spotlight
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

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
                        {generalSubmissions.map((sub) => (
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
                                    ({sub.hours.toFixed(2)} hrs · {sub.category})
                                  </span>
                                </p>
                                <p className="text-xs text-[#5E514C]">
                                  By <strong>{sub.memberName}</strong> ({sub.submitterEmail}) · Status:{' '}
                                  <strong className="uppercase">{sub.status}</strong>
                                  {sub.reviewedByOfficerName ? ` by ${sub.reviewedByOfficerName}` : ''}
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

                            <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-2 border-t border-[#EBD8CE]">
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
                        ))}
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
                                  {sug.category} · From <strong>{sug.authorName}</strong> ({sug.authorEmail || 'no email'}) · Status:{' '}
                                  <strong className="uppercase">{sug.status}</strong>
                                </p>
                              </div>
                              <div className="flex gap-1.5">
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

                {/* TAB: EXECUTIVE ADMIN (Rithvik & Pari) */}
                {activeTab === 'executive' && data.capabilities.canAccessExecutiveAdmin && (
                  <div className="space-y-6">
                    {/* Visitor & Anonymous Retention Stats */}
                    {data.analytics && (
                      <div className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-6 space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                              Visitor Traffic &amp; Non-Signed-In User Retention
                            </h3>
                            <p className="text-xs text-[#5E514C]">
                              Tracks anonymous browser visitors alongside signed-in member activity without storing personal data.
                            </p>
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
                                : 'Send Biweekly Report to Rithvik & Pari'}
                            </span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                          <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                            <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">Total Views (14d)</p>
                            <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                              {data.analytics.totalPageViews.toLocaleString()}
                            </p>
                          </div>
                          <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                            <p className="text-[11px] uppercase tracking-wider text-[#5E514C]">Unique Visitors</p>
                            <p className="font-mono text-2xl font-semibold text-[#1D1716] mt-1 tabular-nums">
                              {data.analytics.totalUniqueVisitors.toLocaleString()}
                            </p>
                            <p className="text-[11px] text-[#5E514C]">
                              {data.analytics.anonymousUniqueVisitors} without signing in
                            </p>
                          </div>
                          <div className="p-4 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl">
                            <p className="text-[11px] uppercase tracking-wider text-[#B83260]">Non-Signed-In Retention</p>
                            <p className="font-mono text-2xl font-semibold text-[#C93262] mt-1 tabular-nums">
                              {data.analytics.anonymousReturnRatePercent}%
                            </p>
                            <p className="text-[11px] text-[#6E4452]">Returned across multiple days/visits</p>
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

                        {/* Frequency Breakdown + 14-Day Visual Trend Bars */}
                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                          <div className="lg:col-span-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2 text-xs">
                            <p className="font-semibold text-[#1D1716]">Visitor Depth Breakdown</p>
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

                          <div className="lg:col-span-8 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4 space-y-2">
                            <p className="text-xs font-semibold text-[#1D1716]">
                              14-Day Daily Views &amp; Anonymous Visitors Trend
                            </p>
                            <div className="flex items-end gap-1.5 h-28 pt-2">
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
                        </div>
                      </div>
                    )}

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
        )}
      </div>
    </section>
  );
};
