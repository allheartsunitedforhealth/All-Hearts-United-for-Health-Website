import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Code2,
  Eye,
  Mail,
  Send,
  Sparkles,
} from 'lucide-react';
import type {
  HourCategory,
  MemberProfile,
  UpcomingEvent,
  VolunteerSignup,
} from '../types';
import {
  ACTIVITY_ALLOTMENTS,
  classifyAndSortEvents,
} from '../utils/cardioDomain';
import {
  DEFAULT_EMAIL_SAMPLE_VARS,
  EMAIL_TEMPLATE_CATALOG,
  isActivityRemoteAnytime,
  REMOTE_ANYTIME_ACTIVITIES,
  type EmailCatalogDefinition,
  type EmailCatalogSampleVars,
} from '../utils/emailTemplates';
import { sendPreviewTemplateEmail } from '../services/cardioStore';
import { PdfAttachmentPreview } from './PdfAttachmentPreview';

interface CadenceDispatchParams {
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
}

interface EmailTemplatesExplorerProps {
  isAdmin?: boolean;
  canSendPreview?: boolean;
  members?: MemberProfile[];
  signups?: VolunteerSignup[];
  events?: UpcomingEvent[];
  emailConfigured?: boolean | null;
  onDispatchCadenceBatch?: (params: CadenceDispatchParams) => Promise<{
    emailedCount: number;
    skippedNoSmtpCount: number;
    totalRecipients: number;
    mode: 'biweekly' | 'event_mon_thu';
  }>;
  onAfterDispatch?: () => Promise<void>;
}

