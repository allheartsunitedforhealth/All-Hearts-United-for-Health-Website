import React, { useEffect, useState } from 'react';

export interface TocSection {
  id: string;
  number: string;
  label: string;
}

export const ORDERED_TOC_SECTIONS: TocSection[] = [
  { id: 'home', number: '01', label: 'Home' },
  { id: 'events-competitions', number: '02', label: 'Events & Competitions' },
  { id: 'research-submissions', number: '03', label: 'Research & Submissions' },
  { id: 'games-leaderboard', number: '04', label: 'Games & Leaderboard' },
  { id: 'fun-facts-suggestions', number: '05', label: 'Fun Facts & Suggestions' },
  { id: 'officer-portal', number: '06', label: 'Officer Portal' },
];

interface PageTableOfContentsProps {
  isOfficer?: boolean;
}

export const PageTableOfContents: React.FC<PageTableOfContentsProps> = () => {
  const [activeId, setActiveId] = useState<string>('home');

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        }
      },
      { rootMargin: '-25% 0px -60% 0px', threshold: 0.05 }
    );

    for (const section of ORDERED_TOC_SECTIONS) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Page table of contents"
      className="sticky top-16 z-30 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex items-center gap-1.5 lg:flex-wrap overflow-x-auto no-scrollbar snap-x">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-[#5E514C] whitespace-nowrap shrink-0 mr-1.5">
          Contents
        </span>
        {ORDERED_TOC_SECTIONS.map((sec) => {
          const isActive = activeId === sec.id;
          return (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              onClick={() => setActiveId(sec.id)}
              className={`snap-start inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs rounded-md transition-colors whitespace-nowrap shrink-0 ${
                isActive
                  ? 'bg-[#FFF0E7] text-[#801824] font-semibold'
                  : 'text-[#5E514C] hover:text-[#1D1716] hover:bg-[#FDF2EC]'
              }`}
            >
              <span className="font-mono text-[10px] tabular-nums opacity-75">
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

