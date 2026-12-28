import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lightbulb, Lock, UserPlus } from 'lucide-react';
import type { AppSessionUser, SuggestionCategory } from '../types';
import { validateSuggestionInput } from '../utils/cardioDomain';

interface SuggestionsSectionProps {
  user: AppSessionUser | null;
  onOpenAuthModal?: (mode?: 'signup' | 'existing') => void;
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
  onOpenAuthModal,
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
    if (user) {
      setAuthorName(user.displayName || '');
      setAuthorEmail(user.email || '');
    } else {
      setAuthorName('');
      setAuthorEmail('');
    }
  }, [user?.uid, user?.displayName, user?.email]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmation(null);

    if (!user) {
      setError('Please sign in or join as a member to submit a fun fact or suggestion.');
      onOpenAuthModal?.('signup');
      return;
    }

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
          ? 'Thank you! Your fun fact suggestion was emailed immediately to Yuvi, Vini, and Nikhil (Fun Fact Portal). We will credit and email you if it is featured!'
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
              Members can share a heart health fun fact, suggest a community event, or propose a new volunteer activity. Fun facts go to Nikhil for review, and event or volunteer ideas go to Yuvi &amp; Vini.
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

          {!user ? (
            <div
              data-testid="suggestions-members-only"
              className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-6 sm:p-10 space-y-5"
            >
              <div className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#FDF2EC] text-[#801824]">
                <Lock className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-2">
                <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
                  Members Only · Join or Sign In to Suggest
                </h3>
                <p className="text-sm text-[#5E514C] leading-relaxed max-w-xl">
                  Only registered All Hearts United for Health members can submit fun facts, event ideas, or volunteer suggestions. Signing in lets us give you public credit on the homepage and email you whenever your fun fact is featured.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenAuthModal?.('signup')}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] transition-colors"
                >
                  <UserPlus className="w-4 h-4" aria-hidden="true" />
                  <span>Join as a Member (Free)</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAuthModal?.('existing')}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] text-sm font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <span>Sign In</span>
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-8 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 mb-1">
                <div className="flex items-center gap-2">
                  <Lightbulb className="w-5 h-5 text-[#801824]" aria-hidden="true" />
                  <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                    Submit a Suggestion
                  </h3>
                </div>
                <p className="text-[11px] text-[#5E514C]">
                  Posting as <strong className="text-[#1D1716]">{user.displayName}</strong> ({user.email})
                </p>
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
                    Your Name (for public credit)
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
                    Member Email Address
                  </label>
                  <input
                    id="sugg-email"
                    type="email"
                    required
                    readOnly
                    value={authorEmail}
                    className="w-full px-3.5 py-2 text-sm bg-[#FDF2EC]/70 border border-[#EBD8CE] rounded-lg text-[#5E514C]"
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
          )}
        </div>
      </div>
    </section>
  );
};
