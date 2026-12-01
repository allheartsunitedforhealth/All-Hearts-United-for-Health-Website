import React, { useMemo, useState } from 'react';
import { Award, Mail, Send, Sparkles } from 'lucide-react';
import type { ChapterDirectoryEntry, MemberLocationRow } from '../types';
import {
  buildCertificateContent,
  CERTIFICATE_TEMPLATES,
  type CertificateTemplateId,
  formatCertificateDate,
} from '../utils/certificates';
import { MILESTONE_THRESHOLDS } from '../utils/cardioDomain';
import { CertificateCardPreview } from './CertificateCardPreview';

interface CertificateStudioProps {
  chapters: ChapterDirectoryEntry[];
  memberRows?: MemberLocationRow[];
  initialTemplateId?: CertificateTemplateId;
  initialVolunteerName?: string;
  initialChapterName?: string;
  initialLeaderName?: string;
  initialHours?: number;
  isAdmin?: boolean;
  emailConfigured?: boolean | null;
  onEmailCertificate?: (params: {
    recipientEmail: string;
    templateId: CertificateTemplateId;
    volunteerName: string;
    chapterName: string;
    leaderName: string;
    hours: number;
    dateIssued: string;
  }) => Promise<{ emailed: boolean; recipientEmail: string }>;
}

