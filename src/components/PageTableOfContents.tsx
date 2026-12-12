import React, { useEffect, useMemo, useState } from 'react';

export interface TocSection {
  id: string;
  number: string;
  label: string;
}

export const ORDERED_TOC_SECTIONS: TocSection[] = [
  { id: 'home', number: '01', label: 'Home' },
  { id: 'reach-map', number: '02', label: 'Reach Map' },
  { id: 'officer-portal', number: '03', label: 'Officer Portal' },
  { id: 'chapters', number: '04', label: 'Start a Chapter' },
  { id: 'partnerships', number: '05', label: 'Partnerships' },
  { id: 'donate', number: '06', label: 'Donate' },
  { id: 'events-competitions', number: '07', label: 'Events & Competitions' },
  { id: 'member-portal', number: '08', label: 'Member Portal' },
  { id: 'published-works', number: '09', label: 'Published Works' },
  { id: 'courses', number: '10', label: 'Courses & Textbook' },
  { id: 'volunteer', number: '11', label: 'Volunteer Sign-Up' },
  { id: 'games-leaderboard', number: '12', label: 'Games & Leaderboard' },
  { id: 'fun-facts-suggestions', number: '13', label: 'Fun Facts & Suggestions' },
];

export function getVisibleTocSections(isOfficer: boolean): TocSection[] {
  const filtered = isOfficer
    ? ORDERED_TOC_SECTIONS
    : ORDERED_TOC_SECTIONS.filter((sec) => sec.id !== 'officer-portal');

  return filtered.map((sec, idx) => ({
    ...sec,
    number: String(idx + 1).padStart(2, '0'),
  }));
}

interface PageTableOfContentsProps {
  isOfficer?: boolean;
}

export const PageTableOfContents: React.FC<PageTableOfContentsProps> = ({
  isOfficer = false,
}) => {
  const [activeId, setActiveId] = useState<string>('home');
  const visibleSections = useMemo(() => getVisibleTocSections(isOfficer), [isOfficer]);

  useEffect(() => {
    let rafId: number | null = null;

    const updateActiveFromScroll = () => {
      rafId = null;
      if (visibleSections.length === 0) return;

      // Account for sticky navbar + TOC bar height
      const scrollThreshold = 170;
      let currentId = visibleSections[0].id;

      // If scrolled near the very bottom of the page, highlight the last visible section
      const docHeight = document.documentElement.scrollHeight;
      const viewportBottom = window.scrollY + window.innerHeight;
      if (docHeight - viewportBottom <= 48) {
        const lastSection = visibleSections[visibleSections.length - 1];
        if (lastSection) {
          setActiveId(lastSection.id);
          return;
        }
      }

      for (const sec of visibleSections) {
        const el = document.getElementById(sec.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top <= scrollThreshold) {
          currentId = sec.id;
        }
      }

      setActiveId(currentId);
    };

    const handleScrollOrResize = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(updateActiveFromScroll);
    };

    updateActiveFromScroll();
    window.addEventListener('scroll', handleScrollOrResize, { passive: true });
    window.addEventListener('resize', handleScrollOrResize, { passive: true });

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', handleScrollOrResize);
      window.removeEventListener('resize', handleScrollOrResize);
    };
  }, [visibleSections]);

  return (
    <nav
      aria-label="Page table of contents"
      className="sticky top-16 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1 lg:flex-wrap overflow-x-auto no-scrollbar snap-x">
        <span className="text-xs font-medium text-[#5E514C] whitespace-nowrap shrink-0 mr-2">
          Sections
        </span>
        {visibleSections.map((sec) => {
          const isActive = activeId === sec.id;
          return (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              onClick={() => setActiveId(sec.id)}
              aria-current={isActive ? 'location' : undefined}
              className={`snap-start inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[34px] text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#FDF2EC] text-[#801824] font-semibold'
                  : 'text-[#5E514C] hover:text-[#1D1716] hover:bg-[#FAF5F2]'
              }`}
            >
              <span
                className={`tabular-nums text-[11px] ${
                  isActive ? 'text-[#801824]' : 'text-[#7A6B66]'
                }`}
              >
                {sec.number}.
              </span>
              <span>{sec.label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
};