export const EmailTemplatesExplorer: React.FC<EmailTemplatesExplorerProps> = ({
  isAdmin = false,
  canSendPreview,
  members = [],
  signups = [],
  events = [],
  emailConfigured = null,
  onDispatchCadenceBatch,
  onAfterDispatch,
}) => {
  const allowPreviewSend = canSendPreview ?? isAdmin;
  const [selectedId, setSelectedId] = useState<EmailCatalogDefinition['id']>(
    'biweekly_opportunity_digest'
  );
  const [vars, setVars] = useState<EmailCatalogSampleVars>(() => ({
    ...DEFAULT_EMAIL_SAMPLE_VARS,
  }));
  const [previewMode, setPreviewMode] = useState<'html' | 'text'>('html');
  const [dispatchingMode, setDispatchingMode] = useState<
    'biweekly' | 'event_mon_thu' | null
  >(null);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);
  const [dispatchError, setDispatchError] = useState<string | null>(null);
  const [previewToEmail, setPreviewToEmail] = useState('allheartsunited.official@gmail.com');
  const [sendingPreviewMode, setSendingPreviewMode] = useState<'practice' | 'exact' | null>(null);
  const [previewSendNotice, setPreviewSendNotice] = useState<string | null>(null);
  const [previewSendError, setPreviewSendError] = useState<string | null>(null);
  const [previewSendResult, setPreviewSendResult] = useState<{
    emailed: boolean;
    reason?: string;
    recipientEmail: string;
    subject: string;
    attachedPdfFilename?: string;
    attachedPdfBase64?: string;
  } | null>(null);

  const visibleTemplates = useMemo(
    () =>
      isAdmin
        ? EMAIL_TEMPLATE_CATALOG
        : EMAIL_TEMPLATE_CATALOG.filter((t) => t.channel !== 'Certificates'),
    [isAdmin]
  );

  const activeTemplate = useMemo(
    () =>
      visibleTemplates.find((t) => t.id === selectedId) || visibleTemplates[0],
    [selectedId, visibleTemplates]
  );

  const rendered = useMemo(
    () => activeTemplate.render(vars),
    [activeTemplate, vars]
  );

  const { closestUpcoming } = useMemo(
    () => classifyAndSortEvents(events),
    [events]
  );

  const biweeklyRecipientPool = useMemo(() => {
    const byEmail = new Map<
      string,
      {
        name: string;
        email: string;
        selectedActivities: HourCategory[];
        noPreference: boolean;
      }
    >();
    for (const s of signups) {
      if (s.biweeklyEmailOptIn === false) continue;
      const cleanEmail = s.email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) continue;
      byEmail.set(cleanEmail, {
        name: s.fullName || 'Heart Advocate',
        email: s.email.trim(),
        selectedActivities: s.selectedActivities || [],
        noPreference: Boolean(s.noPreference) || (s.selectedActivities || []).length === 0,
      });
    }
    for (const m of members) {
      const cleanEmail = m.email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || byEmail.has(cleanEmail)) continue;
      byEmail.set(cleanEmail, {
        name: m.displayName || 'Heart Member',
        email: m.email.trim(),
        selectedActivities: [],
        noPreference: true,
      });
    }
    return Array.from(byEmail.values());
  }, [members, signups]);

  const allEventBlastPool = useMemo(() => {
    const byEmail = new Map<string, { name: string; email: string }>();
    for (const s of signups) {
      if (s.eventReminderOptIn === false) continue;
      const cleanEmail = s.email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@')) continue;
      byEmail.set(cleanEmail, {
        name: s.fullName || 'Heart Volunteer',
        email: s.email.trim(),
      });
    }
    for (const m of members) {
      const cleanEmail = m.email.trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes('@') || byEmail.has(cleanEmail)) continue;
      byEmail.set(cleanEmail, {
        name: m.displayName || 'Heart Member',
        email: m.email.trim(),
      });
    }
    return Array.from(byEmail.values());
  }, [members, signups]);

  const toggleSampleActivity = (category: HourCategory) => {
    setVars((prev) => {
      const exists = prev.selectedActivities.includes(category);
      const nextList = exists
        ? prev.selectedActivities.filter((c) => c !== category)
        : [...prev.selectedActivities, category];
      return {
        ...prev,
        noPreference: nextList.length === 0,
        selectedActivities: nextList,
      };
    });
  };

  const handleDispatch = async (mode: 'biweekly' | 'event_mon_thu') => {
    if (!onDispatchCadenceBatch) return;
    setDispatchError(null);
    setDispatchNotice(null);

    const recipients =
      mode === 'biweekly' ? biweeklyRecipientPool : allEventBlastPool;
    const effectiveRecipients =
      recipients.length > 0
        ? recipients
        : [
            {
              name: vars.memberName,
              email: vars.memberEmail,
              selectedActivities: vars.selectedActivities,
              noPreference: vars.noPreference,
            },
          ];

    setDispatchingMode(mode);
    try {
      const eventSource = closestUpcoming
        ? {
            eventTitle: closestUpcoming.title,
            eventDateTime: closestUpcoming.eventDateTime,
            eventLocation: closestUpcoming.location,
            eventDescription: closestUpcoming.description,
            flyerLink: closestUpcoming.flyerLink,
            rsvpUrl: closestUpcoming.rsvpUrl,
          }
        : {
            eventTitle: vars.eventTitle,
            eventDateTime: vars.eventDateTime,
            eventLocation: vars.eventLocation,
            eventDescription: vars.eventDescription,
            flyerLink: vars.flyerLink,
            rsvpUrl: vars.rsvpUrl,
          };

      const res = await onDispatchCadenceBatch({
        mode,
        recipients: effectiveRecipients,
        customOpportunityHighlight: vars.customHighlight,
        blastDay: vars.blastDay,
        ...eventSource,
      });

      if (onAfterDispatch) {
        await onAfterDispatch();
      }

      const label =
        mode === 'biweekly'
          ? 'Biweekly Personalized Opportunity Digest'
          : `${vars.blastDay} Event Countdown Blast`;
      setDispatchNotice(
        res.emailedCount > 0
          ? `${label} sent via SMTP to ${res.emailedCount} of ${res.totalRecipients} recipient(s) and logged to Email Log.`
          : `${label} compiled for ${res.totalRecipients} recipient(s) and logged to Email Log (add SMTP_USER + SMTP_PASS to deliver live to inboxes).`
      );
    } catch (err) {
      setDispatchError(
        err instanceof Error ? err.message : 'Unable to send cadence email batch.'
      );
    } finally {
      setDispatchingMode(null);
    }
  };

  const handleSendCurrentPreview = async (isPractice: boolean) => {
    const cleanTo = previewToEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      setPreviewSendError('Please enter a valid recipient email address.');
      return;
    }
    setPreviewSendError(null);
    setPreviewSendNotice(null);
    setPreviewSendResult(null);
    setSendingPreviewMode(isPractice ? 'practice' : 'exact');
    try {
      const res = await sendPreviewTemplateEmail({
        toEmail: cleanTo,
        subject: rendered.subject,
        text: rendered.plainTextBody,
        html: rendered.htmlBody,
        templateId: activeTemplate.id,
        isPractice,
        volunteerName: vars.memberName,
        chapterName: vars.chapterName,
        leaderName: vars.leaderName,
        hours: vars.certificateHours,
      });
      setPreviewSendResult(res);
      const pdfSuffix = res.attachedPdfFilename ? ` (with ${res.attachedPdfFilename} attached)` : '';
      if (res.emailed) {
        setPreviewSendNotice(
          `${isPractice ? 'Practice email' : 'Email'} sent to ${res.recipientEmail}${pdfSuffix}!`
        );
      } else {
        setPreviewSendError(
          `Could not deliver live (${res.reason || 'smtp_not_configured'}), so the exact email${pdfSuffix} is ready to inspect and download below.`
        );
      }
    } catch (err) {
      setPreviewSendError(
        err instanceof Error ? err.message : 'Unable to send this email right now.'
      );
    } finally {
      setSendingPreviewMode(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="email-templates-explorer">
      {/* Automated Email Schedule Overview */}
      <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
            <Sparkles className="w-4 h-4 text-[#801824]" aria-hidden="true" />
            <span>
              All {visibleTemplates.length} Automated Emails &amp; Live Template Variables
            </span>
          </div>
          <span className="font-mono text-[11px] font-semibold text-[#801824]">
            {REMOTE_ANYTIME_ACTIVITIES.length} of {ACTIVITY_ALLOTMENTS.length} Activities: 100% Remote · No Time Constraints
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-[#5E514C]">
          <div className="p-2.5 rounded-lg bg-white/85 border border-[#EBD8CE]">
            <p className="font-semibold text-[#1D1716]">
              Biweekly Opportunity Reminders (Every 2 Weeks)
            </p>
            <p className="mt-0.5 leading-relaxed">
              Tailored to each person&apos;s multi-select activities (or all {REMOTE_ANYTIME_ACTIVITIES.length} remote anytime tasks if &ldquo;No Preference&rdquo; is chosen)—cards, graphics, PSAs, research, or AED mapping anytime.
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-white/85 border border-[#EBD8CE]">
            <p className="font-semibold text-[#1D1716]">
              Event Countdown Reminders (Mondays &amp; Thursdays)
            </p>
            <p className="mt-0.5 leading-relaxed">
              Sent twice weekly (Monday &amp; Thursday) to everyone until an upcoming scheduled event date so nobody misses a workshop or social meeting.
            </p>
          </div>
        </div>
      </div>

      {/* Main Layout: Left Template List + Right Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left 4 cols: Template Selector List */}
        <div className="lg:col-span-4 space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E514C] px-1">
            Select Email ({visibleTemplates.length} Total)
          </p>
          <div
            role="tablist"
            aria-label="Automated email templates"
            className="space-y-1.5"
          >
            {visibleTemplates.map((tpl) => {
              const active = tpl.id === activeTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedId(tpl.id)}
                  className={`w-full text-left p-3 rounded-xl border transition-colors ${
                    active
                      ? 'bg-[#FFF0E7] border-[#801824] text-[#1D1716]'
                      : 'bg-[#FFF9F6] border-[#EBD8CE] hover:border-[#801824]/50 text-[#1D1716]'
                  }`}
                >
                  <p className="text-xs font-semibold leading-snug">{tpl.title}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#5E514C]">
                    <span className="font-medium text-[#801824]">{tpl.channel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{tpl.cadence}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 8 cols: Trigger, Scenario Presets, Variables, Live Preview */}
        <div className="lg:col-span-8 space-y-4">
          {/* Header & Trigger Card */}
          <div className="p-4 rounded-xl bg-white border border-[#EBD8CE] space-y-2">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                  {activeTemplate.title}
                </h3>
                <p className="text-xs text-[#5E514C] mt-0.5">
                  <strong className="text-[#1D1716]">Audience:</strong> {activeTemplate.audience} ·{' '}
                  <strong className="text-[#1D1716]">Cadence:</strong> {activeTemplate.cadence}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-md bg-[#FDF2EC] border border-[#EBD8CE] font-mono text-[11px] text-[#801824]">
                {activeTemplate.channel}
              </span>
            </div>
            <p className="text-xs text-[#5E514C] leading-relaxed">
              <strong className="text-[#1D1716]">When it triggers:</strong>{' '}
              {activeTemplate.triggerCondition}
            </p>

            {/* Scenario Presets */}
            {activeTemplate.scenarios.length > 0 && (
              <div className="pt-2 border-t border-[#EBD8CE]/70 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[#5E514C]">
                  Test Scenario Presets:
                </span>
                {activeTemplate.scenarios.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      setVars((prev) => ({
                        ...prev,
                        ...preset.overrides,
                      }))
                    }
                    className="px-2.5 py-1 text-[11px] font-semibold rounded-md bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] hover:border-[#801824] hover:bg-[#FFF0E7] transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Interactive Variable Customizer */}
          <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold text-[#1D1716]">
                Customize Sample Variables to Watch the Email Change Live
              </p>
              <button
                type="button"
                onClick={() => setVars({ ...DEFAULT_EMAIL_SAMPLE_VARS })}
                className="text-[11px] font-semibold text-[#801824] hover:underline"
              >
                Reset Sample Values
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="exp-var-name" className="block text-[11px] font-semibold mb-1">
                  Member / Sender Name
                </label>
                <input
                  id="exp-var-name"
                  type="text"
                  value={vars.memberName}
                  onChange={(e) => setVars((p) => ({ ...p, memberName: e.target.value }))}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="exp-var-email" className="block text-[11px] font-semibold mb-1">
                  Member Email
                </label>
                <input
                  id="exp-var-email"
                  type="email"
                  value={vars.memberEmail}
                  onChange={(e) => setVars((p) => ({ ...p, memberEmail: e.target.value }))}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="exp-var-loc" className="block text-[11px] font-semibold mb-1">
                  Location
                </label>
                <input
                  id="exp-var-loc"
                  type="text"
                  value={vars.location}
                  onChange={(e) => setVars((p) => ({ ...p, location: e.target.value }))}
                  className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            {(activeTemplate.id === 'biweekly_opportunity_digest' ||
              activeTemplate.id === 'signup_member_welcome' ||
              activeTemplate.id === 'signup_founder_alert') && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-[#1D1716]">
                    Selected Activities vs. No Preference:
                  </span>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer font-semibold text-[#801824]">
                    <input
                      type="checkbox"
                      checked={vars.noPreference}
                      onChange={(e) =>
                        setVars((p) => ({
                          ...p,
                          noPreference: e.target.checked,
                        }))
                      }
                      className="accent-[#801824]"
                    />
                    <span>No Preference (Include All 9 Remote Tracks)</span>
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ACTIVITY_ALLOTMENTS.map((item) => {
                    const checked =
                      !vars.noPreference && vars.selectedActivities.includes(item.category);
                    return (
                      <button
                        key={item.category}
                        type="button"
                        onClick={() => toggleSampleActivity(item.category)}
                        className={`px-2 py-1 rounded-md border text-[11px] transition-colors ${
                          checked
                            ? 'bg-[#801824] border-[#801824] text-white font-semibold'
                            : 'bg-white border-[#EBD8CE] text-[#5E514C] hover:border-[#801824]/60'
                        }`}
                      >
                        {item.category} ·{' '}
                        {isActivityRemoteAnytime(item.category) ? 'Remote' : 'Event Date'}
                      </button>
                    );
                  })}
                </div>
                {activeTemplate.id === 'biweekly_opportunity_digest' && (
                  <div>
                    <label
                      htmlFor="exp-var-highlight"
                      className="block text-[11px] font-semibold mb-1"
                    >
                      Optional Founder Highlight Note ({'{{customOpportunityHighlight}}'})
                    </label>
                    <input
                      id="exp-var-highlight"
                      type="text"
                      value={vars.customHighlight}
                      onChange={(e) =>
                        setVars((p) => ({ ...p, customHighlight: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                )}
              </div>
            )}

            {activeTemplate.id === 'event_mon_thu_blast' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                <div>
                  <label htmlFor="exp-var-blastday" className="block text-[11px] font-semibold mb-1">
                    Blast Day (Mon / Thu)
                  </label>
                  <select
                    id="exp-var-blastday"
                    value={vars.blastDay}
                    onChange={(e) =>
                      setVars((p) => ({
                        ...p,
                        blastDay: e.target.value as 'Monday' | 'Thursday',
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  >
                    <option value="Monday">Monday</option>
                    <option value="Thursday">Thursday</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="exp-var-evttitle" className="block text-[11px] font-semibold mb-1">
                    Event Title
                  </label>
                  <input
                    id="exp-var-evttitle"
                    type="text"
                    value={vars.eventTitle}
                    onChange={(e) => setVars((p) => ({ ...p, eventTitle: e.target.value }))}
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="exp-var-evtdate" className="block text-[11px] font-semibold mb-1">
                    Event Date &amp; Time
                  </label>
                  <input
                    id="exp-var-evtdate"
                    type="datetime-local"
                    value={vars.eventDateTime}
                    onChange={(e) =>
                      setVars((p) => ({ ...p, eventDateTime: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>
            )}

            {(activeTemplate.id === 'ai_review_approved' ||
              activeTemplate.id === 'ai_review_denied') && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <div>
                  <label htmlFor="exp-var-opptitle" className="block text-[11px] font-semibold mb-1">
                    Submission Title ({'{{opportunityTitle}}'})
                  </label>
                  <input
                    id="exp-var-opptitle"
                    type="text"
                    value={vars.opportunityTitle}
                    onChange={(e) =>
                      setVars((p) => ({ ...p, opportunityTitle: e.target.value }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="exp-var-cat" className="block text-[11px] font-semibold mb-1">
                    Category ({'{{category}}'})
                  </label>
                  <select
                    id="exp-var-cat"
                    value={vars.category}
                    onChange={(e) =>
                      setVars((p) => ({
                        ...p,
                        category: e.target.value as HourCategory,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  >
                    {ACTIVITY_ALLOTMENTS.map((a) => (
                      <option key={a.category} value={a.category}>
                        {a.category}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {(activeTemplate.id === 'cert_individual_hours' ||
              activeTemplate.id === 'cert_chapter_recognition') && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                {activeTemplate.id === 'cert_chapter_recognition' && (
                  <>
                    <div>
                      <label htmlFor="exp-var-chapname" className="block text-[11px] font-semibold mb-1">
                        Chapter Name ({'{{ChapterName}}'})
                      </label>
                      <input
                        id="exp-var-chapname"
                        type="text"
                        value={vars.chapterName}
                        onChange={(e) => setVars((p) => ({ ...p, chapterName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="exp-var-leader" className="block text-[11px] font-semibold mb-1">
                        Founder / President ({'{{LeaderName}}'})
                      </label>
                      <input
                        id="exp-var-leader"
                        type="text"
                        value={vars.leaderName}
                        onChange={(e) => setVars((p) => ({ ...p, leaderName: e.target.value }))}
                        className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </>
                )}
                <div>
                  <label htmlFor="exp-var-certhours" className="block text-[11px] font-semibold mb-1">
                    Certified Hours ({'{{Hours}}'})
                  </label>
                  <input
                    id="exp-var-certhours"
                    type="number"
                    min={1}
                    step={0.5}
                    value={vars.certificateHours}
                    onChange={(e) =>
                      setVars((p) => ({
                        ...p,
                        certificateHours: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>
            )}
          </div>

          {/* All Variables Table */}
          <div className="rounded-xl border border-[#EBD8CE] bg-white overflow-hidden">
            <div className="px-4 py-2.5 bg-[#FDF2EC] border-b border-[#EBD8CE] flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1D1716]">
                Variables Used in This Email ({activeTemplate.variables.length})
              </span>
              <span className="text-[11px] text-[#5E514C]">
                Populated dynamically at send time
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#EBD8CE] text-[#5E514C] bg-[#FFF9F6]">
                    <th className="py-2 px-3 font-medium">Variable</th>
                    <th className="py-2 px-3 font-medium">Meaning</th>
                    <th className="py-2 px-3 font-medium">Current Live Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBD8CE]/70">
                  {activeTemplate.variables.map((v) => (
                    <tr key={v.key}>
                      <td className="py-2 px-3 font-mono text-[11px] font-semibold text-[#801824] whitespace-nowrap">
                        {v.key}
                      </td>
                      <td className="py-2 px-3 text-[#5E514C]">{v.description}</td>
                      <td className="py-2 px-3 text-[#1D1716] break-words">
                        {rendered.resolvedVariables[v.key] || v.exampleValue}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Rendered Email Preview (Safe sandboxed iframe + plain text toggle) */}
          <div className="rounded-xl border border-[#EBD8CE] bg-white overflow-hidden">
            <div className="px-4 py-3 bg-[#FFF9F6] border-b border-[#EBD8CE] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[#5E514C] truncate">
                  <strong className="text-[#1D1716]">To:</strong> {rendered.recipient}
                  {rendered.cc ? ` · CC: ${rendered.cc}` : ''}
                </p>
                <p className="text-[#1D1716] font-semibold break-words">
                  Subject: {rendered.subject}
                </p>
              </div>
              <div className="inline-flex rounded-lg p-0.5 bg-[#FDF2EC] border border-[#EBD8CE] shrink-0">
                <button
                  type="button"
                  onClick={() => setPreviewMode('html')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    previewMode === 'html'
                      ? 'bg-white text-[#1D1716] shadow-xs'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  <Eye className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                  <span>HTML Preview</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewMode('text')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                    previewMode === 'text'
                      ? 'bg-white text-[#1D1716] shadow-xs'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  <Code2 className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                  <span>Plain Text</span>
                </button>
              </div>
            </div>

            {previewMode === 'html' ? (
              <iframe
                title={`Email HTML Preview: ${activeTemplate.title}`}
                sandbox=""
                srcDoc={rendered.htmlBody}
                className="w-full h-[380px] bg-[#FFF9F6] border-0"
              />
            ) : (
              <pre className="p-4 text-xs text-[#1D1716] bg-[#FFF9F6] whitespace-pre-wrap font-mono leading-relaxed overflow-x-auto max-h-[380px]">
                {rendered.plainTextBody}
              </pre>
            )}
          </div>

          {/* Send Practice / Pre-Send This Exact Preview Email */}
          {allowPreviewSend && (
            <div className="p-4 rounded-xl bg-white border border-[#EBD8CE] space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
                  <Send className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Send Practice Test or Pre-Send This Email</span>
                </div>
                <span className="text-[11px] text-[#5E514C]">
                  {activeTemplate.channel === 'Certificates'
                    ? 'Includes live PDF certificate attachment'
                    : 'Sends this exact preview with your sample values'}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
                <div className="flex-1">
                  <label htmlFor="preview-send-to" className="block text-[11px] font-semibold mb-1">
                    Send To Email Address
                  </label>
                  <input
                    id="preview-send-to"
                    type="email"
                    value={previewToEmail}
                    onChange={(e) => setPreviewToEmail(e.target.value)}
                    placeholder="allheartsunited.official@gmail.com"
                    className="w-full px-3 py-2 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPreviewToEmail('allheartsunited.official@gmail.com')}
                    className="px-2.5 py-2 rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] text-[11px] font-semibold text-[#5E514C] hover:text-[#1D1716] hover:border-[#801824]/50"
                  >
                    AHU Inbox
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewToEmail(vars.memberEmail)}
                    className="px-2.5 py-2 rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] text-[11px] font-semibold text-[#5E514C] hover:text-[#1D1716] hover:border-[#801824]/50"
                  >
                    Sample Member
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={sendingPreviewMode !== null}
                  onClick={() => handleSendCurrentPreview(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#801824] text-white font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {sendingPreviewMode === 'practice'
                      ? 'Sending Practice Email...'
                      : 'Send Practice Test ([TEST])'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={sendingPreviewMode !== null}
                  onClick={() => handleSendCurrentPreview(false)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#801824]/40 text-[#801824] font-semibold rounded-lg hover:bg-[#FFF9F6] disabled:opacity-60"
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {sendingPreviewMode === 'exact'
                      ? 'Sending Email...'
                      : 'Pre-Send Now (Exact Subject)'}
                  </span>
                </button>
              </div>

              {previewSendNotice && (
                <p className="text-[#14532D] flex items-start gap-1.5 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{previewSendNotice}</span>
                </p>
              )}
              {previewSendError && (
                <p className="text-[#801824] font-medium">{previewSendError}</p>
              )}
              {previewSendResult?.attachedPdfFilename &&
                previewSendResult?.attachedPdfBase64 && (
                  <PdfAttachmentPreview
                    filename={previewSendResult.attachedPdfFilename}
                    base64={previewSendResult.attachedPdfBase64}
                  />
                )}
            </div>
          )}

          {/* Founder-Only Cadence Dispatch Controls */}
          {isAdmin && onDispatchCadenceBatch && (
            <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
                  <Mail className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <span>Founder Recurring Batch Dispatch</span>
                </div>
                <span className="font-mono text-[11px] text-[#5E514C]">
                  SMTP: {emailConfigured ? 'Connected' : 'Pending SMTP Secrets'}
                </span>
              </div>
              <p className="text-[#5E514C] leading-relaxed">
                Send personalized biweekly digests to opted-in members &amp; sign-ups (
                <strong className="text-[#1D1716]">{biweeklyRecipientPool.length}</strong>{' '}
                real recipient(s) loaded) or blast the Monday/Thursday event countdown to everyone (
                <strong className="text-[#1D1716]">{allEventBlastPool.length}</strong>{' '}
                real recipient(s) loaded).
              </p>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={dispatchingMode !== null}
                  onClick={() => handleDispatch('biweekly')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#801824] text-white font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {dispatchingMode === 'biweekly'
                      ? 'Sending Biweekly Digest...'
                      : 'Send Biweekly Opportunity Digest Now'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={dispatchingMode !== null}
                  onClick={() => handleDispatch('event_mon_thu')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#801824]/40 text-[#801824] font-semibold rounded-lg hover:bg-[#FFF9F6] disabled:opacity-60"
                >
                  <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {dispatchingMode === 'event_mon_thu'
                      ? 'Sending Event Blast...'
                      : `Send ${vars.blastDay} Event Countdown Blast to Everyone`}
                  </span>
                </button>
              </div>

              {dispatchNotice && (
                <p className="text-[#14532D] flex items-start gap-1.5 font-medium">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{dispatchNotice}</span>
                </p>
              )}
              {dispatchError && (
                <p className="text-[#801824] font-medium">{dispatchError}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
