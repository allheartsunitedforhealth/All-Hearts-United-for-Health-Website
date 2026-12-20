import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  KeyRound,
  Mail,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AppSessionUser, LocationScopeOption, MemberTrack } from '../types';
import { findPreRegisteredMemberByEmail } from '../data/preRegisteredMembers';
import {
  buildScopedLocation,
  FOUNDER_NAME,
  isValidEmail,
  normalizeCountryName,
  parseLocationString,
  US_STATE_OPTIONS,
} from '../utils/cardioDomain';
import {
  checkEmailRosterStatus,
  loginServerEmailUser,
  registerServerEmailUser,
  requestEmailCodeLogin,
  setServerMemberPassword,
  verifyEmailCodeLogin,
} from '../utils/authHelpers';
import { syncMemberSignupToFirestore } from '../services/cardioStore';
import { BrandLogo } from './BrandLogo';

interface WelcomeMemberModalProps {
  isOpen: boolean;
  initialMode?: 'signup' | 'existing' | 'setup';
  memberCount: number;
  selectedTrack: MemberTrack;
  onSelectTrack: (track: MemberTrack) => void;
  memberLocation: string;
  onChangeMemberLocation: (location: string) => void;
  onSignUpGoogle?: () => Promise<void>;
  onExistingMemberGoogle?: () => Promise<void>;
  onServerUserAuthenticated?: (user: AppSessionUser) => void;
  onRedirectSignIn?: () => Promise<void>;
  inIframe?: boolean;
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

function splitLocationParts(raw: string): {
  scope: LocationScopeOption;
  city: string;
  state: string;
  country: string;
} {
  const parts = String(raw || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    const normCountry = normalizeCountryName(parts[parts.length - 1]);
    return {
      scope: normCountry && normCountry !== 'USA' ? 'international' : 'us',
      city: parts[0],
      state: parts.slice(1, parts.length - 1).join(', '),
      country: parts[parts.length - 1],
    };
  }
  if (parts.length === 2) {
    const parsed = parseLocationString(raw);
    if (parsed.valid && parsed.country && parsed.country !== 'USA') {
      return {
        scope: 'international',
        city: parsed.city,
        state: '',
        country: parsed.country,
      };
    }
    return { scope: 'us', city: parts[0], state: parts[1], country: 'United States' };
  }
  if (parts.length === 1) {
    return { scope: 'us', city: parts[0], state: '', country: 'United States' };
  }
  return { scope: 'us', city: '', state: '', country: 'United States' };
}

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
  onServerUserAuthenticated,
  onRedirectSignIn,
  inIframe = false,
  onSkip,
  authError,
  isAuthenticating,
}) => {
  const [mode, setMode] = useState<'signup' | 'existing' | 'setup'>(initialMode);
  const [authMethod, setAuthMethod] = useState<'password' | 'code'>('password');
  const [emailCodesEnabled, setEmailCodesEnabled] = useState(false);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');

  const [locationScope, setLocationScope] = useState<LocationScopeOption>('us');
  const [cityInput, setCityInput] = useState('');
  const [stateInput, setStateInput] = useState('');
  const [countryInput, setCountryInput] = useState('United States');

  const [codeSentMessage, setCodeSentMessage] = useState<string | null>(null);
  const [oneTimeCode, setOneTimeCode] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [localBusy, setLocalBusy] = useState(false);

  const [rosterLookupStatus, setRosterLookupStatus] = useState<
    null | {
      found: boolean;
      label: string;
      hasPasswordAccount?: boolean;
      isOfficerEmail?: boolean;
      isPreRegisteredMember?: boolean;
      accountExists?: boolean;
    }
  >(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setAuthMethod('password');
      setLocalError(null);
      setCodeSentMessage(null);
      setRosterLookupStatus(null);
      const parsed = splitLocationParts(memberLocation);
      setLocationScope(parsed.scope);
      setCityInput(parsed.city);
      setStateInput(parsed.state);
      setCountryInput(parsed.scope === 'us' ? 'United States' : parsed.country);
      fetch('/api/health')
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { emailConfigured?: boolean } | null) => {
          setEmailCodesEnabled(Boolean(d?.emailConfigured));
        })
        .catch(() => {
          setEmailCodesEnabled(false);
        });
    }
  }, [isOpen, initialMode, memberLocation]);

  useEffect(() => {
    if (!isOpen || !authError) return;
    if (/authorized domains|unauthorized-domain|allowlist/i.test(authError)) {
      emailInputRef.current?.focus();
    }
  }, [isOpen, authError]);

  useEffect(() => {
    if (!isOpen) return;
    const trimmed = email.trim();
    const domainPart = trimmed.split('@')[1] || '';
    if (!trimmed.includes('@') || !domainPart.includes('.') || domainPart.endsWith('.')) {
      return;
    }
    const timer = window.setTimeout(() => {
      void inspectEmailStatus(trimmed);
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email, isOpen]);

  if (!isOpen) return null;

  const handleScopeSwitch = (nextScope: LocationScopeOption) => {
    setLocationScope(nextScope);
    if (nextScope === 'us') {
      const nextState = US_STATE_OPTIONS.some((s) => s.code === stateInput.toUpperCase())
        ? stateInput.toUpperCase()
        : '';
      updateLocationParts(cityInput, nextState, 'United States', 'us');
    } else {
      const nextCountry =
        normalizeCountryName(countryInput) === 'USA' ? '' : countryInput;
      updateLocationParts(cityInput, stateInput, nextCountry, 'international');
    }
  };

  const updateLocationParts = (
    nextCity: string,
    nextState: string,
    nextCountry: string,
    scopeOverride?: LocationScopeOption
  ) => {
    const effectiveScope = scopeOverride || locationScope;
    setCityInput(nextCity);
    setStateInput(nextState);
    setCountryInput(effectiveScope === 'us' ? 'United States' : nextCountry);
    const c = nextCity.trim();
    const s = nextState.trim();
    const co = effectiveScope === 'us' ? 'United States' : nextCountry.trim();
    if (!c && !s && (effectiveScope === 'us' || !co)) {
      onChangeMemberLocation('');
      return;
    }
    const scoped = buildScopedLocation({
      scope: effectiveScope,
      city: c,
      state: s,
      country: co,
    });
    if (scoped.valid) {
      onChangeMemberLocation(scoped.formatted);
    } else {
      onChangeMemberLocation([c, s, co].filter(Boolean).join(', '));
    }
  };

  const inspectEmailStatus = async (targetEmail: string) => {
    const trimmed = targetEmail.trim();
    if (!trimmed.includes('@')) return;
    const preMatch = findPreRegisteredMemberByEmail(trimmed);
    const serverStatus = await checkEmailRosterStatus(trimmed);

    if (serverStatus) {
      if (serverStatus.hasPasswordAccount) {
        setRosterLookupStatus({
          found: true,
          hasPasswordAccount: true,
          isOfficerEmail: serverStatus.isOfficerEmail,
          label: `Account active (${serverStatus.preRegisteredName || trimmed}). Enter your password to sign in, or use Set / Reset Password.`,
        });
        return;
      }
      if (serverStatus.isOfficerEmail) {
        const officerLabel = serverStatus.preRegisteredName || trimmed;
        if (!displayName.trim() && officerLabel && !officerLabel.startsWith('Member (')) {
          setDisplayName(officerLabel);
        }
        setRosterLookupStatus({
          found: true,
          hasPasswordAccount: false,
          isOfficerEmail: true,
          label: `Officer email recognized (${officerLabel}). Choose any 6+ character password below to activate and sign in — no invite code needed.`,
        });
        return;
      }
      if (serverStatus.isPreRegisteredMember || serverStatus.accountExists || preMatch) {
        const memberName = serverStatus.preRegisteredName || preMatch?.fullName || trimmed;
        if (!displayName.trim() && memberName && !memberName.startsWith('Member (')) {
          setDisplayName(memberName);
        }
        if (preMatch?.location && preMatch.location !== 'Not listed' && !cityInput.trim()) {
          const splitPre = splitLocationParts(preMatch.location);
          updateLocationParts(splitPre.city, splitPre.state, splitPre.country);
        }
        setRosterLookupStatus({
          found: true,
          hasPasswordAccount: false,
          isOfficerEmail: false,
          label: `Returning member found (${memberName}). Set any 6+ character password below to finish activating and sign right in.`,
        });
        return;
      }
    }

    if (preMatch) {
      if (!displayName.trim() && !preMatch.fullName.startsWith('Member (')) {
        setDisplayName(preMatch.fullName);
      }
      if (preMatch.location && preMatch.location !== 'Not listed' && !cityInput.trim()) {
        const splitPre = splitLocationParts(preMatch.location);
        updateLocationParts(splitPre.city, splitPre.state, splitPre.country);
      }
      setRosterLookupStatus({
        found: true,
        hasPasswordAccount: false,
        label: `Returning member found (${preMatch.fullName}). Enter a 6+ character password below to activate your login.`,
      });
    } else {
      setRosterLookupStatus({
        found: false,
        hasPasswordAccount: false,
        label:
          'New member — enter your full name, city, state/province, country, and a 6+ character password below.',
      });
    }
  };

  const getValidatedLocationOrError = (): { ok: true; formatted: string } | { ok: false; error: string } => {
    const scoped = buildScopedLocation({
      scope: locationScope,
      city: cityInput,
      state: stateInput,
      country: locationScope === 'us' ? 'United States' : countryInput,
    });
    if (!scoped.valid) {
      return {
        ok: false,
        error:
          scoped.error ||
          (locationScope === 'us'
            ? 'Please enter your City and U.S. State so new members are counted on the map.'
            : 'Please enter your City and Country so new members are counted on the map.'),
      };
    }
    return { ok: true, formatted: scoped.formatted };
  };

  const isBrandNewVisitor =
    !rosterLookupStatus?.hasPasswordAccount &&
    !rosterLookupStatus?.found;

  const showLocationInputs =
    mode === 'signup' ||
    Boolean(rosterLookupStatus && !rosterLookupStatus.found && !rosterLookupStatus.hasPasswordAccount);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      setLocalError('Please enter a valid email address (for example, name@example.com).');
      return;
    }
    if (password.length < 6) {
      setLocalError('Please enter a password of at least 6 characters.');
      return;
    }

    setLocalBusy(true);
    try {
      const liveStatus = rosterLookupStatus ?? {
        found: false,
        label: '',
        ...(await checkEmailRosterStatus(trimmedEmail)),
      };
      const isKnownRosterAccount = Boolean(
        liveStatus.hasPasswordAccount ||
          liveStatus.isPreRegisteredMember ||
          liveStatus.isOfficerEmail ||
          liveStatus.accountExists ||
          liveStatus.found
      );

      let validatedLocation = '';
      if (!isKnownRosterAccount) {
        if (displayName.trim().length < 2) {
          setLocalError('Please enter your full name to create your member account.');
          setLocalBusy(false);
          return;
        }
        const locCheck = getValidatedLocationOrError();
        if (!locCheck.ok) {
          setMode('signup');
          setLocalError(locCheck.error);
          setLocalBusy(false);
          return;
        }
        validatedLocation = locCheck.formatted;
        onChangeMemberLocation(validatedLocation);
      } else {
        const optionalCheck = getValidatedLocationOrError();
        if (optionalCheck.ok) {
          validatedLocation = optionalCheck.formatted;
        }
      }

      let signedUser: AppSessionUser;
      if (mode === 'setup') {
        signedUser = await setServerMemberPassword({
          email: trimmedEmail,
          password,
          displayName: displayName.trim() || undefined,
          location: validatedLocation || undefined,
        });
      } else {
        const shouldRegister = mode === 'signup' || liveStatus.hasPasswordAccount === false;

        if (shouldRegister) {
          signedUser = await registerServerEmailUser({
            email: trimmedEmail,
            password,
            displayName: displayName.trim() || undefined,
            track: selectedTrack,
            location: validatedLocation || undefined,
          });
        } else {
          try {
            signedUser = await loginServerEmailUser({ email: trimmedEmail, password });
          } catch (loginErr) {
            const needsActivation = Boolean(
              (loginErr as Error & { needsActivation?: boolean })?.needsActivation
            );
            if (needsActivation) {
              signedUser = await setServerMemberPassword({
                email: trimmedEmail,
                password,
                displayName: displayName.trim() || undefined,
                location: validatedLocation || undefined,
              });
            } else {
              throw loginErr;
            }
          }
        }
      }

      await syncMemberSignupToFirestore({
        email: signedUser.email || trimmedEmail,
        displayName: signedUser.displayName || displayName.trim() || undefined,
        signupSource: 'self_registered',
        location: validatedLocation || memberLocation,
        track: selectedTrack,
      });

      onServerUserAuthenticated?.(signedUser);
      onSkip();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Could not complete email sign-in. Double-check your email and password.'
      );
    } finally {
      setLocalBusy(false);
    }
  };

  const handleSendEmailCode = async () => {
    setLocalError(null);
    setCodeSentMessage(null);
    const trimmed = email.trim();
    if (!isValidEmail(trimmed)) {
      setLocalError('Enter a valid email address first so we can send your 6-digit code.');
      return;
    }
    setLocalBusy(true);
    try {
      const msg = await requestEmailCodeLogin(trimmed);
      setCodeSentMessage(msg);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to send verification code.');
    } finally {
      setLocalBusy(false);
    }
  };

  const handleVerifyEmailCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmed = email.trim();
    const cleanCode = oneTimeCode.trim();
    if (!isValidEmail(trimmed) || cleanCode.length < 6) {
      setLocalError('Enter your valid email and the 6-digit code from your inbox.');
      return;
    }
    setLocalBusy(true);
    try {
      const liveStatus = rosterLookupStatus ?? (await checkEmailRosterStatus(trimmed));
      const isKnownRoster = Boolean(
        liveStatus?.accountExists ||
          liveStatus?.hasPasswordAccount ||
          liveStatus?.isPreRegisteredMember ||
          liveStatus?.isOfficerEmail
      );
      let validatedLocation = '';
      if (!isKnownRoster) {
        if (displayName.trim().length < 2) {
          setLocalError('Please enter your full name to complete your new member sign-up.');
          setLocalBusy(false);
          return;
        }
        const locCheck = getValidatedLocationOrError();
        if (!locCheck.ok) {
          setLocalError(locCheck.error);
          setLocalBusy(false);
          return;
        }
        validatedLocation = locCheck.formatted;
        onChangeMemberLocation(validatedLocation);
      } else {
        const optionalCheck = getValidatedLocationOrError();
        if (optionalCheck.ok) validatedLocation = optionalCheck.formatted;
      }

      const signedUser = await verifyEmailCodeLogin({
        email: trimmed,
        code: cleanCode,
        displayName: displayName.trim() || undefined,
        location: validatedLocation || undefined,
      });
      await syncMemberSignupToFirestore({
        email: signedUser.email || trimmed,
        displayName: signedUser.displayName || displayName.trim() || undefined,
        signupSource: 'self_registered',
        location: validatedLocation || memberLocation,
        track: selectedTrack,
      });
      onServerUserAuthenticated?.(signedUser);
      onSkip();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Verification code could not be confirmed.');
    } finally {
      setLocalBusy(false);
    }
  };

  const busy = isAuthenticating || localBusy;
  const combinedError = localError || authError;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-[#1D1716]/55 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-xl max-h-[92vh] overflow-y-auto bg-[#FFFFFF] border border-[#EBD8CE] rounded-2xl shadow-2xl">
        <div className="p-4 sm:p-8">
          <div className="flex items-start justify-between gap-3 sm:gap-4 mb-4 sm:mb-5">
            <div className="flex items-start gap-3">
              <BrandLogo className="w-10 h-10 sm:w-12 sm:h-12 mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#801824] mb-0.5">
                  All Hearts United · Founder {FOUNDER_NAME}
                </p>
                <h2
                  id="welcome-modal-title"
                  className="font-serif text-xl sm:text-3xl font-semibold text-[#1D1716] leading-tight"
                >
                  Join &amp; Sign In
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onSkip}
              aria-label="Close membership popup"
              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 -mt-2 p-2 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC] transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-sm text-[#5E514C] leading-relaxed mb-4">
            Joining is <strong className="text-[#801824]">100% free</strong>. Join{' '}
            <span className="font-semibold text-[#1D1716] tabular-nums">
              {memberCount.toLocaleString()}
            </span>{' '}
            members expanding heart health outreach and student research.
          </p>

          {/* Segmented mode switch */}
          <div
            role="tablist"
            aria-label="Membership status"
            className="grid grid-cols-3 gap-1 p-1 bg-[#FDF2EC] rounded-lg mb-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setAuthMethod('password');
                setLocalError(null);
              }}
              className={`py-2 px-1.5 sm:px-2.5 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-md transition-colors leading-tight text-center ${
                mode === 'signup'
                  ? 'bg-white text-[#1D1716] shadow-xs'
                  : 'text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              New Member Sign Up
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'existing'}
              onClick={() => {
                setMode('existing');
                setAuthMethod('password');
                setLocalError(null);
              }}
              className={`py-2 px-1.5 sm:px-2.5 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-md transition-colors leading-tight text-center ${
                mode === 'existing'
                  ? 'bg-white text-[#1D1716] shadow-xs'
                  : 'text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              Existing Member / Officer
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'setup'}
              onClick={() => {
                setMode('setup');
                setAuthMethod('password');
                setLocalError(null);
              }}
              className={`py-2 px-1.5 sm:px-2.5 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-md transition-colors leading-tight text-center ${
                mode === 'setup'
                  ? 'bg-white text-[#801824] shadow-xs'
                  : 'text-[#5E514C] hover:text-[#1D1716]'
              }`}
            >
              Set / Reset Password
            </button>
          </div>

          {mode === 'setup' && (
            <div className="mb-4 p-3 rounded-xl bg-[#FFF5F8] border border-[#F5C6D6] text-xs text-[#6E4452] space-y-1">
              <p className="font-semibold text-[#801824]">
                Never created a password before or returning from our member sheet?
              </p>
              <p>
                Enter your email and choose any 6+ character password below to activate your login immediately.
              </p>
            </div>
          )}

          {mode !== 'setup' && (onSignUpGoogle || onExistingMemberGoogle) && (
            <div className="mb-4 space-y-3">
              <button
                type="button"
                data-testid="welcome-google-signin-btn"
                disabled={busy}
                onClick={() => {
                  setLocalError(null);
                  const handler =
                    mode === 'signup'
                      ? onSignUpGoogle || onExistingMemberGoogle
                      : onExistingMemberGoogle || onSignUpGoogle;
                  if (handler) {
                    void handler();
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 min-h-[44px] bg-white border border-[#EBD8CE] hover:bg-[#FDF2EC] rounded-lg text-sm font-semibold text-[#1D1716] transition-colors disabled:opacity-60 shadow-2xs"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 48 48"
                  aria-hidden="true"
                >
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>
                  {isAuthenticating
                    ? 'Connecting Google...'
                    : mode === 'signup'
                      ? 'Continue with Google'
                      : 'Sign in with Google'}
                </span>
              </button>
              <div className="flex items-center gap-3 text-[11px] text-[#7A6B66]">
                <span className="h-px flex-1 bg-[#EBD8CE]" />
                <span>or continue with email</span>
                <span className="h-px flex-1 bg-[#EBD8CE]" />
              </div>
            </div>
          )}

          {/* Auth Method Toggle (only show 6-digit code tab when SMTP is enabled) */}
          {emailCodesEnabled && mode !== 'setup' && (
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="inline-flex rounded-lg border border-[#EBD8CE] bg-[#FFF9F6] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setAuthMethod('password')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors ${
                    authMethod === 'password'
                      ? 'bg-[#801824] text-white'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Email + Password</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAuthMethod('code')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md font-semibold transition-colors ${
                    authMethod === 'code'
                      ? 'bg-[#801824] text-white'
                      : 'text-[#5E514C] hover:text-[#1D1716]'
                  }`}
                >
                  <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>6-Digit Email Code</span>
                </button>
              </div>
            </div>
          )}

          {/* Email + Password / Setup / 6-Digit Code Form */}
          {authMethod === 'password' ? (
            <form
              onSubmit={handlePasswordSubmit}
              className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-3 mb-4"
            >
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex-1">
                  <label htmlFor="auth-email-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Email Address *
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      ref={emailInputRef}
                      id="auth-email-input"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setRosterLookupStatus(null);
                      }}
                      onBlur={() => void inspectEmailStatus(email)}
                      placeholder="you@example.com"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                    />
                    {mode !== 'signup' && (
                      <button
                        type="button"
                        onClick={() => void inspectEmailStatus(email)}
                        className="px-2.5 py-2 bg-white border border-[#EBD8CE] text-[11px] font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7] shrink-0"
                      >
                        Check
                      </button>
                    )}
                  </div>
                </div>

                {(mode === 'signup' ||
                  mode === 'setup' ||
                  rosterLookupStatus?.hasPasswordAccount === false) && (
                  <div className="sm:w-44">
                    <label htmlFor="auth-name-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                      Full Name {isBrandNewVisitor ? '*' : '(optional)'}
                    </label>
                    <input
                      id="auth-name-input"
                      type="text"
                      required={mode === 'signup' && isBrandNewVisitor}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                    />
                  </div>
                )}
              </div>

              {/* Mandatory US vs International Location for new members */}
              {showLocationInputs && (
                <div className="space-y-2.5 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-[#1D1716]">
                      Where are you located? (Required for New Members) *
                    </p>
                    <div className="inline-flex rounded-lg border border-[#EBD8CE] bg-white p-0.5">
                      <button
                        type="button"
                        data-testid="welcome-scope-us"
                        onClick={() => handleScopeSwitch('us')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          locationScope === 'us'
                            ? 'bg-[#801824] text-white'
                            : 'text-[#5E514C] hover:text-[#1D1716]'
                        }`}
                      >
                        United States
                      </button>
                      <button
                        type="button"
                        data-testid="welcome-scope-international"
                        onClick={() => handleScopeSwitch('international')}
                        className={`px-2.5 py-1 text-[11px] font-semibold rounded-md transition-colors ${
                          locationScope === 'international'
                            ? 'bg-[#801824] text-white'
                            : 'text-[#5E514C] hover:text-[#1D1716]'
                        }`}
                      >
                        Outside the U.S.
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="welcome-city-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                        City *
                      </label>
                      <input
                        id="welcome-city-input"
                        type="text"
                        required={isBrandNewVisitor}
                        value={cityInput}
                        onChange={(e) => updateLocationParts(e.target.value, stateInput, countryInput)}
                        placeholder={locationScope === 'us' ? 'Dallas' : 'London'}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                      />
                    </div>
                    {locationScope === 'us' ? (
                      <div>
                        <label htmlFor="welcome-state-select" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                          U.S. State *
                        </label>
                        <select
                          id="welcome-state-select"
                          required={isBrandNewVisitor}
                          value={stateInput.toUpperCase()}
                          onChange={(e) => updateLocationParts(cityInput, e.target.value, 'United States')}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                        >
                          <option value="">Select State...</option>
                          {US_STATE_OPTIONS.map((st) => (
                            <option key={st.code} value={st.code}>
                              {st.name} ({st.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="welcome-state-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                          Province / Region (optional)
                        </label>
                        <input
                          id="welcome-state-input"
                          type="text"
                          value={stateInput}
                          onChange={(e) => updateLocationParts(cityInput, e.target.value, countryInput)}
                          placeholder="Ontario (or leave blank)"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                        />
                      </div>
                    )}
                    <div>
                      <label htmlFor="welcome-country-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                        Country *
                      </label>
                      <input
                        id="welcome-country-input"
                        type="text"
                        required={isBrandNewVisitor}
                        readOnly={locationScope === 'us'}
                        value={locationScope === 'us' ? 'United States' : countryInput}
                        onChange={(e) => updateLocationParts(cityInput, stateInput, e.target.value)}
                        placeholder={locationScope === 'us' ? 'United States' : 'Canada, UK, India...'}
                        className={`w-full px-3 py-2 text-sm border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824] ${
                          locationScope === 'us' ? 'bg-[#FDF2EC] text-[#5E514C]' : 'bg-white'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="welcome-track-select"
                      className="block text-[11px] font-medium text-[#5E514C] mb-1"
                    >
                      Primary focus track
                    </label>
                    <select
                      id="welcome-track-select"
                      value={selectedTrack}
                      onChange={(e) => onSelectTrack(e.target.value as MemberTrack)}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                    >
                      {TRACKS.map((track) => (
                        <option key={track} value={track}>
                          {track}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label htmlFor="auth-password-input" className="block text-xs font-semibold text-[#1D1716]">
                    {mode === 'setup'
                      ? 'Set New Password (6+ characters) *'
                      : mode === 'signup' || rosterLookupStatus?.hasPasswordAccount === false
                        ? 'Create Password (6+ characters) *'
                        : 'Password (6+ characters) *'}
                  </label>
                  {mode === 'existing' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('setup');
                        setLocalError(null);
                      }}
                      className="text-[11px] font-semibold text-[#801824] hover:underline underline-offset-2"
                    >
                      No password yet / Forgot? Set password &rarr;
                    </button>
                  )}
                </div>
                <input
                  id="auth-password-input"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="6+ characters"
                  className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                />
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

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
              >
                {localBusy
                  ? 'Signing In...'
                  : mode === 'setup'
                    ? 'Save Password & Sign In'
                    : mode === 'signup'
                      ? 'Create Account & Sign In'
                      : rosterLookupStatus?.hasPasswordAccount === false
                        ? 'Set Password & Sign In'
                        : 'Sign In with Email & Password'}
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleVerifyEmailCode}
              className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-3 mb-4"
            >
              <div className="flex flex-col sm:flex-row gap-2">
                <div className="flex-1">
                  <label htmlFor="code-email-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Member or Officer Email *
                  </label>
                  <input
                    id="code-email-input"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setRosterLookupStatus(null);
                    }}
                    onBlur={() => void inspectEmailStatus(email)}
                    placeholder="you@example.com"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleSendEmailCode()}
                    className="w-full sm:w-auto px-4 py-2 min-h-[40px] bg-white border border-[#801824]/40 text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7] disabled:opacity-60"
                  >
                    Send 6-Digit Code
                  </button>
                </div>
              </div>

              {codeSentMessage && (
                <p className="text-[11px] text-[#14532D] font-medium">{codeSentMessage}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="code-value-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    6-Digit Verification Code *
                  </label>
                  <input
                    id="code-value-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={oneTimeCode}
                    onChange={(e) => setOneTimeCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-sm font-mono tracking-widest bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                  />
                </div>
                <div>
                  <label htmlFor="code-name-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Full Name {isBrandNewVisitor ? '*' : '(optional)'}
                  </label>
                  <input
                    id="code-name-input"
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                  />
                </div>
              </div>

              {!rosterLookupStatus?.found && (
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#1D1716]">Location *</span>
                    <div className="inline-flex rounded-lg border border-[#EBD8CE] bg-white p-0.5">
                      <button
                        type="button"
                        onClick={() => handleScopeSwitch('us')}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                          locationScope === 'us'
                            ? 'bg-[#801824] text-white'
                            : 'text-[#5E514C]'
                        }`}
                      >
                        United States
                      </button>
                      <button
                        type="button"
                        onClick={() => handleScopeSwitch('international')}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                          locationScope === 'international'
                            ? 'bg-[#801824] text-white'
                            : 'text-[#5E514C]'
                        }`}
                      >
                        Outside the U.S.
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="code-city-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                        City *
                      </label>
                      <input
                        id="code-city-input"
                        type="text"
                        value={cityInput}
                        onChange={(e) => updateLocationParts(e.target.value, stateInput, countryInput)}
                        placeholder={locationScope === 'us' ? 'Dallas' : 'London'}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                      />
                    </div>
                    {locationScope === 'us' ? (
                      <div>
                        <label htmlFor="code-state-select" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                          U.S. State *
                        </label>
                        <select
                          id="code-state-select"
                          value={stateInput.toUpperCase()}
                          onChange={(e) => updateLocationParts(cityInput, e.target.value, 'United States')}
                          className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                        >
                          <option value="">Select State...</option>
                          {US_STATE_OPTIONS.map((st) => (
                            <option key={st.code} value={st.code}>
                              {st.name} ({st.code})
                            </option>
                          ))}
                        </select>
                      </div>
                    ) : (
                      <div>
                        <label htmlFor="code-state-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                          Province / Region
                        </label>
                        <input
                          id="code-state-input"
                          type="text"
                          value={stateInput}
                          onChange={(e) => updateLocationParts(cityInput, e.target.value, countryInput)}
                          placeholder="Optional"
                          className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716]"
                        />
                      </div>
                    )}
                    <div>
                      <label htmlFor="code-country-input" className="block text-[11px] font-medium text-[#5E514C] mb-1">
                        Country *
                      </label>
                      <input
                        id="code-country-input"
                        type="text"
                        readOnly={locationScope === 'us'}
                        value={locationScope === 'us' ? 'United States' : countryInput}
                        onChange={(e) => updateLocationParts(cityInput, stateInput, e.target.value)}
                        placeholder={locationScope === 'us' ? 'United States' : 'Country'}
                        className={`w-full px-3 py-2 text-sm border border-[#EBD8CE] rounded-lg text-[#1D1716] ${
                          locationScope === 'us' ? 'bg-[#FDF2EC] text-[#5E514C]' : 'bg-white'
                        }`}
                      />
                    </div>
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
              >
                Verify 6-Digit Code &amp; Sign In
              </button>
            </form>
          )}

          {/* Member Benefits Quick Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-4 text-[11px] text-[#5E514C]">
            <div className="flex items-start gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Service hour tracking &amp; 50–500h milestone certificates.</span>
            </div>
            <div className="flex items-start gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
              <span>Your city, state, and country count on our reach map.</span>
            </div>
            <div className="flex items-start gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
              <span>No membership fees or invite codes required.</span>
            </div>
          </div>

          {combinedError && (
            <div
              role="alert"
              className="mb-4 p-3 rounded-lg bg-[#801824]/8 border border-[#801824]/25 text-xs text-[#801824] space-y-2"
            >
              <p className="leading-relaxed">{combinedError}</p>
              <div className="flex flex-wrap gap-2">
                {mode !== 'setup' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMode('setup');
                      setLocalError(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#801824]/40 text-[#801824] font-semibold hover:bg-[#FFF0E7] transition-colors"
                  >
                    Set / Reset Password for this Email &rarr;
                  </button>
                )}
                {!inIframe &&
                  onRedirectSignIn &&
                  /popup|window was closed|cancelled-popup/i.test(combinedError) &&
                  !/authorized domains|unauthorized-domain|allowlist/i.test(combinedError) && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onRedirectSignIn}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-white border border-[#801824]/40 text-[#801824] font-semibold hover:bg-[#FFF0E7] disabled:opacity-60 transition-colors"
                    >
                      Try Google Redirect Sign-In Instead
                    </button>
                  )}
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-3 border-t border-[#EBD8CE]">
            <button
              type="button"
              onClick={onSkip}
              className="px-4 py-2.5 min-h-[44px] text-sm font-medium text-[#5E514C] hover:text-[#1D1716] hover:bg-[#FDF2EC] rounded-lg transition-colors whitespace-nowrap text-center"
            >
              Browse without signing in
            </button>

            <button
              type="button"
              onClick={() => {
                setMode(mode === 'setup' ? 'existing' : 'setup');
                setLocalError(null);
              }}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-[#801824] bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg hover:bg-[#FDF2EC] transition-colors whitespace-nowrap"
            >
              {mode === 'setup'
                ? 'Back to Email + Password Sign In'
                : 'Returning Member? Set / Reset Password'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
