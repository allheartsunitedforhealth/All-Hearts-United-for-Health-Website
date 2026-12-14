import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock3,
  Copy,
  Download,
  ExternalLink,
  FileText,
  MapPin,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import type { ChapterDirectoryEntry } from '../types';
import { SEED_LEADERSHIP_TEAM } from '../data/seedCatalog';
import {
  ADMIN_EMAIL,
  SOCIAL_LINKS,
  validateChapterApplicationInput,
} from '../utils/cardioDomain';

interface ChaptersSectionProps {
  chapters: ChapterDirectoryEntry[];
  onSubmitChapter: (input: {
    applicantName: string;
    applicantEmail: string;
    chapterName: string;
    location: string;
    hasSponsor: boolean;
    sponsorName: string;
    sponsorAffiliation: string;
    sponsorEmail: string;
    ideasAndOfferings: string;
  }) => Promise<{
    id: string;
    directoryEntry: ChapterDirectoryEntry;
    deliveryStatus: 'queued' | 'emailed';
  }>;
  sectionNumber?: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const ChaptersSection: React.FC<ChaptersSectionProps> = ({
  chapters,
  onSubmitChapter,
  sectionNumber = '03',
}) => {
  const [applicantName, setApplicantName] = useState('');
  const [applicantEmail, setApplicantEmail] = useState('');
  const [chapterName, setChapterName] = useState('');
  const [location, setLocation] = useState('');
  const [hasSponsor, setHasSponsor] = useState(false);
  const [sponsorName, setSponsorName] = useState('');
  const [sponsorAffiliation, setSponsorAffiliation] = useState('');
  const [sponsorEmail, setSponsorEmail] = useState('');
  const [ideasAndOfferings, setIdeasAndOfferings] = useState('');

  // Custom editable overrides for Sponsor Pitch Brochure Kit (falls back cleanly to chapter form inputs)
  const [brochureTagline, setBrochureTagline] = useState(
    'Empowering youth leaders to advance cardiovascular literacy, CPR education, and preventive outreach.'
  );
  const [brochureCustomSponsor, setBrochureCustomSponsor] = useState('');
  const [brochureCustomPitch, setBrochureCustomPitch] = useState('');
  const [brochureCustomBenefits, setBrochureCustomBenefits] = useState(
    '• Zero membership or chapter fees ever\n• Verified community service hours (50–500h milestone certificates)\n• Access to published research, creative STEM competitions, and international leadership'
  );
  const [brochureFeedback, setBrochureFeedback] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const effectiveChapterTitle =
    chapterName.trim() || 'Your School / Community Heart Chapter';
  const effectiveLocation = location.trim() || 'Your City, State, Country';
  const effectiveFounder = applicantName.trim() || 'Student Chapter Founder';
  const effectiveFounderEmail = applicantEmail.trim() || ADMIN_EMAIL;
  const effectiveTargetSponsor =
    brochureCustomSponsor.trim() ||
    [sponsorName.trim(), sponsorAffiliation.trim()].filter(Boolean).join(' · ') ||
    'Prospective Faculty Advisor / Community Sponsor';
  const effectivePitch =
    brochureCustomPitch.trim() ||
    ideasAndOfferings.trim() ||
    'Host hands-only CPR workshops, student research & infographic campaigns, hospital get-well card drives, and local AED awareness initiatives.';

  const buildBrochurePlainText = () =>
    [
      `ALL HEARTS UNITED FOR HEALTH — SPONSOR PITCH BROCHURE`,
      `======================================================`,
      `Chapter Proposal: ${effectiveChapterTitle}`,
      `Location: ${effectiveLocation}`,
      `Proposed Founder: ${effectiveFounder} (${effectiveFounderEmail})`,
      `Prepared For: ${effectiveTargetSponsor}`,
      ``,
      `OUR MISSION`,
      brochureTagline,
      ``,
      `PROPOSED LOCAL CHAPTER INITIATIVES`,
      effectivePitch,
      ``,
      `WHY SPONSOR THIS CHAPTER?`,
      brochureCustomBenefits,
      ``,
      `GLOBAL IMPACT & CREDIBILITY`,
      `• Youth-led international nonprofit founded by Pari Desai`,
      `• Verified service hours & official 50–500 hour certificates`,
      `• Open access to research publishing, competitions, and community drives`,
      ``,
      `LET'S PARTNER`,
      `Contact ${effectiveFounder} at ${effectiveFounderEmail} or National HQ at ${ADMIN_EMAIL}`,
    ].join('\n');

  const buildSponsorOutreachEmail = () =>
    [
      `Subject: Partnership & Faculty Sponsorship Invitation — ${effectiveChapterTitle}`,
      ``,
      `Dear ${brochureCustomSponsor.trim() || sponsorName.trim() || 'Faculty Advisor / Community Sponsor'},`,
      ``,
      `I am writing to invite you to serve as the faculty/community sponsor for a new local chapter of All Hearts United for Health (${effectiveChapterTitle}) in ${effectiveLocation}.`,
      ``,
      `What our chapter aims to bring to our community:`,
      effectivePitch,
      ``,
      `Why partnering with All Hearts United is rewarding and low-lift:`,
      brochureCustomBenefits,
      ``,
      `Would you be open to a brief 10-minute chat this week so I can share our chapter brochure and sponsorship form?`,
      ``,
      `Warm regards,`,
      effectiveFounder,
      effectiveFounderEmail,
    ].join('\n');

  const copyTextToClipboard = async (text: string, message: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setBrochureFeedback(message);
    } catch {
      setBrochureFeedback(message);
    }
  };

