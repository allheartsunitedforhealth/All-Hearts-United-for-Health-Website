import React from 'react';
import type { User } from 'firebase/auth';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  user: User | null;
  isAdmin: boolean;
  onOpenAuthModal: () => void;
  onOpenAdminHub: () => void;
  onSignOut: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  user,
  isAdmin,
  onOpenAuthModal,
  onOpenAdminHub,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-[#FFF9F6]/95 backdrop-blur-sm border-b border-[#EBD8CE]">
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark + Official Logo */}
        <a
          href="#top"
          className="flex items-center gap-2.5 text-[#1D1716] font-serif text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#801824] rounded"
        >
          <BrandLogo className="w-8 h-8" />
          <span>All Hearts United</span>
        </a>

        {/* Zone 2: 6 concise single-line text navigation links */}
        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-[#5E514C]"
        >
          <a
            href="#member-portal"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Hours Portal
          </a>
          <a
            href="#events"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Events
          </a>
          <a
            href="#volunteer"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Volunteer
          </a>
          <a
            href="#chapters"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Chapters
          </a>
          <a
            href="#partnerships"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Partners
          </a>
          <a
            href="#suggestions"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Suggestions
          </a>
        </nav>

        {/* Zone 3: Single primary action zone */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-3">
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdminHub}
                  className="px-3.5 py-2 text-xs font-semibold text-[#801824] border border-[#801824]/30 rounded-lg hover:bg-[#FFF0E7] transition-colors whitespace-nowrap shrink-0"
                >
                  Organizer Hub
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#1D1716] rounded-lg hover:bg-[#362C2A] transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#801824] rounded-lg hover:bg-[#63111B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#801824]"
            >
              Join Free · Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
