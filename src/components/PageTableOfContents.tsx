import React, { useEffect, useState } from 'react';

export interface TocSection {
  id: string;
  number: string;
  label: string;
}

export const BASE_TOC_SECTIONS: TocSection[] = [
  { id: 'top', number: '01', label: 'Overview' },
  { id: 'reach-map', number: '02', label: 'Reach Map' },
  { id: 'member-portal', number: '03', label: 'Hours Portal' },
  { id: 'events', number: '04', label: 'Events' },
  { id: 'courses', number: '05', label: 'Courses' },
  { id: 'published-works', number: '06', label: 'Published Works' },
  { id: 'volunteer', number: '07', label: 'Volunteer' },
  { id: 'partnerships', number: '08', label: 'Partnerships' },
  { id: 'chapters', number: '09', label: 'Chapters' },
  { id: 'donate', number: '10', label: 'Donate' },
  { id: 'suggestions', number: '11', label: 'Suggestions' },
  { id: 'pink-game', number: '12', label: 'Heart Game' },
];

export const FOUNDER_TOC_SECTION: TocSection = {
  id: 'founder-view',
  number: '13',
  label: 'Founder View',
};

interface PageTableOfContentsProps {
  isAdmin: boolean;
}

export const PageTableOfContents: React.FC<PageTableOfContentsProps> = ({
  isAdmin,
}) => {
  const [activeId, setActiveId] = useState<string>('top');

  const sections = isAdmin
    ? [...BASE_TOC_SECTIONS, FOUNDER_TOC_SECTION]
    : BASE_TOC_SECTIONS;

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

    for (const section of sections) {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [sections]);

  return (
    <nav
      aria-label="Page table of contents"
      className="bg-[#FFFFFF] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-6 py-2 flex items-center gap-0.5 lg:flex-wrap overflow-x-auto">
        <span className="text-[11px] font-semibold uppercase tracking-widest text-[#5E514C] whitespace-nowrap shrink-0 mr-1.5">
          Contents
        </span>
        {sections.map((sec) => {
          const isActive = activeId === sec.id;
          return (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              onClick={() => setActiveId(sec.id)}
              className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] rounded-md transition-colors whitespace-nowrap shrink-0 ${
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