  const handleDownloadPrintableBrochure = () => {
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(effectiveChapterTitle)} — Sponsor Pitch Brochure</title>
<style>
  body { font-family: Georgia, serif; background: #FFF9F6; color: #1D1716; margin: 0; padding: 32px; }
  .sheet { max-width: 820px; margin: 0 auto; background: #FFFFFF; border: 2px solid #EBD8CE; border-radius: 20px; overflow: hidden; }
  .hero { background: linear-gradient(135deg, #801824 0%, #C93262 100%); color: #FFFFFF; padding: 32px; }
  .eyebrow { font-family: Arial, sans-serif; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; opacity: 0.9; margin: 0 0 8px; }
  h1 { margin: 0 0 8px; font-size: 30px; line-height: 1.2; }
  .sub { font-family: Arial, sans-serif; font-size: 14px; opacity: 0.95; margin: 0; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; padding: 28px 32px; }
  .card { background: #FFF9F6; border: 1px solid #EBD8CE; border-radius: 14px; padding: 18px; }
  .card h2 { font-family: Arial, sans-serif; font-size: 12px; text-transform: uppercase; letter-spacing: 0.1em; color: #801824; margin: 0 0 10px; }
  .card p, .card pre { font-family: Arial, sans-serif; font-size: 13px; line-height: 1.6; color: #1D1716; margin: 0; white-space: pre-wrap; }
  .footer { background: #FDF2EC; border-top: 1px solid #EBD8CE; padding: 20px 32px; font-family: Arial, sans-serif; font-size: 12px; color: #5E514C; display: flex; justify-content: space-between; flex-wrap: wrap; gap: 12px; }
  @media print { body { background: #FFFFFF; padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="hero">
      <p class="eyebrow">All Hearts United for Health · Chapter Sponsor Pitch</p>
      <h1>${escapeHtml(effectiveChapterTitle)}</h1>
      <p class="sub">${escapeHtml(effectiveLocation)} · Prepared for ${escapeHtml(effectiveTargetSponsor)}</p>
    </div>
    <div class="grid">
      <div class="card">
        <h2>Our Mission &amp; Vision</h2>
        <p>${escapeHtml(brochureTagline)}</p>
      </div>
      <div class="card">
        <h2>Local Chapter Initiatives</h2>
        <p>${escapeHtml(effectivePitch)}</p>
      </div>
      <div class="card">
        <h2>Why Sponsor Our Chapter</h2>
        <pre>${escapeHtml(brochureCustomBenefits)}</pre>
      </div>
      <div class="card">
        <h2>Chapter Lead Contact</h2>
        <p><strong>Founder:</strong> ${escapeHtml(effectiveFounder)}<br/><strong>Email:</strong> ${escapeHtml(effectiveFounderEmail)}<br/><strong>National HQ:</strong> ${escapeHtml(ADMIN_EMAIL)}</p>
      </div>
    </div>
    <div class="footer">
      <span>100% Free Youth Nonprofit · Open Print (Ctrl/Cmd + P) to Save as PDF</span>
      <span>${escapeHtml(SOCIAL_LINKS.instagram.handle)}</span>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${effectiveChapterTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'all-hearts-united'}-sponsor-brochure.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setBrochureFeedback(
      'Downloaded printable Sponsor Pitch Brochure (.html) — open in any browser and Print -> Save as PDF!'
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmation(null);

    const validationErr = validateChapterApplicationInput({
      applicantName,
      applicantEmail,
      chapterName,
      location,
      hasSponsor,
      sponsorName,
      sponsorAffiliation,
      sponsorEmail,
      ideasAndOfferings,
    });
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await onSubmitChapter({
        applicantName,
        applicantEmail,
        chapterName,
        location,
        hasSponsor,
        sponsorName,
        sponsorAffiliation,
        sponsorEmail,
        ideasAndOfferings,
      });

      setApplicantName('');
      setApplicantEmail('');
      setChapterName('');
      setLocation('');
      setHasSponsor(false);
      setSponsorName('');
      setSponsorAffiliation('');
      setSponsorEmail('');
      setIdeasAndOfferings('');

      setConfirmation(
        result.deliveryStatus === 'emailed'
          ? `Chapter application "${result.directoryEntry.chapterName}" was submitted for review and emailed to allheartsunited.official@gmail.com.`
          : `Chapter application "${result.directoryEntry.chapterName}" was submitted to our team for review.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit chapter application.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section
      id="chapters"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FDF2EC] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10 sm:space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column: Simple Chapter Directory */}
          <div className="lg:col-span-6 space-y-6">
            <div>
              <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] mb-2 tabular-nums">
                {sectionNumber}. Start a Chapter
              </p>
              <h2
                className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
                style={{ textWrap: 'balance' }}
              >
                Bring All Hearts United to Your School or City
              </h2>
              <p className="mt-2.5 text-sm sm:text-base text-[#5E514C] leading-relaxed">
                Start a high school, university, or community chapter where you live. Share your faculty or community sponsor details and outreach ideas below.
              </p>
            </div>

            {/* Chapter Directory */}
            <div
              data-testid="chapter-directory-list"
              className="bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-4 border-b border-[#EBD8CE] bg-[#FFF9F6] flex items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <Clock3 className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                  <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                    Chapter Directory
                  </h3>
                </div>
                <span className="font-mono text-xs text-[#5E514C] tabular-nums">
                  {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
                </span>
              </div>

              {chapters.length === 0 ? (
                <div className="p-5 sm:p-6 text-sm text-[#5E514C] space-y-1.5">
                  <p className="font-medium text-[#1D1716]">
                    No active chapters listed yet.
                  </p>
                  <p className="text-xs">
                    Interested in launching a local All Hearts United chapter at your school or in your community? Submit an application on the right to get started.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EBD8CE]">
                  {chapters.map((chapter) => (
                    <article key={chapter.id} className="p-4 sm:p-5 space-y-2">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <h4 className="font-serif text-lg font-semibold text-[#1D1716]">
                            {chapter.chapterName}
                          </h4>
                          <p className="text-xs text-[#5E514C] flex items-center gap-1.5 mt-0.5">
                            <MapPin className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                            <span>{chapter.location}</span>
                          </p>
                        </div>
                        <span
                          className={`text-xs font-mono font-semibold uppercase tracking-wider shrink-0 ${
                            chapter.status === 'approved'
                              ? 'text-[#14532D]'
                              : chapter.status === 'declined'
                                ? 'text-[#5E514C]'
                                : 'text-[#801824]'
                          }`}
                        >
                          {chapter.status === 'approved'
                            ? 'Approved Chapter'
                            : chapter.status === 'declined'
                              ? 'Declined'
                              : 'Pending Approval'}
                        </span>
                      </div>

                      <p className="text-xs text-[#5E514C]">
                        <strong className="text-[#1D1716]">Founder &amp; Chapter President:</strong>{' '}
                        {chapter.founderName || 'Chapter Founder'}
                      </p>
                      <p className="text-xs text-[#5E514C]">
                        <strong className="text-[#1D1716]">Sponsor:</strong>{' '}
                        {chapter.sponsorSummary}
                      </p>
                      <p className="text-xs text-[#5E514C] leading-relaxed">
                        <strong className="text-[#1D1716]">Ideas &amp; What They Offer:</strong>{' '}
                        {chapter.ideasAndOfferings}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Start a Chapter Application Form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-8 space-y-4"
          >
            <div className="flex items-center gap-2 mb-1">
              <Building2 className="w-5 h-5 text-[#801824]" aria-hidden="true" />
              <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                Start a Chapter Application
              </h3>
            </div>
            <p className="text-xs text-[#5E514C]">
              All fields are reviewed before approval to ensure every new chapter has a verified sponsor and mission-aligned community initiatives. Need to pitch a faculty advisor first? Customize our Sponsor Brochure Kit right below.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="chap-applicant" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Name (Chapter Founder)
                </label>
                <input
                  id="chap-applicant"
                  type="text"
                  required
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="chap-email" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Email Address
                </label>
                <input
                  id="chap-email"
                  type="email"
                  required
                  value={applicantEmail}
                  onChange={(e) => setApplicantEmail(e.target.value)}
                  placeholder="jane.doe@example.com"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="chap-name" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Proposed Chapter Name
                </label>
                <input
                  id="chap-name"
                  type="text"
                  required
                  value={chapterName}
                  onChange={(e) => setChapterName(e.target.value)}
                  placeholder="Central High School Heart Chapter"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="chap-location" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Chapter Location (City, State, Country)
                </label>
                <input
                  id="chap-location"
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Allen, TX, United States"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            {/* Sponsor Requirement Block */}
            <div className="p-4 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#801824]">
                <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                <span>Sponsor Confirmation Required</span>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#1D1716] cursor-pointer">
                <input
                  id="chap-has-sponsor"
                  type="checkbox"
                  checked={hasSponsor}
                  onChange={(e) => setHasSponsor(e.target.checked)}
                  className="mt-0.5 accent-[#801824]"
                />
                <span>
                  I confirm this chapter has a dedicated faculty advisor, clinician, or community sponsor.
                </span>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="chap-sponsor-name" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Sponsor Name
                  </label>
                  <input
                    id="chap-sponsor-name"
                    type="text"
                    required
                    value={sponsorName}
                    onChange={(e) => setSponsorName(e.target.value)}
                    placeholder="Dr. Alex Rivera"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="chap-sponsor-role" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Role / School Affiliation
                  </label>
                  <input
                    id="chap-sponsor-role"
                    type="text"
                    required
                    value={sponsorAffiliation}
                    onChange={(e) => setSponsorAffiliation(e.target.value)}
                    placeholder="Biology Faculty Advisor"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="chap-sponsor-email" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Sponsor Email
                  </label>
                  <input
                    id="chap-sponsor-email"
                    type="email"
                    required
                    value={sponsorEmail}
                    onChange={(e) => setSponsorEmail(e.target.value)}
                    placeholder="sponsor@school.edu"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div>
              <label htmlFor="chap-ideas" className="block text-xs font-semibold text-[#1D1716] mb-1">
                Ideas &amp; What Your Chapter Offers (for Strong Mission Connection)
              </label>
              <textarea
                id="chap-ideas"
                rows={3}
                required
                value={ideasAndOfferings}
                onChange={(e) => setIdeasAndOfferings(e.target.value)}
                placeholder="Describe planned cardiovascular workshops, hospital get-well card drives, AED mapping campaigns, or local school/community partnerships..."
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs text-[#801824]">
                {error}
              </p>
            )}
            {confirmation && (
              <div
                role="status"
                className="p-3 rounded-lg bg-[#14532D]/8 border border-[#14532D]/20 text-xs text-[#14532D] flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{confirmation}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-2.5 px-6 bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
            >
              {isSubmitting
                ? 'Submitting Chapter Application...'
                : 'Submit Chapter Application'}
            </button>
          </form>
        </div>

        {/* Editable Sponsor Pitch Brochure Builder & Canva Kit */}
        <div
          data-testid="sponsor-brochure-builder"
          className="bg-white border border-[#EBD8CE] rounded-2xl p-5 sm:p-8 space-y-6"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-[#EBD8CE] pb-5">
            <div className="space-y-1 max-w-2xl">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-[#801824]">
                <FileText className="w-4 h-4" aria-hidden="true" />
                <span>Editable Sponsor Pitch Brochure &amp; Canva Kit</span>
              </div>
              <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
                Customize &amp; Send Your Sponsor Pitch Brochure
              </h3>
              <p className="text-xs sm:text-sm text-[#5E514C] leading-relaxed">
                Tailor the brochure sections below (synced automatically with your chapter application fields above), open Canva with your custom pitch copied to clipboard, or download a ready-to-print HTML/PDF brochure to pitch faculty advisors and community sponsors.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <a
                href="https://www.canva.com/create/brochures/"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() =>
                  void copyTextToClipboard(
                    buildBrochurePlainText(),
                    'Your customized brochure copy was copied! Paste it straight into Canva.'
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#C93262] text-white text-xs font-semibold rounded-lg hover:bg-[#B02652] transition-colors"
              >
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>Customize in Canva</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>

              <button
                type="button"
                onClick={handleDownloadPrintableBrochure}
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] transition-colors"
              >
                <Download className="w-4 h-4" aria-hidden="true" />
                <span>Download Printable Brochure (.html)</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  void copyTextToClipboard(
                    buildSponsorOutreachEmail(),
                    'Sponsor outreach email copied! Paste it into your email app to pitch your sponsor.'
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors"
              >
                <Copy className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                <span>Copy Sponsor Pitch Email</span>
              </button>
            </div>
          </div>

          {brochureFeedback && (
            <div
              role="status"
              className="p-3 rounded-xl bg-[#14532D]/10 border border-[#14532D]/25 text-xs font-medium text-[#14532D] flex items-center justify-between gap-3"
            >
              <span>{brochureFeedback}</span>
              <button
                type="button"
                onClick={() => setBrochureFeedback(null)}
                className="underline font-semibold"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Editable Brochure Controls */}
            <div className="lg:col-span-5 space-y-3 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#801824]">
                Edit Brochure Fields Live
              </p>

              <div>
                <label htmlFor="brochure-sponsor-target" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Target Sponsor / Advisor Name
                </label>
                <input
                  id="brochure-sponsor-target"
                  type="text"
                  value={brochureCustomSponsor}
                  onChange={(e) => setBrochureCustomSponsor(e.target.value)}
                  placeholder={effectiveTargetSponsor}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="brochure-tagline" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Mission Headline
                </label>
                <input
                  id="brochure-tagline"
                  type="text"
                  value={brochureTagline}
                  onChange={(e) => setBrochureTagline(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="brochure-pitch" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Proposed Chapter Initiatives &amp; Impact Pitch
                </label>
                <textarea
                  id="brochure-pitch"
                  rows={3}
                  value={brochureCustomPitch}
                  onChange={(e) => setBrochureCustomPitch(e.target.value)}
                  placeholder={effectivePitch}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="brochure-benefits" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Sponsor &amp; Student Benefits (Bullet Points)
                </label>
                <textarea
                  id="brochure-benefits"
                  rows={4}
                  value={brochureCustomBenefits}
                  onChange={(e) => setBrochureCustomBenefits(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            {/* Live Branded Brochure Preview */}
            <div className="lg:col-span-7 border border-[#EBD8CE] rounded-2xl overflow-hidden shadow-xs bg-white">
              <div className="bg-gradient-to-r from-[#6D131D] to-[#982032] text-white p-6 space-y-1.5">
                <p className="text-[11px] font-mono uppercase tracking-widest text-white/90">
                  All Hearts United for Health · Official Chapter Proposal
                </p>
                <h4 className="font-serif text-2xl sm:text-3xl font-semibold leading-tight">
                  {effectiveChapterTitle}
                </h4>
                <p className="text-xs text-white/90">
                  {effectiveLocation} · Prepared for {effectiveTargetSponsor}
                </p>
              </div>

              <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-4 bg-[#FFF9F6]">
                <div className="bg-white border border-[#EBD8CE] rounded-xl p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                    Why All Hearts United
                  </p>
                  <p className="text-xs text-[#1D1716] leading-relaxed">
                    {brochureTagline}
                  </p>
                </div>

                <div className="bg-white border border-[#EBD8CE] rounded-xl p-4 space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                    Planned Chapter Impact
                  </p>
                  <p className="text-xs text-[#1D1716] leading-relaxed">
                    {effectivePitch}
                  </p>
                </div>

                <div className="bg-white border border-[#EBD8CE] rounded-xl p-4 space-y-1.5 sm:col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                    Benefits for Advisors, Sponsors &amp; Students
                  </p>
                  <p className="text-xs text-[#1D1716] leading-relaxed whitespace-pre-line">
                    {brochureCustomBenefits}
                  </p>
                </div>
              </div>

              <div className="px-6 py-3.5 bg-[#FDF2EC] border-t border-[#EBD8CE] flex flex-wrap items-center justify-between gap-2 text-xs text-[#5E514C]">
                <span>
                  <strong className="text-[#1D1716]">Chapter Lead:</strong> {effectiveFounder} ({effectiveFounderEmail})
                </span>
                <span className="font-mono text-[#801824]">100% Free Youth Nonprofit</span>
              </div>
            </div>
          </div>
        </div>

        {/* Founder & Executive Officer Roster (Synced with Official Sheet & Instagram) */}
        <div
          id="officers"
          data-testid="officers-roster"
          className="bg-white border border-[#EBD8CE] rounded-2xl p-6 space-y-4 scroll-mt-24"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EBD8CE] pb-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#801824]">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>
                Founder &amp; Executive Officers ({SEED_LEADERSHIP_TEAM.length})
              </span>
            </div>
            <a
              href={SOCIAL_LINKS.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs font-semibold text-[#801824] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Instagram {SOCIAL_LINKS.instagram.handle} &rarr;
            </a>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            {SEED_LEADERSHIP_TEAM.map((officer) => (
              <div
                key={`${officer.name}-${officer.role}`}
                className="p-3.5 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE]/80"
              >
                <p className="font-semibold text-[#1D1716]">
                  {officer.name}{' '}
                  <span className="text-[#801824]">· {officer.role}</span>
                </p>
                <p className="text-[#5E514C] mt-1 leading-relaxed">
                  {officer.initiativeIdea}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};
