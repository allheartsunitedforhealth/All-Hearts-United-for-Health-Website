import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lightbulb } from 'lucide-react';
import type { AppSessionUser, SuggestionCategory } from '../types';
import { validateSuggestionInput } from '../utils/cardioDomain';

interface SuggestionsSectionProps {
  user: AppSessionUser | null;
  onSubmitSuggestion: (input: {
    authorName: string;
    authorEmail: string;
    category: SuggestionCategory;
    title: string;
    details: string;
    researchCitation: string;
  }) => Promise<{ deliveryStatus: 'queued' | 'emailed' }>;
  sectionNumber?: string;
}

const CATEGORIES: SuggestionCategory[] = [
  'Research-Backed Fun Fact',
  'Community Event Idea',
  'Volunteer Catalog Addition',
];

export const SuggestionsSection: React.FC<SuggestionsSectionProps> = ({
  user,
  onSubmitSuggestion,
  sectionNumber = '12',
}) => {
  const [category, setCategory] = useState<SuggestionCategory>(
    'Research-Backed Fun Fact'
  );
  const [authorName, setAuthorName] = useState(user?.displayName || '');
  const [authorEmail, setAuthorEmail] = useState(user?.email || '');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');
  const [researchCitation, setResearchCitation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (user?.displayName && !authorName) setAuthorName(user.displayName);
    if (user?.email && !authorEmail) setAuthorEmail(user.email);
  }, [user?.displayName, user?.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmation(null);

    const err = validateSuggestionInput({
      authorName,
      authorEmail,
      category,
      title,
      details,
      researchCitation,
    });
    if (err) {
      setError(err);
      return;
    }

    setIsSubmitting(true);
    try {
      await onSubmitSuggestion({
        authorName,
        authorEmail,
        category,
        title,
        details,
        researchCitation,
      });
      setTitle('');
      setDetails('');
      setResearchCitation('');
      setConfirmation(
        category === 'Research-Backed Fun Fact'
          ? 'Thank you! Your fun fact suggestion was emailed immediately to Yuvi, Vini, and Nikhil (Fun Fact Portal).'
          : 'Thank you! Your suggestion was emailed immediately to Yuvi & Vini for review.'
      );
    } catch (submitErr) {
      setError(
        submitErr instanceof Error ? submitErr.message : 'Unable to submit suggestion.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <section id="suggestions" className="scroll-mt-32 py-14 sm:py-20 bg-[#FDF2EC]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] tabular-nums">
              {sectionNumber}. Fun Facts &amp; Suggestions
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Suggest Fun Facts, Events &amp; Volunteer Ideas
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Share a heart health fun fact, suggest a community event, or propose a new volunteer activity. Fun facts go to Nikhil for review, and event or volunteer ideas go to Yuvi &amp; Vini.
            </p>
            <ul className="space-y-2.5 pt-2 text-xs text-[#5E514C]">
              <li>
                <strong className="text-[#1D1716]">Research-Backed Fun Facts:</strong> Include an AHA, ACC, NIH/NHLBI, or peer-reviewed journal citation.
              </li>
              <li>
                <strong className="text-[#1D1716]">Community Event Ideas:</strong> Walkathons, campus CPR nights, or multilingual heart pamphlets.
              </li>
              <li>
                <strong className="text-[#1D1716]">Volunteer Catalog Additions:</strong> Activities members would love to lead or earn hours for.
              </li>
            </ul>
          </div>

          <form
            onSubmit={handleSubmit}
            className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-8 space-y-4"
          >
            <div className="flex items-center gap-2 mb-1">
              <Lightbulb className="w-5 h-5 text-[#801824]" aria-hidden="true" />
              <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                Submit a Suggestion
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-1 p-1 bg-[#FDF2EC] rounded-lg">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`py-2.5 px-2.5 min-h-[44px] text-xs font-semibold rounded-md transition-colors ${
                    category === cat
                      ? 'bg-white text-[#1D1716] shadow-xs'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sugg-name" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Name
                </label>
                <input
                  id="sugg-name"
                  type="text"
                  required
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="sugg-email" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Email Address (required so officers can follow up) *
                </label>
                <input
                  id="sugg-email"
                  type="email"
                  required
                  value={authorEmail}
                  onChange={(e) => setAuthorEmail(e.target.value)}
                  placeholder="jane.doe@example.com"
                  className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="sugg-title" className="block text-xs font-semibold text-[#1D1716] mb-1">
                Suggestion Headline
              </label>
              <input
                id="sugg-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  category === 'Research-Backed Fun Fact'
                    ? 'e.g. Resting heart rate recovery after aerobic training'
                    : 'e.g. Multilingual blood pressure wallet cards for clinics'
                }
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="sugg-details" className="block text-xs font-semibold text-[#1D1716] mb-1">
                Details
              </label>
              <textarea
                id="sugg-details"
                rows={3}
                required
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Write the fun fact, event format, or volunteer activity description..."
                className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div>
              <label htmlFor="sugg-citation" className="block text-xs font-semibold text-[#1D1716] mb-1">
                Research Source / Citation{' '}
                {category === 'Research-Backed Fun Fact' ? '(required)' : '(optional)'}
              </label>
              <input
                id="sugg-citation"
                type="text"
                required={category === 'Research-Backed Fun Fact'}
                value={researchCitation}
                onChange={(e) => setResearchCitation(e.target.value)}
                placeholder="e.g. Circulation (2025), DOI or AHA/NHLBI publication"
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
              className="px-6 py-2.5 bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? 'Submitting...' : 'Submit Suggestion'}
            </button>
          </form>
        </div>
      </div>
    </section>
  );
};
