import React, { useState } from 'react';
import { Building2, CheckCircle2, Clock3, MapPin, ShieldCheck, Users } from 'lucide-react';
import type { ChapterDirectoryEntry } from '../types';
import { SEED_LEADERSHIP_TEAM } from '../data/seedCatalog';
import { SOCIAL_LINKS, validateChapterApplicationInput } from '../utils/cardioDomain';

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
}

export const ChaptersSection: React.FC<ChaptersSectionProps> = ({
  chapters,
  onSubmitChapter,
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

  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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
      className="scroll-mt-20 py-12 sm:py-20 bg-[#FDF2EC] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10 sm:space-y-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          {/* Left Column: Simple Chapter Directory */}
          <div className="lg:col-span-6 space-y-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-[#801824] mb-2">
                09. Start a Chapter
              </p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]">
                Launch a Local All Hearts United Chapter
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#5E514C] leading-relaxed">
                Start a high school, university, or community chapter in your city. Proposed chapters require a confirmed faculty or community sponsor and clear initiative ideas for review.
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
                          className={`text-xs font-mono font-semibold uppercase tracking-wider px-2.5 py-1 rounded-md border ${
                            chapter.status === 'approved'
                              ? 'bg-[#14532D]/8 border-[#14532D]/25 text-[#14532D]'
                              : chapter.status === 'declined'
                                ? 'bg-[#FDF2EC] border-[#EBD8CE] text-[#5E514C]'
                                : 'bg-[#FFF0E7] border-[#F7B99B] text-[#801824]'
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
              All fields are reviewed before approval to ensure every new chapter has a verified sponsor and mission-aligned community initiatives.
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