export const CertificateStudio: React.FC<CertificateStudioProps> = ({
  chapters,
  memberRows = [],
  initialTemplateId = 'volunteer_welcome',
  initialVolunteerName = 'Jane Doe',
  initialChapterName,
  initialLeaderName,
  initialHours = 50,
  isAdmin = false,
  emailConfigured = null,
  onEmailCertificate,
}) => {
  const firstChapter = chapters[0];
  const [templateId, setTemplateId] =
    useState<CertificateTemplateId>(initialTemplateId);
  const [volunteerName, setVolunteerName] = useState(initialVolunteerName);
  const [chapterName, setChapterName] = useState(
    initialChapterName || firstChapter?.chapterName || 'Apex North Carolina Chapter'
  );
  const [leaderName, setLeaderName] = useState(
    initialLeaderName || firstChapter?.founderName || 'Gaurav Talanki Girish'
  );
  const [hoursInput, setHoursInput] = useState(String(initialHours));
  const [dateIssued, setDateIssued] = useState(() => formatCertificateDate());

  const [recipientEmail, setRecipientEmail] = useState('');
  const [sendingEmail, setSendingEmail] = useState(false);
  const [emailStatus, setEmailStatus] = useState<string | null>(null);

  const activeSpec =
    CERTIFICATE_TEMPLATES.find((t) => t.id === templateId) ||
    CERTIFICATE_TEMPLATES[0];

  const builtCertificate = useMemo(
    () =>
      buildCertificateContent({
        templateId,
        volunteerName,
        chapterName,
        leaderName,
        hours: hoursInput,
        dateIssued,
      }),
    [templateId, volunteerName, chapterName, leaderName, hoursInput, dateIssued]
  );

  const handleSelectChapterPreset = (chapterId: string) => {
    const ch = chapters.find((c) => c.id === chapterId);
    if (!ch) return;
    setChapterName(ch.chapterName);
    setLeaderName(ch.founderName || 'Chapter Founder');
  };

  const handleSelectMemberPreset = (memberKey: string) => {
    const row = memberRows.find((r) => r.key === memberKey);
    if (!row) return;
    setVolunteerName(row.fullName);
    if (row.email && row.email.includes('@')) {
      setRecipientEmail(row.email);
    }
    if (row.verifiedHours > 0) {
      setHoursInput(String(row.verifiedHours));
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onEmailCertificate || !recipientEmail.trim()) return;
    setSendingEmail(true);
    setEmailStatus(null);
    try {
      const res = await onEmailCertificate({
        recipientEmail: recipientEmail.trim(),
        templateId,
        volunteerName,
        chapterName,
        leaderName,
        hours: Number(hoursInput) || 0,
        dateIssued,
      });
      setEmailStatus(
        res.emailed
          ? `Official certificate emailed directly to ${res.recipientEmail}!`
          : `Certificate email logged for ${res.recipientEmail} (configure SMTP_USER + SMTP_PASS to deliver live to external Gmail inboxes).`
      );
    } catch (err) {
      setEmailStatus(
        err instanceof Error ? err.message : 'Unable to send certificate email.'
      );
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div data-testid="certificate-studio" className="space-y-6">
      <div className="p-4 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <Award className="w-5 h-5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs space-y-0.5">
            <p className="font-semibold text-[#1D1716]">
              4 Official Certificate Templates (Individuals &amp; Chapters)
            </p>
            <p className="text-[#5E514C]">
              Preserves the original verbatim wording for Welcome Certificates (Individuals &amp; Chapters), Individual Service Hours, and Chapter Milestones—automatically emailed when volunteers join, reach their service goal or milestones, or get a chapter approved.
            </p>
          </div>
        </div>
      </div>

      {/* Template Switcher */}
      <div
        role="tablist"
        aria-label="Official certificate templates"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
      >
        {CERTIFICATE_TEMPLATES.map((tpl) => {
          const isSelected = tpl.id === templateId;
          return (
            <button
              key={tpl.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setTemplateId(tpl.id)}
              className={`text-left p-3.5 rounded-xl border transition-colors ${
                isSelected
                  ? 'bg-[#801824] border-[#801824] text-white'
                  : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#1D1716] hover:border-[#801824]'
              }`}
            >
              <p
                className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${
                  isSelected ? 'text-white/85' : 'text-[#801824]'
                }`}
              >
                {tpl.audience} Certificate
              </p>
              <p className="text-xs font-semibold mt-1">{tpl.shortLabel}</p>
              <p
                className={`text-[11px] mt-1 leading-snug ${
                  isSelected ? 'text-white/85' : 'text-[#5E514C]'
                }`}
              >
                {tpl.badgeTitle}
              </p>
            </button>
          );
        })}
      </div>

      {/* Live Variable Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-5 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-semibold text-[#1D1716]">
            <Sparkles className="w-4 h-4 text-[#801824]" aria-hidden="true" />
            <span>Certificate Variables &amp; Quick Fill</span>
          </div>

          {activeSpec.audience === 'Individual' && memberRows.length > 0 && (
            <div>
              <label htmlFor="cert-member-preset" className="block font-semibold text-[#1D1716] mb-1">
                Quick-Fill from Member Roster
              </label>
              <select
                id="cert-member-preset"
                defaultValue=""
                onChange={(e) => handleSelectMemberPreset(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
              >
                <option value="">Select a member or type below...</option>
                {memberRows.slice(0, 80).map((row) => (
                  <option key={row.key} value={row.key}>
                    {row.fullName} ({row.verifiedHours.toFixed(1)}h verified)
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeSpec.audience === 'Chapter' && chapters.length > 0 && (
            <div>
              <label htmlFor="cert-chapter-preset" className="block font-semibold text-[#1D1716] mb-1">
                Quick-Fill from Chapters ({chapters.length})
              </label>
              <select
                id="cert-chapter-preset"
                defaultValue=""
                onChange={(e) => handleSelectChapterPreset(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
              >
                <option value="">Select a chapter...</option>
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.chapterName} ({ch.founderName || 'Founder'})
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeSpec.audience === 'Individual' ? (
            <div>
              <label htmlFor="cert-volunteer-name" className="block font-semibold text-[#1D1716] mb-1">
                {'{{VolunteerName}}'}
              </label>
              <input
                id="cert-volunteer-name"
                type="text"
                value={volunteerName}
                onChange={(e) => setVolunteerName(e.target.value)}
                className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
              />
            </div>
          ) : (
            <>
              <div>
                <label htmlFor="cert-chapter-name" className="block font-semibold text-[#1D1716] mb-1">
                  {'{{ChapterName}}'}
                </label>
                <input
                  id="cert-chapter-name"
                  type="text"
                  value={chapterName}
                  onChange={(e) => setChapterName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="cert-leader-name" className="block font-semibold text-[#1D1716] mb-1">
                  {'{{LeaderName}} (Chapter Founder / President)'}
                </label>
                <input
                  id="cert-leader-name"
                  type="text"
                  value={leaderName}
                  onChange={(e) => setLeaderName(e.target.value)}
                  className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </>
          )}

          {(templateId === 'individual_hours' ||
            templateId === 'chapter_milestone') && (
            <div className="space-y-1.5">
              <label htmlFor="cert-hours" className="block font-semibold text-[#1D1716]">
                {'{{Hours}}'}
              </label>
              <input
                id="cert-hours"
                type="number"
                min={0}
                step={0.5}
                value={hoursInput}
                onChange={(e) => setHoursInput(e.target.value)}
                className="w-full px-3 py-1.5 font-mono bg-white border border-[#EBD8CE] rounded-lg"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {MILESTONE_THRESHOLDS.map((tier) => (
                  <button
                    key={tier}
                    type="button"
                    onClick={() => setHoursInput(String(tier))}
                    className="px-2 py-0.5 bg-white border border-[#EBD8CE] rounded text-[11px] font-mono text-[#801824] hover:bg-[#FFF0E7]"
                  >
                    {tier}h
                  </button>
                ))}
              </div>
            </div>
          )}

          <div>
            <label htmlFor="cert-date-issued" className="block font-semibold text-[#1D1716] mb-1">
              {'{{Date Issued}}'}
            </label>
            <input
              id="cert-date-issued"
              type="text"
              value={dateIssued}
              onChange={(e) => setDateIssued(e.target.value)}
              className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
            />
          </div>

          <div className="p-3 bg-white border border-[#EBD8CE] rounded-xl space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5E514C]">
              Active Variables Summary
            </p>
            {Object.entries(builtCertificate.resolvedVariables).map(
              ([token, val]) => (
                <div
                  key={token}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <code className="font-mono text-[#801824]">{token}</code>
                  <span className="truncate font-medium text-[#1D1716]">
                    {val}
                  </span>
                </div>
              )
            )}
          </div>

          {isAdmin && onEmailCertificate && (
            <form
              onSubmit={handleSendEmail}
              className="pt-3 border-t border-[#EBD8CE] space-y-2.5"
            >
              <div className="flex items-center gap-1.5 font-semibold text-[#1D1716]">
                <Mail className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                <span>Email Official Certificate</span>
              </div>
              <input
                type="email"
                required
                aria-label="Certificate recipient email"
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                placeholder="recipient@example.com"
                className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
              />
              <button
                type="submit"
                disabled={sendingEmail}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#1D1716] text-white font-semibold rounded-lg hover:bg-[#362C2A] disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {sendingEmail
                    ? 'Sending Certificate...'
                    : emailConfigured
                      ? 'Send Certificate Email'
                      : 'Log & Preview Certificate Email'}
                </span>
              </button>
              {emailStatus && (
                <p className="text-[11px] text-[#14532D] leading-relaxed">
                  {emailStatus}
                </p>
              )}
            </form>
          )}
        </div>

        <div className="lg:col-span-8">
          <CertificateCardPreview certificate={builtCertificate} />
        </div>
      </div>
    </div>
  );
};
