import React, { useEffect, useState } from 'react';
import { CheckCircle2, Clock, MapPin, ShieldCheck, X } from 'lucide-react';
import type { MemberTrack } from '../types';
import { findPreRegisteredMemberByEmail } from '../data/preRegisteredMembers';
import { FOUNDER_NAME } from '../utils/cardioDomain';
import { BrandLogo } from './BrandLogo';

interface WelcomeMemberModalProps {
  isOpen: boolean;
  initialMode?: 'signup' | 'existing';
  memberCount: number;
  selectedTrack: MemberTrack;
  onSelectTrack: (track: MemberTrack) => void;
  memberLocation: string;
  onChangeMemberLocation: (location: string) => void;
  onSignUpGoogle: () => Promise<void>;
  onExistingMemberGoogle: () => Promise<void>;
  onSkip: () => void;
  authError: string | null;
  isAuthenticating: boolean;
}

const TRACKS: MemberTrack[] = [
  'Community Outreach',
  'Cardio Research',
  'CPR & Education',
  'General Member',
];

export const WelcomeMemberModal: React.FC<WelcomeMemberModalProps> = ({
  isOpen,
  initialMode = 'signup',
  memberCount,
  selectedTrack,
  onSelectTrack,
  memberLocation,
  onChangeMemberLocation,
  onSignUpGoogle,
  onExistingMemberGoogle,
  onSkip,
  authError,
  isAuthenticating,
}) => {
  const [mode, setMode] = useState<'signup' | 'existing'>(initialMode);
  const [checkEmail, setCheckEmail] = useState('');
  const [rosterLookupStatus, setRosterLookupStatus] = useState<
    null | { found: boolean; label: string }
  >(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setRosterLookupStatus(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1716]/55 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-xl bg-[#FFFFFF] border border-[#EBD8CE] rounded-2xl shadow-2xl overflow-hidden">
        <div className="p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4 mb-5">
            <div className="flex items-start gap-3.5">
              <BrandLogo className="w-12 h-12 mt-0.5" />
              <div>
                <p className="text-xs font-medium tracking-widest uppercase text-[#801824] mb-1">
                  All Hearts United · Free Membership · Founder {FOUNDER_NAME}
                </p>
                <h2
                  id="welcome-modal-title"
                  className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716] leading-tight"
                >
                  Join Free &amp; Track Your Heart Health Impact
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Skip membership popup"
              className="p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC] transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-[#5E514C] leading-relaxed mb-5">
            Joining as a member is <strong className="text-[#801824]">100% free — no fees ever</strong>. Join{' '}
            <span className="font-mono font-semibold text-[#1D1716] tabular-nums">
              {memberCount.toLocaleString()}
            </span>{' '}
            members advancing cardiovascular literacy, volunteer outreach, and research. Sign in to track service hours, or skip to browse freely.
          </p>

          {/* Segmented mode switch */}
          <div
            role="tablist"
            aria-label="Membership status"
            className="grid grid-cols-2 gap-1 p-1 bg-[#FDF2EC] rounded-lg mb-5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => setMode('signup')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'signup'
                  ? 'bg-white text-[#1D1716] shadow-xs'
                  : 'text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              Sign Up Free as a Member
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'existing'}
              onClick={() => setMode('existing')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                mode === 'existing'
                  ? 'bg-white text-[#1D1716] shadow-xs'
                  : 'text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              I Am Already a Member
            </button>
          </div>

          {mode === 'signup' ? (
            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label
                    htmlFor="welcome-track-select"
                    className="block text-xs font-semibold text-[#1D1716] mb-1.5"
                  >
                    Primary cardiovascular focus
                  </label>
                  <select
                    id="welcome-track-select"
                    value={selectedTrack}
                    onChange={(e) => onSelectTrack(e.target.value as MemberTrack)}
                    className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  >
                    {TRACKS.map((track) => (
                      <option key={track} value={track}>
                        {track}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="welcome-location-input"
                    className="block text-xs font-semibold text-[#1D1716] mb-1.5"
                  >
                    Your Location (City, State, Country)
                  </label>
                  <input
                    id="welcome-location-input"
                    type="text"
                    value={memberLocation}
                    onChange={(e) => onChangeMemberLocation(e.target.value)}
                    placeholder="Dallas, TX, United States"
                    className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="flex items-start gap-2 text-xs text-[#5E514C]">
                  <Clock className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Personal service hour ledger &amp; 50–500h milestone tracking.</span>
                </div>
                <div className="flex items-start gap-2 text-xs text-[#5E514C]">
                  <MapPin className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>Helps track states &amp; countries reached worldwide.</span>
                </div>
                <div className="flex items-start gap-2 text-xs text-[#5E514C]">
                  <ShieldCheck className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                  <span>100% free student &amp; community membership.</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl mb-6 text-sm text-[#5E514C] space-y-3">
              <div className="space-y-1">
                <p className="font-semibold text-[#1D1716]">
                  Welcome back — no need to register again!
                </p>
                <p className="text-xs leading-relaxed">
                  Sign in with the Google account connected to your membership. Pre-loaded existing member records automatically link to your profile, verified hours, and location without duplicating our member count.
                </p>
              </div>

              <div className="pt-2 border-t border-[#EBD8CE]/80 space-y-2">
                <label
                  htmlFor="existing-roster-check"
                  className="block text-[11px] font-semibold text-[#1D1716]"
                >
                  Check if your email is on our pre-loaded roster (optional)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    id="existing-roster-check"
                    type="email"
                    value={checkEmail}
                    onChange={(e) => {
                      setCheckEmail(e.target.value);
                      setRosterLookupStatus(null);
                    }}
                    placeholder="you@example.com"
                    className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = checkEmail.trim();
                      if (!trimmed) return;
                      const match = findPreRegisteredMemberByEmail(trimmed);
                      if (match) {
                        setRosterLookupStatus({
                          found: true,
                          label: `Account ready: ${match.fullName} (${match.roleOrTrack}). Sign in with Google below to open your existing member account.`,
                        });
                      } else {
                        setRosterLookupStatus({
                          found: false,
                          label:
                            'Not found on the pre-loaded roster yet — click Sign In below if you registered online, or switch to Sign Up Free.',
                        });
                      }
                    }}
                    className="px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7] shrink-0"
                  >
                    Check Email
                  </button>
                </div>
                {rosterLookupStatus && (
                  <p
                    className={`text-[11px] flex items-start gap-1.5 ${
                      rosterLookupStatus.found ? 'text-[#14532D]' : 'text-[#5E514C]'
                    }`}
                  >
                    {rosterLookupStatus.found && (
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <span>{rosterLookupStatus.label}</span>
                  </p>
                )}
              </div>
            </div>
          )}

          {authError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-[#801824]/8 border border-[#801824]/25 text-xs text-[#801824]"
            >
              {authError}
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-[#EBD8CE]">
            <button
              type="button"
              onClick={onSkip}
              className="px-4 py-2.5 text-sm font-medium text-[#5E514C] hover:text-[#1D1716] hover:bg-[#FDF2EC] rounded-lg transition-colors whitespace-nowrap"
            >
              Skip for now
            </button>

            <button
              type="button"
              disabled={isAuthenticating}
              onClick={mode === 'signup' ? onSignUpGoogle : onExistingMemberGoogle}
              className="inline-flex items-center justify-center gap-2.5 px-6 py-2.5 text-sm font-semibold text-white bg-[#801824] rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <span>
                {isAuthenticating
                  ? 'Connecting...'
                  : mode === 'signup'
                    ? 'Join Free with Google'
                    : 'Sign In to Member Account'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
