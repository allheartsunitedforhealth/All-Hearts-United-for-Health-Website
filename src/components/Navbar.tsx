import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppSessionUser } from '../types';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  user: AppSessionUser | null;
  isAdmin: boolean;
  isOfficer?: boolean;
  onOpenAuthModal: () => void;
  onOpenAdminHub: () => void;
  onSignOut: () => void;
}

const MOBILE_NAV_LINKS = [
  { href: '#home', label: 'Home' },
  { href: '#reach-map', label: 'Reach Map' },
  { href: '#chapters', label: 'Start a Chapter' },
  { href: '#officers', label: 'Officers' },
  { href: '#partnerships', label: 'Partnerships' },
  { href: '#donate', label: 'Donate' },
  { href: '#events-competitions', label: 'Events & Competitions' },
  { href: '#sponsors', label: 'Sponsors' },
  { href: '#volunteer', label: 'Volunteer Sign-Up' },
  { href: '#member-portal', label: 'Volunteer Hours' },
  { href: '#published-works', label: 'Published Works' },
  { href: '#courses', label: 'Courses & Textbook' },
  { href: '#games-leaderboard', label: 'Games & Leaderboard' },
  { href: '#fun-facts-suggestions', label: 'Fun Facts & Suggestions' },
  { href: '#officer-portal', label: 'Officer Portal' },
];

export const Navbar: React.FC<NavbarProps> = ({
  user,
  isAdmin,
  isOfficer = false,
  onOpenAuthModal,
  onOpenAdminHub,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-[#FFF9F6]/95 backdrop-blur-sm border-b border-[#EBD8CE]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-6">
        <a
          href="#home"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2 sm:gap-2.5 text-[#1D1716] font-serif text-base sm:text-lg font-semibold tracking-tight whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#801824] rounded"
        >
          <BrandLogo className="w-7 h-7 sm:w-8 sm:h-8" />
          <span>All Hearts United</span>
        </a>

        <nav
          aria-label="Primary navigation"
          className="hidden lg:flex items-center gap-3 xl:gap-4 text-xs xl:text-sm font-medium text-[#5E514C]"
        >
          <a
            href="#reach-map"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Reach Map
          </a>
          <a
            href="#officers"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Officers
          </a>
          <a
            href="#events-competitions"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Events
          </a>
          <a
            href="#sponsors"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Sponsors
          </a>
          <a
            href="#volunteer"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Volunteer
          </a>
          <a
            href="#member-portal"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Hours Portal
          </a>
          <a
            href="#games-leaderboard"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Arcade
          </a>
          <a
            href="#fun-facts-suggestions"
            className="hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
          >
            Fun Facts &amp; Suggestions
          </a>
          {isOfficer && (
            <a
              href="#officer-portal"
              className="text-[#801824] font-semibold hover:text-[#1D1716] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Officer Portal
            </a>
          )}
        </nav>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-2 sm:gap-3">
              {isAdmin && (
                <button
                  type="button"
                  onClick={onOpenAdminHub}
                  className="hidden sm:inline-flex px-3.5 py-2 text-xs font-semibold text-[#801824] border border-[#801824]/30 rounded-lg hover:bg-[#FFF0E7] transition-colors whitespace-nowrap shrink-0"
                >
                  Organizer Hub
                </button>
              )}
              <button
                type="button"
                onClick={onSignOut}
                className="px-3 sm:px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#1D1716] rounded-lg hover:bg-[#362C2A] transition-colors whitespace-nowrap shrink-0"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuthModal}
              className="px-3 sm:px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-[#801824] rounded-lg hover:bg-[#63111B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#801824]"
            >
              <span className="sm:hidden">Join / Sign In</span>
              <span className="hidden sm:inline">Join Free · Sign In</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="lg:hidden inline-flex items-center gap-1.5 px-2.5 h-10 rounded-lg border border-[#EBD8CE] bg-white text-xs font-semibold text-[#1D1716] hover:bg-[#FDF2EC] transition-colors"
          >
            {mobileMenuOpen ? (
              <X className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Menu className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{mobileMenuOpen ? 'Close' : 'Menu'}</span>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-nav-drawer"
          aria-label="Mobile navigation"
          className="lg:hidden border-t border-[#EBD8CE] bg-[#FFFFFF] px-4 py-3 space-y-2 shadow-lg"
        >
          <div className="grid grid-cols-2 gap-2">
            {(isOfficer
              ? MOBILE_NAV_LINKS
              : MOBILE_NAV_LINKS.filter((item) => item.href !== '#officer-portal')
            ).map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileMenuOpen(false)}
                className="px-3 py-2.5 min-h-[44px] flex items-center text-xs font-semibold text-[#1D1716] bg-[#FFF9F6] border border-[#EBD8CE]/80 rounded-lg hover:bg-[#FFF0E7] hover:text-[#801824] transition-colors"
              >
                {item.label}
              </a>
            ))}
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAdminHub();
              }}
              className="w-full py-2.5 px-4 min-h-[44px] text-xs font-semibold text-[#801824] bg-[#FFF0E7] border border-[#801824]/30 rounded-lg text-center"
            >
              Open Organizer Hub
            </button>
          )}
        </nav>
      )}
    </header>
  );
};

