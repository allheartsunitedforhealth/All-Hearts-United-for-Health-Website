import React, { useState } from 'react';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { PublishedWork } from '../types';

interface PublishedWorksSectionProps {
  works: PublishedWork[];
  isAdmin: boolean;
  onUnpublish: (workId: string) => Promise<void>;
}

export const PublishedWorksSection: React.FC<PublishedWorksSectionProps> = ({
  works,
  isAdmin,
  onUnpublish,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const safeIndex = works.length > 0 ? activeIndex % works.length : 0;
  const activeWork = works[safeIndex] || null;

  const handlePrev = () => {
    if (works.length === 0) return;
    setActiveIndex((prev) => (prev - 1 + works.length) % works.length);
  };

  const handleNext = () => {
    if (works.length === 0) return;
    setActiveIndex((prev) => (prev + 1) % works.length);
  };

  return (
    <section
      id="published-works"
      data-testid="published-works-section"
      className="scroll-mt-20 py-12 sm:py-20 bg-[#FFFFFF] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 sm:space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#801824] mb-2">
              06. Published Works
            </p>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]">
              Published Works
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Community-authored research articles, essays, and cardiovascular impact statements shared with explicit author permission and accepted copyright licensing.
            </p>
          </div>

          <a
            href="#member-portal"
            className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:border-[#801824] hover:text-[#801824] transition-colors shrink-0 self-start md:self-auto"
          >
            <BookOpen className="w-4 h-4 text-[#801824]" aria-hidden="true" />
            <span>Submit Research or Essay &rarr;</span>
          </a>
        </div>

        {!activeWork ? (
          <div
            data-testid="published-works-coming-soon"
            className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-5 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5 sm:gap-6"
          >
            <div className="space-y-2 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2.5">
                <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                  Published Works — Coming Soon
                </h3>
                <span className="px-2.5 py-1 bg-white border border-[#EBD8CE] rounded-md text-[10px] font-mono font-semibold uppercase tracking-widest text-[#801824]">
                  Coming Soon
                </span>
              </div>
              <p className="text-sm text-[#5E514C] leading-relaxed">
                Member research articles, health disparity essays, and personal stories that opt in to website publication and accept our Copyright Terms &amp; Conditions will appear here once published by our founder team.
              </p>
            </div>
            <a
              href="#member-portal"
              className="w-full sm:w-auto text-center px-5 py-2.5 min-h-[44px] inline-flex items-center justify-center bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] transition-colors shrink-0 self-start sm:self-center"
            >
              Submit &amp; Opt In
            </a>
          </div>
        ) : (
          <div className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl overflow-hidden">
            {/* Slide Deck Header Bar */}
            <div className="px-4 sm:px-6 py-4 bg-white border-b border-[#EBD8CE] flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <span className="font-mono font-semibold text-[#1D1716] tabular-nums">
                  Slide {safeIndex + 1} / {works.length}
                </span>
                <span aria-hidden="true" className="text-[#5E514C]">
                  ·
                </span>
                <span className="font-semibold text-[#801824]">{activeWork.category}</span>
                <span aria-hidden="true" className="text-[#5E514C]">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-[#14532D] font-medium">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Author-Licensed</span>
                </span>
              </div>

              <div className="flex items-center gap-2">
                {isAdmin && (
                  <button
                    type="button"
                    disabled={removingId === activeWork.id}
                    onClick={async () => {
                      setRemovingId(activeWork.id);
                      try {
                        await onUnpublish(activeWork.id);
                        setActiveIndex(0);
                      } finally {
                        setRemovingId(null);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7] disabled:opacity-60"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{removingId === activeWork.id ? 'Removing...' : 'Unpublish'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handlePrev}
                  aria-label="Previous published work slide"
                  className="p-2 border border-[#EBD8CE] bg-white rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleNext}
                  aria-label="Next published work slide"
                  className="p-2 border border-[#EBD8CE] bg-white rounded-lg hover:bg-[#FDF2EC] transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Active Published Work Slide Body */}
            <div className="p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-[#EBD8CE] pb-4">
                <div className="space-y-1">
                  <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
                    {activeWork.title}
                  </h3>
                  <p className="text-xs text-[#5E514C]">
                    By <strong className="text-[#1D1716]">{activeWork.authorDisplay}</strong> · Published{' '}
                    <span className="font-mono">{activeWork.publishedAtIso.slice(0, 10)}</span>
                  </p>
                </div>
                {activeWork.projectUrl && (
                  <a
                    href={activeWork.projectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:border-[#801824] shrink-0 self-start"
                  >
                    <span>Open Full Document</span>
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
              </div>

              {activeWork.content ? (
                <div className="bg-white border border-[#EBD8CE] rounded-xl p-5 sm:p-6 max-h-96 overflow-y-auto">
                  <p className="text-sm text-[#1D1716] leading-relaxed whitespace-pre-line">
                    {activeWork.content}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-[#5E514C]">
                  Submitted via external link. Open the full document above to read.
                </p>
              )}

              {works.length > 1 && (
                <div className="pt-2 flex flex-wrap gap-2">
                  {works.map((work, idx) => (
                    <button
                      key={work.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`px-3 py-1.5 text-xs rounded-lg border transition-colors text-left max-w-[240px] truncate ${
                        idx === safeIndex
                          ? 'bg-[#801824] text-white border-[#801824] font-semibold'
                          : 'bg-white text-[#5E514C] border-[#EBD8CE] hover:text-[#1D1716]'
                      }`}
                    >
                      {String(idx + 1).padStart(2, '0')}. {work.title}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
