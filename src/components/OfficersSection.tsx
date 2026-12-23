import React from 'react';
import { ArrowRight, ExternalLink, Users } from 'lucide-react';
import { SEED_LEADERSHIP_TEAM } from '../data/seedCatalog';
import { SOCIAL_LINKS } from '../utils/cardioDomain';

interface OfficersSectionProps {
  sectionNumber?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export const OfficersSection: React.FC<OfficersSectionProps> = ({
  sectionNumber = '04',
}) => {
  return (
    <section
      id="officers"
      data-testid="officers-roster"
      className="py-16 sm:py-20 bg-[#FFFFFF] border-t border-[#EBD8CE] scroll-mt-36"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
        <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-5">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-[#801824]">
              <Users className="w-4 h-4" aria-hidden="true" />
              <span>{sectionNumber} · Leadership Team</span>
            </div>
            <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716] tracking-tight">
              Meet Our Officers ({SEED_LEADERSHIP_TEAM.length})
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Our student-led executive board and leadership officers guide chapter
              expansion, cardiovascular research, community outreach, fundraising, and
              local heart-health events across All Hearts United for Health.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <a
              href={SOCIAL_LINKS.instagram.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] text-xs font-semibold text-[#801824] hover:bg-[#FFF0E7] transition-colors whitespace-nowrap"
            >
              <span>Instagram {SOCIAL_LINKS.instagram.handle}</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
            <a
              href="#chapters"
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#801824] text-white text-xs font-semibold hover:bg-[#64121C] transition-colors whitespace-nowrap"
            >
              <span>Start a Chapter</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
          {SEED_LEADERSHIP_TEAM.map((officer, index) => {
            const isExecutiveLead = index < 3;
            return (
              <article
                key={`${officer.name}-${officer.role}`}
                className={`rounded-2xl p-5 sm:p-6 border flex flex-col gap-3.5 transition-colors ${
                  isExecutiveLead
                    ? 'bg-[#FFF5F0] border-[#D9B6A7]'
                    : 'bg-[#FFF9F6] border-[#EBD8CE]'
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    aria-hidden="true"
                    className={`w-11 h-11 rounded-xl flex items-center justify-center font-serif font-semibold text-sm shrink-0 ${
                      isExecutiveLead
                        ? 'bg-[#801824] text-white'
                        : 'bg-[#F5E4DC] text-[#801824] border border-[#E5C8BC]'
                    }`}
                  >
                    {getInitials(officer.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-serif text-lg font-semibold text-[#1D1716] leading-snug">
                      {officer.name}
                    </h3>
                    <p className="text-xs font-semibold text-[#801824] mt-0.5 leading-snug">
                      {officer.role}
                    </p>
                  </div>
                </div>

                <p className="text-sm text-[#4A3E3A] leading-relaxed">
                  {officer.intro}
                </p>

                {officer.initiativeIdea && officer.initiativeIdea !== officer.intro && (
                  <p className="mt-auto pt-3 border-t border-[#EBD8CE]/80 text-xs text-[#5E514C] leading-relaxed">
                    <span className="font-semibold text-[#1D1716]">Focus:</span>{' '}
                    {officer.initiativeIdea}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
};
