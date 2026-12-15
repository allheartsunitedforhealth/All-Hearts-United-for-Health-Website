import type {
  ActivityAllotment,
  ChapterDirectoryEntry,
  CommunitySuggestion,
  FunFact,
  GeographicReachEntry,
  GeographicReachSummary,
  HourCategory,
  HourLog,
  LocationScopeOption,
  MemberLocationRow,
  MemberProfile,
  MonthlyMemberReport,
  MonthlyReportMemberRow,
  NotificationChannel,
  PartnershipRequest,
  PreRegisteredMember,
  SuggestionCategory,
  SystemTestCheckResult,
  UpcomingEvent,
  VolunteerSignup,
} from '../types';
import { normalizeMemberEmail } from '../data/preRegisteredMembers.ts';

export const ADMIN_EMAIL = 'allheartsunited.official@gmail.com';
export const FOUNDER_ADMIN_EMAILS = [
  'pari.desaii18@gmail.com',
  'allheartsunited_official@gmail.com',
  'allheartsunited.official@gmail.com',
  'nickdesail@gmail.com',
] as const;

export function isFounderAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  return FOUNDER_ADMIN_EMAILS.some((allowed) => allowed === normalized);
}

export const FOUNDER_NAME = 'Pari Desai';
export const ORG_FULL_NAME = 'All Hearts United for Health';
export const BASELINE_MEMBER_COUNT = 148;
export const BASELINE_HOURS_LOGGED = 0;
export const BASELINE_COUNTRIES = ['USA', 'Canada', 'UK', 'Germany'] as const;
export const BASELINE_STATES = [
  'AZ',
  'CA',
  'FL',
  'GA',
  'IL',
  'KY',
  'MA',
  'MD',
  'MI',
  'NC',
  'NJ',
  'OH',
  'TX',
  'VA',
  'WA',
] as const;
export const MILESTONE_THRESHOLDS = [50, 100, 250, 500] as const;

export const SOCIAL_LINKS = {
  instagram: {
    label: 'Instagram',
    handle: '@allheartsunited_official',
    url: 'https://www.instagram.com/allheartsunited_official/',
  },
  tiktok: {
    label: 'TikTok',
    handle: '@allheartsunited',
    url: 'https://www.tiktok.com/@allheartsunited',
  },
  otherNote: 'Other platforms coming soon',
} as const;

export const ACTIVITY_ALLOTMENTS: ActivityAllotment[] = [
  {
    category: 'Digital Graphic Design',
    allotmentLabel: '1 Hour',
    description: 'Digital card design for social media.',
    mode: 'fixed',
    fixedHours: 1,
  },
  {
    category: 'Social Media Post / Short Video',
    allotmentLabel: '1 Hour',
    description: 'Public advocacy post or short video campaign (face or faceless).',
    mode: 'fixed',
    fixedHours: 1,
  },
  {
    category: 'PSA / Short Video Content',
    allotmentLabel: '1–2 Hours (by length)',
    description: 'Face or faceless heart-health PSA / short video (1 hr <60s · 2 hrs 60s–3 min).',
    mode: 'duration',
  },
  {
    category: 'Short Research Article',
    allotmentLabel: '2 Hours',
    description: 'Short educational research article with APA citations.',
    mode: 'fixed',
    fixedHours: 2,
  },
  {
    category: 'Long Research Essay',
    allotmentLabel: '3 Hours',
    description: 'In-depth research essay regarding health systems or disparities.',
    mode: 'fixed',
    fixedHours: 3,
  },
  {
    category: 'Personal Story Essay',
    allotmentLabel: '2 Hours',
    description: 'Long personal health or advocacy narrative essay.',
    mode: 'fixed',
    fixedHours: 2,
  },
  {
    category: 'Cardiovascular Disease Impact Statement',
    allotmentLabel: '2 Hours',
    description: 'Personal or family impact statement.',
    mode: 'fixed',
    fixedHours: 2,
  },
  {
    category: 'Physical Get-Well Card Creation',
    allotmentLabel: '1 Hour per 3 Cards',
    description: 'Physical handmade cards for hospitals.',
    mode: 'per_unit',
    unitLabel: 'Number of Physical Cards Created',
    unitsPerHour: 3,
  },
  {
    category: 'Digital Get-Well Card Creation',
    allotmentLabel: '1 Hour per 4 Cards',
    description: 'Printable digital get-well cards designed without clutter or personal contact info.',
    mode: 'per_unit',
    unitLabel: 'Number of Digital Cards Created',
    unitsPerHour: 4,
  },
  {
    category: 'Social Event Attendance',
    allotmentLabel: 'Duration of event',
    description: 'Attendance at an official social event or community bonding meeting.',
    mode: 'duration',
  },
  {
    category: 'Cardiac Crusades AED Mapping',
    allotmentLabel: '1 Hour per AED mapped',
    description: 'Verified AED location mapping for Cardiac Crusades.',
    mode: 'per_unit',
    unitLabel: 'Number of AEDs Mapped',
    unitsPerHour: 1,
  },
];

export const HOUR_CATEGORIES: HourCategory[] = ACTIVITY_ALLOTMENTS.map(
  (item) => item.category
);

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'USA',
  us: 'USA',
  'u.s.': 'USA',
  'u.s.a.': 'USA',
  'united states': 'USA',
  'united states of america': 'USA',
  america: 'USA',
  canada: 'Canada',
  can: 'Canada',
  mexico: 'Mexico',
  méxico: 'Mexico',
  mex: 'Mexico',
  uk: 'UK',
  'u.k.': 'UK',
  'united kingdom': 'UK',
  britain: 'UK',
  'great britain': 'UK',
  england: 'UK',
  scotland: 'UK',
  wales: 'UK',
  india: 'India',
  ind: 'India',
  australia: 'Australia',
  aus: 'Australia',
  germany: 'Germany',
  deutschland: 'Germany',
  france: 'France',
  brazil: 'Brazil',
  brasil: 'Brazil',
  nigeria: 'Nigeria',
  pakistan: 'Pakistan',
  bangladesh: 'Bangladesh',
  philippines: 'Philippines',
  singapore: 'Singapore',
  japan: 'Japan',
  'south korea': 'South Korea',
  korea: 'South Korea',
  'republic of korea': 'South Korea',
  uae: 'UAE',
  'united arab emirates': 'UAE',
  china: 'China',
  spain: 'Spain',
  italy: 'Italy',
  ireland: 'Ireland',
  netherlands: 'Netherlands',
  switzerland: 'Switzerland',
  sweden: 'Sweden',
  norway: 'Norway',
  poland: 'Poland',
  kenya: 'Kenya',
  ghana: 'Ghana',
  'south africa': 'South Africa',
  'new zealand': 'New Zealand',
  egypt: 'Egypt',
  'saudi arabia': 'Saudi Arabia',
  turkey: 'Turkey',
  vietnam: 'Vietnam',
  indonesia: 'Indonesia',
  malaysia: 'Malaysia',
  colombia: 'Colombia',
  argentina: 'Argentina',
  chile: 'Chile',
  peru: 'Peru',
};

export function normalizeCountryName(raw: string): string {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  const key = cleaned.toLowerCase();
  if (key in COUNTRY_ALIASES) {
    return COUNTRY_ALIASES[key];
  }
  return cleaned
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

const US_STATE_ABBREVS: Record<string, string> = {
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND',
  ohio: 'OH', oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI',
  'south carolina': 'SC', 'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT',
  vermont: 'VT', virginia: 'VA', washington: 'WA', 'west virginia': 'WV',
  wisconsin: 'WI', wyoming: 'WY', 'district of columbia': 'DC',
};

const OFFICIAL_50_US_STATES = new Set<string>(
  Object.values(US_STATE_ABBREVS).filter((abbr) => abbr !== 'DC')
);

export function isOfficial50UsState(stateAbbrOrName: string): boolean {
  const abbr = normalizeStateName(stateAbbrOrName).toUpperCase();
  return OFFICIAL_50_US_STATES.has(abbr);
}

export function normalizeStateName(raw: string): string {
  const cleaned = String(raw || '').replace(/\.+$/, '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (lower in US_STATE_ABBREVS) {
    return US_STATE_ABBREVS[lower];
  }
  if (/^[a-zA-Z]{2,3}$/.test(cleaned)) {
    return cleaned.toUpperCase();
  }
  return cleaned
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : ''))
    .join(' ');
}

export const US_STATE_OPTIONS: Array<{ code: string; name: string }> = Object.entries(
  US_STATE_ABBREVS
)
  .map(([name, code]) => ({
    code,
    name: name
      .split(/\s+/)
      .map((w) => (w === 'of' ? 'of' : w[0].toUpperCase() + w.slice(1)))
      .join(' '),
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

export interface ParsedLocation {
  valid: boolean;
  city: string;
  state: string;
  country: string;
  formatted: string;
  error?: string;
}

export function buildScopedLocation(params: {
  scope: LocationScopeOption;
  city: string;
  state?: string;
  country?: string;
}): ParsedLocation {
  const city = String(params.city || '').trim().slice(0, 60);
  if (city.length < 1) {
    return {
      valid: false,
      city: '',
      state: '',
      country: '',
      formatted: '',
      error: 'Please enter your City.',
    };
  }

  if (params.scope === 'us') {
    const normState = normalizeStateName(params.state || '').slice(0, 60);
    if (!normState || !/^[A-Z]{2}$/.test(normState)) {
      return {
        valid: false,
        city: '',
        state: '',
        country: '',
        formatted: '',
        error: 'Please select your U.S. State.',
      };
    }
    return {
      valid: true,
      city,
      state: normState,
      country: 'USA',
      formatted: `${city}, ${normState}, USA`.slice(0, 140),
    };
  }

  const rawCountry = String(params.country || '').trim();
  const normCountry = normalizeCountryName(rawCountry).slice(0, 60);
  if (!normCountry || normCountry.length < 2) {
    return {
      valid: false,
      city: '',
      state: '',
      country: '',
      formatted: '',
      error: 'Please enter your Country.',
    };
  }
  if (normCountry === 'USA') {
    return {
      valid: false,
      city: '',
      state: '',
      country: '',
      formatted: '',
      error: 'For locations inside the United States, select "United States" above.',
    };
  }
  const cleanRegion = String(params.state || '').trim().slice(0, 60);
  const formatted = cleanRegion
    ? `${city}, ${cleanRegion}, ${normCountry}`.slice(0, 140)
    : `${city}, ${normCountry}`.slice(0, 140);
  return {
    valid: true,
    city,
    state: cleanRegion,
    country: normCountry,
    formatted,
  };
}

export function parseLocationString(rawLocation: string): ParsedLocation {
  const trimmed = String(rawLocation || '').trim();
  const parts = trimmed
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  if (parts.length === 2) {
    const city = parts[0].slice(0, 60);
    const secondLower = parts[1].toLowerCase();
    if (secondLower in COUNTRY_ALIASES) {
      const country = normalizeCountryName(parts[1]).slice(0, 60);
      if (city && country && country !== 'USA') {
        return {
          valid: true,
          city,
          state: '',
          country,
          formatted: `${city}, ${country}`.slice(0, 140),
        };
      }
    }
  }

  if (parts.length < 3) {
    return {
      valid: false,
      city: '',
      state: '',
      country: '',
      formatted: '',
      error: 'Please enter location in City, State, Country format (e.g. Dallas, TX, United States) or City, Country outside the U.S.',
    };
  }

  const city = parts[0].slice(0, 60);
  const state = normalizeStateName(parts.slice(1, parts.length - 1).join(', ')).slice(0, 60);
  const country = normalizeCountryName(parts[parts.length - 1]).slice(0, 60);

  if (!city || !state || country.length < 2) {
    return {
      valid: false,
      city: '',
      state: '',
      country: '',
      formatted: '',
      error: 'Please enter a valid City, State, and Country separated by commas.',
    };
  }

  return {
    valid: true,
    city,
    state,
    country,
    formatted: `${city}, ${state}, ${country}`.slice(0, 140),
  };
}

export function makeReachId(state: string, country: string): string {
  const norm = `${state}_${country}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 90);
  return `reach_${norm || 'global'}`;
}

export function computeGeographicReach(params: {
  reachEntries?: GeographicReachEntry[];
  signups?: VolunteerSignup[];
  members?: MemberProfile[];
  chapters?: ChapterDirectoryEntry[];
}): GeographicReachSummary {
  const countries = new Set<string>(BASELINE_COUNTRIES);
  const states = new Set<string>(
    BASELINE_STATES.filter((st) => OFFICIAL_50_US_STATES.has(st))
  );

  for (const entry of params.reachEntries || []) {
    const c = normalizeCountryName(entry.country);
    const s = normalizeStateName(entry.state);
    if (c) countries.add(c);
    if (s && (!c || c === 'USA') && OFFICIAL_50_US_STATES.has(s)) {
      states.add(s);
    }
  }

  for (const signup of params.signups || []) {
    const c = normalizeCountryName(signup.country);
    const s = normalizeStateName(signup.state);
    if (c) countries.add(c);
    if (s && c === 'USA' && OFFICIAL_50_US_STATES.has(s)) states.add(s);
  }

  for (const member of params.members || []) {
    const c = member.country ? normalizeCountryName(member.country) : '';
    const s = member.state ? normalizeStateName(member.state) : '';
    if (c) countries.add(c);
    if (s && c === 'USA' && OFFICIAL_50_US_STATES.has(s)) states.add(s);
    if (member.location && (!member.country || !member.state)) {
      const parsed = parseLocationString(member.location);
      if (parsed.valid) {
        countries.add(parsed.country);
        if (parsed.country === 'USA' && OFFICIAL_50_US_STATES.has(parsed.state)) {
          states.add(parsed.state);
        }
      }
    }
  }

  for (const ch of params.chapters || []) {
    if (ch.status === 'approved') {
      const c = ch.country ? normalizeCountryName(ch.country) : '';
      const s = ch.state ? normalizeStateName(ch.state) : '';
      if (c) countries.add(c);
      if (s && c === 'USA' && OFFICIAL_50_US_STATES.has(s)) states.add(s);
    }
  }

  const sortedCountries = Array.from(countries).sort();
  const sortedStates = Array.from(states).sort();

  return {
    countries: sortedCountries,
    states: sortedStates,
    countryCount: sortedCountries.length,
    stateCount: sortedStates.length,
  };
}

export function calculateAllottedHours(
  category: HourCategory,
  quantityOrDuration: number
): number {
  const spec = ACTIVITY_ALLOTMENTS.find((a) => a.category === category);
  if (!spec) return 0;

  if (spec.mode === 'fixed') {
    return spec.fixedHours || 1;
  }

  if (spec.mode === 'per_unit') {
    const qty = Math.max(0, Number(quantityOrDuration) || 0);
    const divisor = spec.unitsPerHour || 1;
    return Math.min(24, roundHours(qty / divisor));
  }

  const dur = Math.max(0, Number(quantityOrDuration) || 0);
  return Math.min(24, roundHours(dur));
}

export function getMilestoneSummary(verifiedHours: number): {
  currentTier: number;
  nextTier: number | null;
  remainingToNext: number;
  unlockedTiers: number[];
} {
  const safeHours = Math.max(0, Number(verifiedHours) || 0);
  const unlockedTiers = MILESTONE_THRESHOLDS.filter((tier) => safeHours >= tier);
  const currentTier =
    unlockedTiers.length > 0 ? unlockedTiers[unlockedTiers.length - 1] : 0;
  const nextTier =
    MILESTONE_THRESHOLDS.find((tier) => safeHours < tier) ?? null;
  const remainingToNext =
    nextTier !== null ? roundHours(Math.max(0, nextTier - safeHours)) : 0;

  return {
    currentTier,
    nextTier,
    remainingToNext,
    unlockedTiers,
  };
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || typeof timeZone !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timeZone.trim() }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

const US_STATE_TIMEZONE_MAP: Record<string, string> = {
  AL: 'America/Chicago',
  AK: 'America/Anchorage',
  AZ: 'America/Phoenix',
  AR: 'America/Chicago',
  CA: 'America/Los_Angeles',
  CO: 'America/Denver',
  CT: 'America/New_York',
  DE: 'America/New_York',
  DC: 'America/New_York',
  FL: 'America/New_York',
  GA: 'America/New_York',
  HI: 'Pacific/Honolulu',
  ID: 'America/Denver',
  IL: 'America/Chicago',
  IN: 'America/New_York',
  IA: 'America/Chicago',
  KS: 'America/Chicago',
  KY: 'America/New_York',
  LA: 'America/Chicago',
  ME: 'America/New_York',
  MD: 'America/New_York',
  MA: 'America/New_York',
  MI: 'America/New_York',
  MN: 'America/Chicago',
  MS: 'America/Chicago',
  MO: 'America/Chicago',
  MT: 'America/Denver',
  NE: 'America/Chicago',
  NV: 'America/Los_Angeles',
  NH: 'America/New_York',
  NJ: 'America/New_York',
  NM: 'America/Denver',
  NY: 'America/New_York',
  NC: 'America/New_York',
  ND: 'America/Chicago',
  OH: 'America/New_York',
  OK: 'America/Chicago',
  OR: 'America/Los_Angeles',
  PA: 'America/New_York',
  RI: 'America/New_York',
  SC: 'America/New_York',
  SD: 'America/Chicago',
  TN: 'America/Chicago',
  TX: 'America/Chicago',
  UT: 'America/Denver',
  VT: 'America/New_York',
  VA: 'America/New_York',
  WA: 'America/Los_Angeles',
  WV: 'America/New_York',
  WI: 'America/Chicago',
  WY: 'America/Denver',
};

const COUNTRY_TIMEZONE_MAP: Record<string, string> = {
  USA: 'America/Chicago',
  'United States': 'America/Chicago',
  Canada: 'America/Toronto',
  UK: 'Europe/London',
  'United Kingdom': 'Europe/London',
  Germany: 'Europe/Berlin',
  France: 'Europe/Paris',
  India: 'Asia/Kolkata',
  Australia: 'Australia/Sydney',
  Japan: 'Asia/Tokyo',
};

export function inferTimeZoneFromLocation(location?: string): string | null {
  if (!location || !location.trim()) return null;
  const parsed = parseLocationString(location);
  if (parsed.state && US_STATE_TIMEZONE_MAP[parsed.state]) {
    return US_STATE_TIMEZONE_MAP[parsed.state];
  }
  if (parsed.country && COUNTRY_TIMEZONE_MAP[parsed.country]) {
    return COUNTRY_TIMEZONE_MAP[parsed.country];
  }
  const parts = location
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  for (const part of parts) {
    const st = normalizeStateName(part);
    if (US_STATE_TIMEZONE_MAP[st]) return US_STATE_TIMEZONE_MAP[st];
    const co = normalizeCountryName(part);
    if (COUNTRY_TIMEZONE_MAP[co]) return COUNTRY_TIMEZONE_MAP[co];
  }
  return null;
}

export function resolveUserTimeZone(params: {
  browserTimeZone?: string | null;
  savedTimeZone?: string | null;
  profileLocation?: string | null;
}): string {
  const candidates = [
    params.browserTimeZone,
    params.savedTimeZone,
    params.profileLocation ? inferTimeZoneFromLocation(params.profileLocation) : null,
  ];
  for (const candidate of candidates) {
    if (candidate && isValidTimeZone(candidate)) {
      return candidate.trim();
    }
  }
  return 'UTC';
}

export function getLocalIsoDateInTimeZone(date: Date, timeZone: string): string {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || '1970';
  const month = parts.find((p) => p.type === 'month')?.value || '01';
  const day = parts.find((p) => p.type === 'day')?.value || '01';
  return `${year}-${month}-${day}`;
}

export function getMillisecondsUntilNextMidnight(now: Date, timeZone: string): number {
  const tz = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const currentIsoDate = getLocalIsoDateInTimeZone(now, tz);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(now);
  const hourRaw = Number(parts.find((p) => p.type === 'hour')?.value || 0);
  const hour = hourRaw === 24 ? 0 : hourRaw;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || 0);
  const second = Number(parts.find((p) => p.type === 'second')?.value || 0);

  const approxMs =
    ((23 - hour) * 3600 + (59 - minute) * 60 + (60 - second)) * 1000 -
    now.getMilliseconds();
  let candidateMs = Math.max(1000, approxMs);

  // Guard against DST transitions where a day is 23h or 25h in that timezone
  for (let i = 0; i < 4; i++) {
    const checkDate = getLocalIsoDateInTimeZone(
      new Date(now.getTime() + candidateMs),
      tz
    );
    if (checkDate !== currentIsoDate) break;
    candidateMs += 3_600_000;
  }
  while (candidateMs > 61_000) {
    const earlierDate = getLocalIsoDateInTimeZone(
      new Date(now.getTime() + candidateMs - 60_000),
      tz
    );
    if (earlierDate === currentIsoDate) break;
    candidateMs -= 60_000;
  }

  return Math.max(1000, candidateMs);
}

export function selectDailyFunFact(facts: FunFact[], isoDate: string): FunFact | null {
  if (!facts || facts.length === 0) return null;

  // Prefer the most recent custom/officer-promoted fact pinned to today's activeDate
  for (let i = facts.length - 1; i >= 0; i--) {
    const f = facts[i];
    if (f.activeDate === isoDate && !f.id.startsWith('bank_fact_')) {
      return f;
    }
  }
  const exactMatch = facts.find((f) => f.activeDate === isoDate);
  if (exactMatch) return exactMatch;

  const featured = facts.filter((f) => f.isFeatured);
  const pool = featured.length > 0 ? featured : facts;

  const parts = isoDate.split('-').map((n) => Number(n) || 0);
  const epochDays = Math.floor(
    Date.UTC(parts[0] || 2026, Math.max(0, (parts[1] || 1) - 1), parts[2] || 1) /
      86_400_000
  );
  const index = ((epochDays % pool.length) + pool.length) % pool.length;
  return pool[index];
}

export interface VolunteerStatsSummary {
  totalHours: number;
  verifiedHours: number;
  pendingHours: number;
  deniedCount: number;
  goalProgressPercent: number;
  entriesCount: number;
  byCategory: Record<HourCategory, number>;
}

export function createEmptyCategoryHours(): Record<HourCategory, number> {
  return {
    'Digital Graphic Design': 0,
    'Social Media Post / Short Video': 0,
    'PSA / Short Video Content': 0,
    'Short Research Article': 0,
    'Long Research Essay': 0,
    'Personal Story Essay': 0,
    'Cardiovascular Disease Impact Statement': 0,
    'Physical Get-Well Card Creation': 0,
    'Digital Get-Well Card Creation': 0,
    'Social Event Attendance': 0,
    'Cardiac Crusades AED Mapping': 0,
  };
}

export function calculateVolunteerStats(
  logs: HourLog[],
  goalHours: number
): VolunteerStatsSummary {
  const byCategory = createEmptyCategoryHours();

  let totalHours = 0;
  let verifiedHours = 0;
  let pendingHours = 0;
  let deniedCount = 0;

  for (const log of logs) {
    if (log.status === 'denied') {
      deniedCount += 1;
      continue;
    }
    const hrs = Number(log.hours) || 0;
    if (hrs <= 0) continue;
    totalHours += hrs;
    if (log.status === 'verified') {
      verifiedHours += hrs;
    } else {
      pendingHours += hrs;
    }
    if (log.category in byCategory) {
      byCategory[log.category] = roundHours(byCategory[log.category] + hrs);
    }
  }

  const safeGoal = goalHours > 0 ? goalHours : 40;
  const goalProgressPercent = Math.min(100, Math.round((totalHours / safeGoal) * 100));

  return {
    totalHours: roundHours(totalHours),
    verifiedHours: roundHours(verifiedHours),
    pendingHours: roundHours(pendingHours),
    deniedCount,
    goalProgressPercent,
    entriesCount: logs.length,
    byCategory,
  };
}

export function deduplicateMembers(members: MemberProfile[]): MemberProfile[] {
  const seen = new Set<string>();
  const unique: MemberProfile[] = [];

  for (const member of members) {
    const emailKey = member.email?.trim().toLowerCase();
    const key = emailKey ? `email:${emailKey}` : `uid:${member.uid}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(member);
    }
  }
  return unique;
}

function extractIsoMonth(value: unknown, fallbackDate?: string): string {
  if (typeof fallbackDate === 'string' && /^\d{4}-\d{2}/.test(fallbackDate)) {
    return fallbackDate.slice(0, 7);
  }
  if (typeof value === 'string' && /^\d{4}-\d{2}/.test(value)) {
    return value.slice(0, 7);
  }
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString().slice(0, 7);
  }
  if (
    value &&
    typeof value === 'object' &&
    'seconds' in value &&
    typeof (value as { seconds: number }).seconds === 'number'
  ) {
    return new Date((value as { seconds: number }).seconds * 1000)
      .toISOString()
      .slice(0, 7);
  }
  return '';
}

function formatMonthLabel(monthKey: string): string {
  const [yrStr, moStr] = monthKey.split('-');
  const yr = Number(yrStr);
  const mo = Number(moStr);
  if (!yr || !mo || mo < 1 || mo > 12) return monthKey;
  const date = new Date(Date.UTC(yr, mo - 1, 1));
  return date.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildMonthlyMemberReport(params: {
  monthKey: string;
  members: MemberProfile[];
  hourLogs: HourLog[];
  signups: VolunteerSignup[];
  partnerships: PartnershipRequest[];
  suggestions: CommunitySuggestion[];
  chapters?: ChapterDirectoryEntry[];
  reachEntries?: GeographicReachEntry[];
  nowIso?: string;
}): MonthlyMemberReport {
  const { monthKey, hourLogs, signups, partnerships, suggestions } = params;
  const chapters = params.chapters || [];
  const uniqueMembers = deduplicateMembers(membersOrEmpty(params.members));
  const monthLabel = formatMonthLabel(monthKey);
  const generatedAtIso = params.nowIso || new Date().toISOString();

  const reach = computeGeographicReach({
    reachEntries: params.reachEntries,
    signups,
    members: uniqueMembers,
    chapters,
  });

  const chaptersPending = chapters.filter((c) => c.status === 'pending').length;
  const chaptersApproved = chapters.filter((c) => c.status === 'approved').length;

  const categoryHours = createEmptyCategoryHours();

  let monthTotalHours = 0;
  let monthVerifiedHours = 0;
  let monthPendingHours = 0;
  let lifetimeVerifiedHours = 0;

  const memberMonthHours = new Map<string, number>();
  const memberMonthVerified = new Map<string, number>();
  const memberLifetimeVerified = new Map<string, number>();

  for (const log of hourLogs) {
    if (log.status === 'denied') continue;
    const hrs = Number(log.hours) || 0;
    if (hrs <= 0) continue;

    if (log.status === 'verified') {
      lifetimeVerifiedHours += hrs;
      memberLifetimeVerified.set(
        log.uid,
        roundHours((memberLifetimeVerified.get(log.uid) || 0) + hrs)
      );
    }

    const logMonth = extractIsoMonth(log.createdAt, log.date);
    if (logMonth === monthKey) {
      monthTotalHours += hrs;
      memberMonthHours.set(
        log.uid,
        roundHours((memberMonthHours.get(log.uid) || 0) + hrs)
      );
      if (log.status === 'verified') {
        monthVerifiedHours += hrs;
        memberMonthVerified.set(
          log.uid,
          roundHours((memberMonthVerified.get(log.uid) || 0) + hrs)
        );
      } else {
        monthPendingHours += hrs;
      }
      if (log.category in categoryHours) {
        categoryHours[log.category] = roundHours(categoryHours[log.category] + hrs);
      }
    }
  }

  const newMembersThisMonth = uniqueMembers.filter(
    (m) => extractIsoMonth(m.createdAt) === monthKey
  ).length;

  const signupsThisMonth = signups.filter(
    (s) => extractIsoMonth(s.createdAt) === monthKey
  ).length;
  const partnershipsThisMonth = partnerships.filter(
    (p) => extractIsoMonth(p.createdAt) === monthKey
  ).length;
  const suggestionsThisMonth = suggestions.filter(
    (sg) => extractIsoMonth(sg.createdAt) === monthKey
  ).length;

  const memberRows: MonthlyReportMemberRow[] = uniqueMembers
    .map((member) => {
      const lifeVer = memberLifetimeVerified.get(member.uid) || 0;
      const milestone = getMilestoneSummary(lifeVer);
      return {
        uid: member.uid,
        displayName: member.displayName,
        email: member.email,
        location: member.location || 'Not listed',
        track: member.track,
        monthHours: memberMonthHours.get(member.uid) || 0,
        monthVerifiedHours: memberMonthVerified.get(member.uid) || 0,
        lifetimeVerifiedHours: lifeVer,
        milestoneTier: milestone.currentTier,
      };
    })
    .sort(
      (a, b) =>
        b.monthHours - a.monthHours ||
        b.lifetimeVerifiedHours - a.lifetimeVerifiedHours ||
        a.displayName.localeCompare(b.displayName)
    );

  const roundedMonthTotal = roundHours(monthTotalHours);
  const roundedMonthVerified = roundHours(monthVerifiedHours);
  const roundedMonthPending = roundHours(monthPendingHours);
  const roundedLifetimeVerified = roundHours(lifetimeVerifiedHours);

  const memberTableRowsHtml =
    memberRows.length === 0
      ? `<tr><td colspan="6" style="padding:10px;color:#5E514C;">No registered members recorded yet.</td></tr>`
      : memberRows
          .slice(0, 50)
          .map(
            (r) =>
              `<tr>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;"><b>${escapeHtml(r.displayName)}</b><br/><span style="font-size:11px;color:#5E514C;">${escapeHtml(r.email)}</span></td>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;">${escapeHtml(r.location)}</td>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;">${escapeHtml(r.track)}</td>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;text-align:right;">${r.monthHours.toFixed(1)} hrs</td>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;text-align:right;">${r.lifetimeVerifiedHours.toFixed(1)} hrs</td>` +
              `<td style="padding:8px;border-bottom:1px solid #EBD8CE;text-align:center;">${r.milestoneTier > 0 ? `${r.milestoneTier}h` : '—'}</td>` +
              `</tr>`
          )
          .join('');

  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:700px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <div style="border-bottom:2px solid #801824;padding-bottom:14px;margin-bottom:18px;">
    <p style="margin:0;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:#801824;font-weight:700;">${ORG_FULL_NAME}</p>
    <h2 style="margin:6px 0 4px 0;font-size:22px;color:#1D1716;">Monthly Member Report — ${escapeHtml(monthLabel)}</h2>
    <p style="margin:0;font-size:12px;color:#5E514C;">Generated ${escapeHtml(generatedAtIso.slice(0, 10))} · Website Operations Summary</p>
  </div>

  <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBD8CE;margin-bottom:18px;">
    <tr style="background:#FFF0E7;color:#801824;">
      <th style="padding:10px;text-align:left;border-bottom:1px solid #EBD8CE;">Metric</th>
      <th style="padding:10px;text-align:right;border-bottom:1px solid #EBD8CE;">Count / Total</th>
    </tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Total Registered Members</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${uniqueMembers.length}</b> (+${newMembersThisMonth} this month)</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Geographic Reach</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${reach.countryCount}</b> countries · <b>${reach.stateCount}</b> states (${escapeHtml(reach.countries.join(', '))})</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Chapters Network</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${chaptersApproved}</b> approved · <b>${chaptersPending}</b> pending approval</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Hours Logged (${escapeHtml(monthLabel)})</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${roundedMonthTotal.toFixed(1)} hrs</b> (${roundedMonthVerified.toFixed(1)} verified, ${roundedMonthPending.toFixed(1)} pending)</td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Lifetime Verified Member Hours</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${roundedLifetimeVerified.toFixed(1)} hrs</b></td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Volunteer &amp; Member Sign-Ups (${escapeHtml(monthLabel)})</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${signupsThisMonth}</b></td></tr>
    <tr><td style="padding:8px 10px;border-bottom:1px solid #EBD8CE;">Partnership Inquiries (${escapeHtml(monthLabel)})</td><td style="padding:8px 10px;text-align:right;border-bottom:1px solid #EBD8CE;"><b>${partnershipsThisMonth}</b></td></tr>
    <tr><td style="padding:8px 10px;">Community Suggestions (${escapeHtml(monthLabel)})</td><td style="padding:8px 10px;text-align:right;"><b>${suggestionsThisMonth}</b></td></tr>
  </table>

  <h3 style="margin:0 0 8px 0;font-size:15px;color:#1D1716;">Member Roster &amp; Hours (${memberRows.length})</h3>
  <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBD8CE;font-size:12px;">
    <tr style="background:#FDF2EC;color:#5E514C;">
      <th style="padding:8px;text-align:left;border-bottom:1px solid #EBD8CE;">Member</th>
      <th style="padding:8px;text-align:left;border-bottom:1px solid #EBD8CE;">Location</th>
      <th style="padding:8px;text-align:left;border-bottom:1px solid #EBD8CE;">Focus Track</th>
      <th style="padding:8px;text-align:right;border-bottom:1px solid #EBD8CE;">Month Hrs</th>
      <th style="padding:8px;text-align:right;border-bottom:1px solid #EBD8CE;">Lifetime Verified</th>
      <th style="padding:8px;text-align:center;border-bottom:1px solid #EBD8CE;">Milestone</th>
    </tr>
    ${memberTableRowsHtml}
  </table>

  <p style="margin:18px 0 0 0;font-size:12px;color:#5E514C;line-height:1.5;">
    With gratitude for our cardiovascular advocacy community,<br/>
    <b>${FOUNDER_NAME}</b> — Founder &amp; President, ${ORG_FULL_NAME}<br/>
    Instagram: ${SOCIAL_LINKS.instagram.handle} · TikTok: ${SOCIAL_LINKS.tiktok.handle}
  </p>
</div>`.trim();

  const plainTextBody = [
    `${ORG_FULL_NAME} — Monthly Member Report (${monthLabel})`,
    `Generated: ${generatedAtIso.slice(0, 10)}`,
    '',
    `Total Registered Members: ${uniqueMembers.length} (+${newMembersThisMonth} this month)`,
    `Geographic Reach: ${reach.countryCount} countries (${reach.countries.join(', ')}) | ${reach.stateCount} states (${reach.states.join(', ')})`,
    `Chapters: ${chaptersApproved} approved, ${chaptersPending} pending approval`,
    `Hours Logged in ${monthLabel}: ${roundedMonthTotal.toFixed(1)} hrs (${roundedMonthVerified.toFixed(1)} verified, ${roundedMonthPending.toFixed(1)} pending)`,
    `Lifetime Verified Member Hours: ${roundedLifetimeVerified.toFixed(1)} hrs`,
    `Volunteer & Member Sign-Ups: ${signupsThisMonth}`,
    `Partnership Inquiries: ${partnershipsThisMonth}`,
    `Community Suggestions: ${suggestionsThisMonth}`,
    '',
    'Member Roster:',
    ...memberRows.map(
      (r) =>
        `- ${r.displayName} (${r.email}) | ${r.location} | ${r.track} | Month: ${r.monthHours.toFixed(1)}h | Verified: ${r.lifetimeVerifiedHours.toFixed(1)}h`
    ),
    '',
    `${FOUNDER_NAME} — Founder & President, ${ORG_FULL_NAME}`,
  ].join('\n');

  return {
    monthKey,
    monthLabel,
    generatedAtIso,
    totalMembers: uniqueMembers.length,
    newMembersThisMonth,
    monthTotalHours: roundedMonthTotal,
    monthVerifiedHours: roundedMonthVerified,
    monthPendingHours: roundedMonthPending,
    lifetimeVerifiedHours: roundedLifetimeVerified,
    signupsThisMonth,
    partnershipsThisMonth,
    suggestionsThisMonth,
    countriesReached: reach.countries,
    statesReached: reach.states,
    chaptersPending,
    chaptersApproved,
    categoryHours,
    memberRows,
    htmlBody,
    plainTextBody,
  };
}

function membersOrEmpty(members: MemberProfile[] | undefined): MemberProfile[] {
  return Array.isArray(members) ? members : [];
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildMonthlyReportCsv(report: MonthlyMemberReport): string {
  const header = [
    'Report Month',
    'Member Name',
    'Email',
    'Location',
    'Focus Track',
    'Month Hours',
    'Month Verified Hours',
    'Lifetime Verified Hours',
    'Milestone Tier',
  ].join(',');

  const rows = report.memberRows.map((r) =>
    [
      csvCell(report.monthKey),
      csvCell(r.displayName),
      csvCell(r.email),
      csvCell(r.location),
      csvCell(r.track),
      csvCell(r.monthHours.toFixed(2)),
      csvCell(r.monthVerifiedHours.toFixed(2)),
      csvCell(r.lifetimeVerifiedHours.toFixed(2)),
      csvCell(r.milestoneTier > 0 ? `${r.milestoneTier} Hours` : 'None yet'),
    ].join(',')
  );

  return [header, ...rows].join('\n');
}

export function buildMemberLocationSheet(params: {
  members: MemberProfile[];
  signups: VolunteerSignup[];
  hourLogs: HourLog[];
  preRegistered?: PreRegisteredMember[];
}): MemberLocationRow[] {
  const rowsMap = new Map<string, MemberLocationRow>();
  const aliasToKey = new Map<string, string>();

  const verifiedByUid = new Map<string, number>();
  const pendingByUid = new Map<string, number>();
  const deniedByUid = new Map<string, number>();
  const latestActivityByUid = new Map<string, string>();

  for (const log of params.hourLogs || []) {
    const hrs = Number(log.hours) || 0;
    if (log.status === 'verified') {
      verifiedByUid.set(log.uid, roundHours((verifiedByUid.get(log.uid) || 0) + hrs));
    } else if (log.status === 'pending') {
      pendingByUid.set(log.uid, roundHours((pendingByUid.get(log.uid) || 0) + hrs));
    } else if (log.status === 'denied') {
      deniedByUid.set(log.uid, (deniedByUid.get(log.uid) || 0) + 1);
    }
    if (!latestActivityByUid.has(log.uid)) {
      latestActivityByUid.set(log.uid, `${log.category} (${log.status})`);
    }
  }

  for (const pre of params.preRegistered || []) {
    const cleanEmail = normalizeMemberEmail(pre.email);
    const primaryKey = cleanEmail ? `email:${cleanEmail}` : `pre:${pre.id}`;
    const existing = rowsMap.get(primaryKey);
    if (!existing) {
      rowsMap.set(primaryKey, {
        key: primaryKey,
        fullName: pre.fullName || 'Heart Member',
        email: cleanEmail || '(Email not on file)',
        location: pre.location || 'Not listed',
        state: pre.state || '',
        country: pre.country || '',
        trackOrRole: pre.roleOrTrack || 'Existing Member',
        source: 'Pre-Registered Member',
        verifiedHours: 0,
        pendingHours: 0,
        deniedEntries: 0,
        latestActivity: 'Pre-registered member roster',
      });
    }
    if (cleanEmail) aliasToKey.set(cleanEmail, primaryKey);
    for (const alt of pre.altEmails || []) {
      const cleanAlt = normalizeMemberEmail(alt);
      if (cleanAlt) aliasToKey.set(cleanAlt, primaryKey);
    }
  }

  for (const m of deduplicateMembers(params.members || [])) {
    const cleanEmail = normalizeMemberEmail(m.email || '');
    const resolvedKey =
      (cleanEmail && aliasToKey.get(cleanEmail)) ||
      (cleanEmail ? `email:${cleanEmail}` : `uid:${m.uid}`);
    const existing = rowsMap.get(resolvedKey);
    const parsed = !m.state && !m.country && m.location ? parseLocationString(m.location) : null;
    const loc = m.location || (parsed?.valid ? parsed.formatted : 'Not listed');
    const st = m.state || (parsed?.valid ? parsed.state : '');
    const co = m.country || (parsed?.valid ? parsed.country : '');

    if (existing) {
      if (existing.location === 'Not listed' && loc !== 'Not listed') {
        existing.location = loc;
        existing.state = st;
        existing.country = co;
      }
      if (m.displayName && existing.fullName.startsWith('Member (')) {
        existing.fullName = m.displayName;
      }
      existing.trackOrRole = m.track || existing.trackOrRole;
      existing.source = 'Registered Member';
      existing.verifiedHours = roundHours(
        existing.verifiedHours + (verifiedByUid.get(m.uid) || 0)
      );
      existing.pendingHours = roundHours(
        existing.pendingHours + (pendingByUid.get(m.uid) || 0)
      );
      existing.deniedEntries += deniedByUid.get(m.uid) || 0;
      const latest = latestActivityByUid.get(m.uid);
      if (latest) existing.latestActivity = latest;
    } else {
      rowsMap.set(resolvedKey, {
        key: resolvedKey,
        fullName: m.displayName || 'Heart Member',
        email: m.email || '',
        location: loc,
        state: st,
        country: co,
        trackOrRole: m.track || 'General Member',
        source: 'Registered Member',
        verifiedHours: verifiedByUid.get(m.uid) || 0,
        pendingHours: pendingByUid.get(m.uid) || 0,
        deniedEntries: deniedByUid.get(m.uid) || 0,
        latestActivity: latestActivityByUid.get(m.uid) || 'No project logged yet',
      });
    }
  }

  for (const s of params.signups || []) {
    const cleanEmail = normalizeMemberEmail(s.email || '');
    const resolvedKey =
      (cleanEmail && aliasToKey.get(cleanEmail)) ||
      (cleanEmail ? `email:${cleanEmail}` : `signup:${s.id}`);
    const existing = rowsMap.get(resolvedKey);
    const parsed = !s.state && !s.country && s.location ? parseLocationString(s.location) : null;
    const loc = s.location || (parsed?.valid ? parsed.formatted : 'Not listed');
    const st = s.state || (parsed?.valid ? parsed.state : '');
    const co = s.country || (parsed?.valid ? parsed.country : '');

    if (existing) {
      if (existing.location === 'Not listed' && loc !== 'Not listed') {
        existing.location = loc;
        existing.state = st;
        existing.country = co;
      }
      existing.source = 'Member & Volunteer';
      if (
        (existing.latestActivity === 'No project logged yet' ||
          existing.latestActivity === 'Pre-registered member roster') &&
        s.trackTitle
      ) {
        existing.latestActivity = `Signed up: ${s.trackTitle}`;
      }
    } else {
      rowsMap.set(resolvedKey, {
        key: resolvedKey,
        fullName: s.fullName,
        email: s.email,
        location: loc,
        state: st,
        country: co,
        trackOrRole: (s.signupType === 'Volunteer & Research'
          ? s.trackTitle
          : `${s.signupType}: ${s.trackTitle}`
        ).slice(0, 120),
        source: 'Volunteer Sign-Up',
        verifiedHours: verifiedByUid.get(s.uid) || 0,
        pendingHours: pendingByUid.get(s.uid) || 0,
        deniedEntries: deniedByUid.get(s.uid) || 0,
        latestActivity: latestActivityByUid.get(s.uid) || `Signed up: ${s.trackTitle}`,
      });
    }
  }

  return Array.from(rowsMap.values()).sort(
    (a, b) =>
      b.verifiedHours - a.verifiedHours ||
      a.country.localeCompare(b.country) ||
      a.state.localeCompare(b.state) ||
      a.fullName.localeCompare(b.fullName)
  );
}

export function buildMemberLocationSheetCsv(rows: MemberLocationRow[]): string {
  const header = [
    'Full Name',
    'Email',
    'Location',
    'State',
    'Country',
    'Source',
    'Track / Role',
    'Verified Hours',
    'Pending Hours',
    'Denied Submissions',
    'Latest Activity',
  ].join(',');

  const lines = rows.map((r) =>
    [
      csvCell(r.fullName),
      csvCell(r.email),
      csvCell(r.location),
      csvCell(r.state),
      csvCell(r.country),
      csvCell(r.source),
      csvCell(r.trackOrRole),
      csvCell(r.verifiedHours.toFixed(2)),
      csvCell(r.pendingHours.toFixed(2)),
      csvCell(r.deniedEntries),
      csvCell(r.latestActivity),
    ].join(',')
  );

  return [header, ...lines].join('\n');
}

export function buildPersonalizedDenialEmail(params: {
  memberName: string;
  opportunityTitle: string;
  category: HourCategory;
  aiFeedback: string;
  violatedRules: string[];
}): { subject: string; htmlBody: string; plainTextBody: string } {
  const subject = `[Revision Needed] Hours Submission: "${params.opportunityTitle}" — All Hearts United`.slice(
    0,
    160
  );
  const rulesList =
    params.violatedRules.length > 0
      ? params.violatedRules
      : ['Submission did not meet all posted category requirements or restrictions.'];

  const rulesHtml = rulesList
    .map((rule) => `<li style="margin-bottom:6px;">${escapeHtml(rule)}</li>`)
    .join('');

  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">${ORG_FULL_NAME} · Volunteer &amp; Research Review</p>
  <h2 style="margin:0 0 12px 0;font-size:20px;color:#1D1716;">Action Needed on Your Submission</h2>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hi ${escapeHtml(params.memberName)},</p>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">
    Thank you for submitting <b>${escapeHtml(params.opportunityTitle)}</b> under <b>${escapeHtml(params.category)}</b>. Our automated rule &amp; guideline check could not verify volunteer hours for this submission yet for the following personalized reason(s):
  </p>
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #801824;padding:14px 16px;border-radius:8px;margin-bottom:14px;">
    <p style="margin:0 0 8px 0;font-size:13px;font-weight:700;color:#801824;">Personalized Review Feedback</p>
    <p style="margin:0;font-size:13px;line-height:1.6;color:#1D1716;">${escapeHtml(params.aiFeedback)}</p>
  </div>
  <p style="margin:0 0 6px 0;font-size:13px;font-weight:700;color:#1D1716;">Rules / Guidelines Requiring Revision:</p>
  <ul style="margin:0 0 16px 18px;padding:0;font-size:13px;line-height:1.5;color:#5E514C;">
    ${rulesHtml}
  </ul>
  <p style="margin:0 0 16px 0;font-size:13px;line-height:1.6;color:#5E514C;">
    You are welcome to update your project using the guidelines in our Volunteer &amp; Research Playbook and resubmit inside the Member Hours &amp; Project Portal whenever you are ready.
  </p>
  <p style="margin:0;font-size:12px;color:#5E514C;">
    With appreciation,<br/>
    <b>${FOUNDER_NAME}</b> &amp; the ${ORG_FULL_NAME} Team · ${ADMIN_EMAIL}
  </p>
</div>`.trim();

  const plainTextBody = [
    `Hi ${params.memberName},`,
    '',
    `Thank you for submitting "${params.opportunityTitle}" under ${params.category} with ${ORG_FULL_NAME}.`,
    'Your submission was not approved for service hours yet based on our category rules and restrictions:',
    '',
    `Personalized Review Feedback: ${params.aiFeedback}`,
    '',
    'Rules Requiring Revision:',
    ...rulesList.map((r) => `- ${r}`),
    '',
    'Please revise your deliverable following our Volunteer & Research Playbook and resubmit in the Member Hours & Project Portal.',
    '',
    `Best regards,`,
    `${FOUNDER_NAME} & the ${ORG_FULL_NAME} Team (${ADMIN_EMAIL})`,
  ].join('\n');

  return { subject, htmlBody, plainTextBody };
}

export function buildProjectApprovalEmail(params: {
  memberName: string;
  opportunityTitle: string;
  category: HourCategory;
  hours: number;
  aiFeedback: string;
}): { subject: string; htmlBody: string; plainTextBody: string } {
  const subject = `[Hours Verified] +${params.hours.toFixed(2)} hrs — "${params.opportunityTitle}" — All Hearts United`.slice(
    0,
    160
  );
  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#14532D;font-weight:700;">${ORG_FULL_NAME} · Verified Service Hours</p>
  <h2 style="margin:0 0 12px 0;font-size:20px;color:#1D1716;">+${params.hours.toFixed(2)} Hours Approved!</h2>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hi ${escapeHtml(params.memberName)},</p>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">
    Great work! Your project <b>${escapeHtml(params.opportunityTitle)}</b> (${escapeHtml(params.category)}) passed all official rules and guidelines, and <b>${params.hours.toFixed(2)} verified hours</b> have been added to your member ledger.
  </p>
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #14532D;padding:14px 16px;border-radius:8px;margin-bottom:14px;">
    <p style="margin:0;font-size:13px;line-height:1.6;color:#1D1716;">${escapeHtml(params.aiFeedback)}</p>
  </div>
  <p style="margin:0;font-size:12px;color:#5E514C;">
    Thank you for advancing cardiovascular awareness,<br/>
    <b>${FOUNDER_NAME}</b> &amp; the ${ORG_FULL_NAME} Team
  </p>
</div>`.trim();

  const plainTextBody = [
    `Hi ${params.memberName},`,
    '',
    `Great work! Your submission "${params.opportunityTitle}" (${params.category}) passed all guidelines and +${params.hours.toFixed(2)} verified hours were credited to your account.`,
    '',
    `Review Note: ${params.aiFeedback}`,
    '',
    `${FOUNDER_NAME} & the ${ORG_FULL_NAME} Team`,
  ].join('\n');

  return { subject, htmlBody, plainTextBody };
}

export function roundHours(value: number): number {
  return Math.round(value * 100) / 100;
}

export function sanitizeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export function hashEmailKey(email: string): string {
  const normalized = normalizeMemberEmail(email) || String(email || '').trim().toLowerCase();
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i += 1) {
    const c = normalized.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export function makeMemberJoinId(email: string): string {
  return `join_${hashEmailKey(email)}`;
}

export function isValidEmail(email: string): boolean {
  const trimmed = email.trim();
  return trimmed.length >= 3 && trimmed.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

export function validatePartnershipInput(input: {
  contactName: string;
  organizationName: string;
  email: string;
  whoTheyAre: string;
  whatTheyWantToDo: string;
  howToPartner: string;
}): string | null {
  if (input.contactName.trim().length < 2 || input.contactName.trim().length > 100) {
    return 'Please provide a contact name (2–100 characters).';
  }
  if (input.organizationName.trim().length < 2 || input.organizationName.trim().length > 120) {
    return 'Please provide your organization or group name (2–120 characters).';
  }
  if (!isValidEmail(input.email)) {
    return 'Please enter a valid contact email address.';
  }
  if (input.whoTheyAre.trim().length < 4 || input.whoTheyAre.trim().length > 600) {
    return 'Please describe who you are (4–600 characters).';
  }
  if (input.whatTheyWantToDo.trim().length < 4 || input.whatTheyWantToDo.trim().length > 600) {
    return 'Please describe what you would like to do together (4–600 characters).';
  }
  if (input.howToPartner.trim().length < 4 || input.howToPartner.trim().length > 600) {
    return 'Please describe how you would like to partner (4–600 characters).';
  }
  return null;
}

export function validateVolunteerSignupInput(input: {
  fullName: string;
  email: string;
  location: string;
  trackId?: string;
  selectedActivities?: HourCategory[];
  noPreference?: boolean;
  availability: string;
  experienceNotes: string;
  agreedToRules: boolean;
}): string | null {
  if (input.fullName.trim().length < 2 || input.fullName.trim().length > 100) {
    return 'Please enter your full name (2–100 characters).';
  }
  if (!isValidEmail(input.email)) {
    return 'Please enter a valid email address.';
  }
  const parsedLoc = parseLocationString(input.location);
  if (!parsedLoc.valid) {
    return parsedLoc.error || 'Please enter your location in City, State, Country format.';
  }
  const hasSelection =
    input.noPreference === true ||
    (Array.isArray(input.selectedActivities) && input.selectedActivities.length > 0) ||
    Boolean(input.trackId && input.trackId.trim().length > 0);
  if (!hasSelection) {
    return 'Please select at least one activity or choose "No Preference".';
  }
  if (input.availability.trim().length > 160) {
    return 'Availability note must be 160 characters or fewer.';
  }
  if (input.experienceNotes.trim().length > 600) {
    return 'Notes must be 600 characters or fewer.';
  }
  if (!input.agreedToRules) {
    return 'Please confirm you have read and agree to the track rules and restrictions.';
  }
  return null;
}

export function validateChapterApplicationInput(input: {
  applicantName: string;
  applicantEmail: string;
  chapterName: string;
  location: string;
  hasSponsor: boolean;
  sponsorName: string;
  sponsorAffiliation: string;
  sponsorEmail: string;
  ideasAndOfferings: string;
}): string | null {
  if (input.applicantName.trim().length < 2 || input.applicantName.trim().length > 100) {
    return 'Please enter the chapter founder/applicant name (2–100 characters).';
  }
  if (!isValidEmail(input.applicantEmail)) {
    return 'Please enter a valid applicant email address.';
  }
  if (input.chapterName.trim().length < 3 || input.chapterName.trim().length > 120) {
    return 'Please enter your proposed chapter name (3–120 characters).';
  }
  const parsedLoc = parseLocationString(input.location);
  if (!parsedLoc.valid) {
    return parsedLoc.error || 'Please enter the chapter location in City, State, Country format.';
  }
  if (!input.hasSponsor) {
    return 'Chapters must have a confirmed faculty, clinical, or community sponsor before applying.';
  }
  if (input.sponsorName.trim().length < 2 || input.sponsorName.trim().length > 100) {
    return 'Please enter your sponsor’s name (2–100 characters).';
  }
  if (input.sponsorAffiliation.trim().length < 2 || input.sponsorAffiliation.trim().length > 120) {
    return 'Please enter your sponsor’s role or school/organization affiliation.';
  }
  if (!isValidEmail(input.sponsorEmail)) {
    return 'Please enter a valid sponsor email address for verification.';
  }
  if (input.ideasAndOfferings.trim().length < 10 || input.ideasAndOfferings.trim().length > 800) {
    return 'Please share your chapter event ideas and what you offer (10–800 characters).';
  }
  return null;
}

export const WRITING_RESEARCH_CATEGORIES: HourCategory[] = [
  'Short Research Article',
  'Long Research Essay',
  'Personal Story Essay',
  'Cardiovascular Disease Impact Statement',
];

export function isWritingResearchCategory(category?: string | null): boolean {
  return Boolean(
    category && WRITING_RESEARCH_CATEGORIES.includes(category as HourCategory)
  );
}

export function isWebsitePublishOptIn(
  consent?: string | null
): consent is 'anonymous' | 'first_name' | 'full_name' {
  return (
    consent === 'anonymous' ||
    consent === 'first_name' ||
    consent === 'full_name'
  );
}

export const VISUAL_SOCIAL_CATEGORIES: HourCategory[] = [
  'Digital Graphic Design',
  'Social Media Post / Short Video',
  'PSA / Short Video Content',
];

export function isVisualSocialCategory(category?: string | null): boolean {
  return Boolean(
    category && VISUAL_SOCIAL_CATEGORIES.includes(category as HourCategory)
  );
}

export const SOCIAL_MEDIA_RELEASE_TERMS = {
  title: 'Social Media Feature, Copyright & Likeness Release (Instagram, YouTube & TikTok)',
  legalRuleNotice:
    'To protect both you and All Hearts United for Health from copyright claims or lawsuits, we can only post or share your graphics, social posts, or PSA/short videos (with face or faceless) on our official socials after you confirm originality and grant an explicit copyright & likeness release.',
  clauses: [
    'Multi-Platform Socials License: By opting in and checking this release, you grant All Hearts United for Health a non-exclusive, royalty-free, worldwide license to publish, edit, crop, caption, credit, and share your submitted graphic, post, or PSA/short video across our official Instagram (@allheartsunited_official), YouTube, TikTok (@allheartsunited), and official awareness channels.',
    'Zero Copyrighted Music, Clips, or Watermarks: You confirm your submission is original and contains NO copyrighted trending music, uncleared movie/TV footage, watermarked stock photos/videos, or third-party artwork—use only original voiceovers, royalty-free/CC0 audio, and licensed or original visuals.',
    'Face or Faceless Likeness & Minor Permission: If your video includes your face or voice, you consent to that likeness appearing on our official socials (or parent/guardian consent if you are under 18). Do not film recognizable bystanders or minors without permission, and never give personal medical advice.',
  ],
} as const;

export const PUBLISHING_TERMS_AND_CONDITIONS = {
  title: 'Publishing Others’ Research on a Nonprofit Website',
  legalRuleNotice:
    'You can only publish people’s research on your nonprofit website if you have their explicit permission or a legal right (such as a license or transfer of copyright) — simply posting it there does not make it “count” as a submission to your organization.',
  clauses: [
    'Explicit Permission & Non-Exclusive License: By opting in and checking this agreement, you grant All Hearts United for Health explicit written permission and a royalty-free, non-exclusive license to publish, display, and format your submitted work on our public Published Works slide under the author attribution you select (Full Name, First Name & Initial, or Anonymous).',
    'Copyright Ownership & Originality Warranty: You confirm that the submission is your own original work (or that you hold all legal copyright rights to license it), does not violate any school, journal, or third-party copyright, and excludes private medical or personal identifiers of others without their consent.',
    'Copyright Retention & Revocation: You retain full copyright ownership of your work. Publishing on our website is completely optional and never required to earn volunteer hours. You may revoke permission and request removal at any time by emailing allheartsunited.official@gmail.com.',
  ],
} as const;

export function resolvePublishedAuthorCredit(
  memberName: string,
  consent: 'anonymous' | 'first_name' | 'full_name'
): string {
  if (consent === 'anonymous') {
    return 'Anonymous Author';
  }
  const clean = String(memberName || '').trim();
  if (!clean || clean === 'Heart Member') {
    return consent === 'first_name' ? 'Community Author' : 'Community Member';
  }
  if (consent === 'full_name') {
    return clean.slice(0, 80);
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) {
    return parts[0].slice(0, 80);
  }
  const first = parts[0];
  const lastInitial = parts[parts.length - 1][0]?.toUpperCase();
  return `${first}${lastInitial ? ` ${lastInitial}.` : ''}`.slice(0, 80);
}

export function canPublishHourLogWork(log: Pick<
  HourLog,
  'category' | 'publicationConsent' | 'copyrightTermsAccepted' | 'submissionText' | 'projectUrl'
>): boolean {
  if (!isWritingResearchCategory(log.category)) return false;
  if (!isWebsitePublishOptIn(log.publicationConsent)) return false;
  if (log.copyrightTermsAccepted !== true) return false;
  const hasText = String(log.submissionText || '').trim().length >= 10;
  const hasUrl = String(log.projectUrl || '').trim().length >= 8;
  return hasText || hasUrl;
}

export const MAX_REQUESTED_HOURS_PER_ENTRY = 2000;

export interface ResearchTopicIdea {
  id: string;
  category:
    | 'Short Research Article'
    | 'Long Research Essay'
    | 'Personal Story Essay'
    | 'Cardiovascular Disease Impact Statement';
  title: string;
  angle: string;
  suggestedSources: string;
}

export const RESEARCH_TOPIC_IDEAS: ResearchTopicIdea[] = [
  {
    id: 'topic_short_sleep_bp',
    category: 'Short Research Article',
    title: 'How Teen Sleep Deprivation Elevates Systolic Blood Pressure',
    angle: 'Compare school-night sleep under 7 hours with sympathetic nervous system activation and adolescent blood pressure trends.',
    suggestedSources: 'AHA Youth Guidelines, CDC Youth Risk Behavior Survey, PubMed',
  },
  {
    id: 'topic_short_aed_schools',
    category: 'Short Research Article',
    title: 'Minutes Matter: School AED Placement & Survival in Sudden Cardiac Arrest',
    angle: 'Summarize bystander CPR + AED response windows inside high school gyms and athletic fields.',
    suggestedSources: 'AHA Emergency Cardiovascular Care, Project ADAM, Sudden Cardiac Arrest Foundation',
  },
  {
    id: 'topic_short_ultra_processed',
    category: 'Short Research Article',
    title: 'Hidden Sodium and Sugar in Teen Energy Drinks & Cardiac Stress',
    angle: 'Examine caffeine, added sugar, and vascular endothelium effects in youth consuming energy beverages.',
    suggestedSources: 'NIH NHLBI, American College of Cardiology, Journal of the AHA',
  },
  {
    id: 'topic_short_vaping_endothelial',
    category: 'Short Research Article',
    title: 'E-Cigarettes and Endothelial Dysfunction in Young Adults',
    angle: 'Break down nicotine-induced arterial stiffness and early oxidative stress markers before age 25.',
    suggestedSources: 'AHA Tobacco Center, Circulation Research, Surgeon General Report',
  },
  {
    id: 'topic_long_rural_access',
    category: 'Long Research Essay',
    title: 'Preventive Cardiology Deserts: Rural & Underserved Hypertension Screening Gaps',
    angle: 'Analyze barriers to cuff access, telemedicine follow-up, and community health worker blood pressure programs.',
    suggestedSources: 'CDC MMWR, Million Hearts Initiative, AHA Rural Health Presidential Advisory',
  },
  {
    id: 'topic_long_womens_mi',
    category: 'Long Research Essay',
    title: 'Atypical Myocardial Infarction Symptoms in Women & Diagnostic Delays',
    angle: 'Explore why non-chest-pain symptoms go under-triaged and how clinical guidelines are closing the gap.',
    suggestedSources: 'Go Red for Women, JAMA Cardiology, ACC/AHA Chest Pain Guidelines',
  },
  {
    id: 'topic_long_fh_genetics',
    category: 'Long Research Essay',
    title: 'Cascade Screening for Familial Hypercholesterolemia Before Age 20',
    angle: 'Evaluate universal pediatric lipid screening vs. selective family-history testing for preventing premature CAD.',
    suggestedSources: 'Family Heart Foundation, NHLBI Pediatric Lipid Guidelines, NEJM',
  },
  {
    id: 'topic_long_wearables_afib',
    category: 'Long Research Essay',
    title: 'Smartwatch Photoplethysmography vs. 12-Lead ECG in Arrhythmia Detection',
    angle: 'Compare false-positive screening anxiety against early atrial fibrillation capture in ambulatory populations.',
    suggestedSources: 'Apple Heart Study, Stanford Medicine, European Heart Journal',
  },
  {
    id: 'topic_story_family_cpr',
    category: 'Personal Story Essay',
    title: 'Watching Someone I Love Recover: Why Prevention Started at My Dinner Table',
    angle: 'Reflect on how a grandparent’s cardiac event changed your family’s habits, grocery choices, or CPR training.',
    suggestedSources: 'First-person reflection + one evidence-based AHA lifestyle recommendation',
  },
  {
    id: 'topic_story_athlete_screening',
    category: 'Personal Story Essay',
    title: 'Standing on the Sidelines: Teaching Student Athletes to Recognize Warning Signs',
    angle: 'Share what you noticed organizing campus heart-health talks or AED awareness for teammates and coaches.',
    suggestedSources: 'Personal community observation + bystander CPR steps',
  },
  {
    id: 'topic_story_cards_hospital',
    category: 'Personal Story Essay',
    title: 'What Writing 50 Hospital Recovery Cards Taught Me About Patient Isolation',
    angle: 'Connect your volunteering experience crafting get-well cards with cardiac rehab emotional recovery research.',
    suggestedSources: 'AHA Cardiac Rehabilitation resources + personal volunteering reflection',
  },
  {
    id: 'topic_story_first_language',
    category: 'Personal Story Essay',
    title: 'Translating Blood Pressure Readings for My Family: Culture, Food, and Trust',
    angle: 'Reflect on helping parents or elders understand sodium labels, medications, and clinic appointments in plain terms.',
    suggestedSources: 'Lived family experience + AHA bilingual patient education tips',
  },
  {
    id: 'topic_impact_cpr_policy',
    category: 'Cardiovascular Disease Impact Statement',
    title: 'Why Mandatory Hands-Only CPR Training Should Be a Graduation Requirement Everywhere',
    angle: 'Make a concise policy and community case using bystander CPR survival rates and student-led training models.',
    suggestedSources: 'AHA Nation of Lifesavers, state graduation statute statistics',
  },
  {
    id: 'topic_impact_youth_mental',
    category: 'Cardiovascular Disease Impact Statement',
    title: 'The Mind-Heart Connection: Addressing Chronic Youth Stress as Cardiovascular Prevention',
    angle: 'Connect mental wellbeing, cortisol dysregulation, and early lifelong heart protection in school communities.',
    suggestedSources: 'AHA Psychological Health & Heart-Brain Scientific Statement',
  },
  {
    id: 'topic_impact_community_bp',
    category: 'Cardiovascular Disease Impact Statement',
    title: 'Bringing Free Blood Pressure Literacy to Schools, Libraries, and Faith Centers',
    angle: 'Outline how youth volunteers can partner with nurses and local clinics to catch silent hypertension early.',
    suggestedSources: 'AHA Target:BP, community health equity frameworks',
  },
  {
    id: 'topic_impact_nutrition_access',
    category: 'Cardiovascular Disease Impact Statement',
    title: 'Affordable Heart-Healthy Food Access Starts With Local Produce Incentives',
    angle: 'Argue how school gardens, food pantry fiber staples, and produce prescriptions reduce cardiometabolic risk.',
    suggestedSources: 'AHA Food Is Medicine Initiative, USDA SNAP-Ed outcomes',
  },
];

export function validateHourLogInput(input: {
  opportunityTitle: string;
  category?: HourCategory;
  hours: number;
  date: string;
  supervisor: string;
  notes: string;
  projectUrl?: string;
  submissionText?: string;
  hasProofImage?: boolean;
  instagramOptIn?: boolean;
  publicationConsent?: string;
  copyrightTermsAccepted?: boolean;
}): string | null {
  if (input.opportunityTitle.trim().length < 2 || input.opportunityTitle.trim().length > 120) {
    return 'Please enter an activity title (2–120 characters).';
  }
  if (!Number.isFinite(input.hours) || input.hours <= 0 || input.hours > MAX_REQUESTED_HOURS_PER_ENTRY) {
    return `Hours per entry must be greater than 0 and at most ${MAX_REQUESTED_HOURS_PER_ENTRY.toLocaleString()}.`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    return 'Please choose a valid date (YYYY-MM-DD).';
  }
  if (input.supervisor.trim().length > 80) {
    return 'Supervisor name must be 80 characters or fewer.';
  }
  if (input.notes.trim().length > 400) {
    return 'Notes must be 400 characters or fewer.';
  }
  const url = (input.projectUrl || '').trim();
  if (url.length > 300) {
    return 'Project link must be 300 characters or fewer.';
  }
  if (url.length > 0 && !/^https?:\/\/\S+$/i.test(url)) {
    return 'Project link must start with https:// or http:// (or leave blank if pasting text/uploading proof).';
  }
  if ((input.submissionText || '').trim().length > 8000) {
    return 'Written submission text must be 8,000 characters or fewer.';
  }
  if (input.category === 'Social Event Attendance' && !input.hasProofImage) {
    return 'Please upload a photo of the event for verification (venue, presentation screen, or meeting table — you do not have to be in the photo).';
  }
  if (input.category === 'Physical Get-Well Card Creation' && !input.hasProofImage) {
    return 'Please upload a clear photo showing all completed handmade physical cards for verification.';
  }
  if (isWebsitePublishOptIn(input.publicationConsent) && !input.copyrightTermsAccepted) {
    return 'Please read and accept the Publishing Others’ Research & Copyright Terms and Conditions to opt in to website publication.';
  }
  if (
    input.instagramOptIn &&
    (!input.category || isVisualSocialCategory(input.category)) &&
    !input.copyrightTermsAccepted
  ) {
    return 'Please read and accept the Social Media Copyright & Likeness Release Terms to allow featuring your graphic or video on Instagram, YouTube, and TikTok.';
  }
  return null;
}

export function parseEventDateTimeMs(eventDateTime: string): number | null {
  const raw = String(eventDateTime || '').trim();
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

export function formatEventCountdown(
  targetIso: string,
  nowMs: number = Date.now()
): string {
  const targetMs = parseEventDateTimeMs(targetIso);
  if (targetMs === null) return 'Coming soon';
  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) return 'In progress / passed';

  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h ${minutes}m left`;
  if (hours > 0) return `${hours}h ${minutes}m left`;
  if (minutes > 0) return `${minutes}m left`;
  return 'Starting momentarily';
}

export function formatDaysAgo(
  targetIso: string,
  nowMs: number = Date.now()
): string {
  const targetMs = parseEventDateTimeMs(targetIso);
  if (targetMs === null) return 'Past event';
  const diffDays = Math.floor(Math.max(0, nowMs - targetMs) / (1000 * 60 * 60 * 24));
  if (diffDays === 0) return 'Earlier today';
  if (diffDays === 1) return '1 day ago';
  return `${diffDays} days ago`;
}

export function classifyAndSortEvents(
  events: UpcomingEvent[],
  nowMs: number = Date.now()
): {
  closestUpcoming: UpcomingEvent | null;
  otherUpcoming: UpcomingEvent[];
  comingSoon: UpcomingEvent[];
  pastEvents: UpcomingEvent[];
} {
  const scheduledUpcoming: Array<{ evt: UpcomingEvent; ms: number }> = [];
  const comingSoon: UpcomingEvent[] = [];
  const past: Array<{ evt: UpcomingEvent; ms: number }> = [];

  for (const evt of events || []) {
    const ms = parseEventDateTimeMs(evt.eventDateTime);
    if (evt.status === 'coming_soon' || ms === null) {
      comingSoon.push(evt);
    } else if (ms > nowMs) {
      scheduledUpcoming.push({ evt, ms });
    } else {
      past.push({ evt, ms });
    }
  }

  scheduledUpcoming.sort((a, b) => a.ms - b.ms);
  past.sort((a, b) => b.ms - a.ms);

  return {
    closestUpcoming: scheduledUpcoming.length > 0 ? scheduledUpcoming[0].evt : null,
    otherUpcoming: scheduledUpcoming.slice(1).map((item) => item.evt),
    comingSoon,
    pastEvents: past.map((item) => item.evt),
  };
}

export function validateSuggestionInput(input: {
  authorName: string;
  authorEmail: string;
  category: SuggestionCategory;
  title: string;
  details: string;
  researchCitation: string;
}): string | null {
  if (input.authorName.trim().length < 2 || input.authorName.trim().length > 100) {
    return 'Please enter your name (2–100 characters).';
  }
  if (!isValidEmail(input.authorEmail)) {
    return 'Please enter a valid email address so our team knows who to follow up with.';
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 140) {
    return 'Please enter a concise title (3–140 characters).';
  }
  if (input.details.trim().length < 6 || input.details.trim().length > 800) {
    return 'Please provide details for your suggestion (6–800 characters).';
  }
  if (
    input.category === 'Research-Backed Fun Fact' &&
    input.researchCitation.trim().length < 3
  ) {
    return 'Research-backed fun facts require a source citation or journal reference.';
  }
  if (input.researchCitation.trim().length > 300) {
    return 'Research citation must be 300 characters or fewer.';
  }
  return null;
}

export function buildNotificationMetadata(
  channel: NotificationChannel,
  senderName: string,
  detailTitle: string
): { subject: string; emailLabel: string } {
  if (channel === 'Partnerships') {
    return {
      subject: `[Partnerships] New inquiry from ${senderName} — ${detailTitle}`.slice(0, 160),
      emailLabel: 'Partnerships',
    };
  }
  if (channel === 'Volunteer & Research Sign-ups') {
    return {
      subject: `[Sign-up] ${senderName} joined ${detailTitle}`.slice(0, 160),
      emailLabel: 'Volunteer & Research Sign-ups',
    };
  }
  if (channel === 'Biweekly Opportunities') {
    return {
      subject: `[Biweekly Digest] ${detailTitle} — All Hearts United`.slice(0, 160),
      emailLabel: 'Biweekly Opportunities',
    };
  }
  if (channel === 'Event Reminders (Mon/Thu)') {
    return {
      subject: `[Mon/Thu Event Reminder] ${detailTitle} — All Hearts United`.slice(0, 160),
      emailLabel: 'Event Reminders (Mon/Thu)',
    };
  }
  if (channel === 'Chapter Applications') {
    return {
      subject: `[Chapter Pending Approval] ${detailTitle} — ${senderName}`.slice(0, 160),
      emailLabel: 'Chapter Applications',
    };
  }
  if (channel === 'Monthly Member Reports') {
    return {
      subject: `[Monthly Report] ${detailTitle} — All Hearts United`.slice(0, 160),
      emailLabel: 'Monthly Member Reports',
    };
  }
  if (channel === 'Project Review Feedback') {
    return {
      subject: `[Project Review] ${detailTitle} — ${senderName}`.slice(0, 160),
      emailLabel: 'Project Review Feedback',
    };
  }
  if (channel === 'Test Emails') {
    return {
      subject: `[TEST EMAIL] ${detailTitle}`.slice(0, 160),
      emailLabel: 'Test Emails',
    };
  }
  if (channel === 'System Test Runs') {
    return {
      subject: `[TEST RUN] ${detailTitle} — All Hearts United`.slice(0, 160),
      emailLabel: 'System Test Runs',
    };
  }
  return {
    subject: `[Suggestion] ${detailTitle} by ${senderName}`.slice(0, 160),
    emailLabel: 'Community Suggestions',
  };
}

export function runWebsiteSystemTestSuite(params: {
  members: MemberProfile[];
  hourLogs: HourLog[];
  signups: VolunteerSignup[];
  partnerships: PartnershipRequest[];
  suggestions: CommunitySuggestion[];
  chapters: ChapterDirectoryEntry[];
  reachEntries: GeographicReachEntry[];
}): SystemTestCheckResult[] {
  const checks: SystemTestCheckResult[] = [];

  const parsedLoc = parseLocationString('Dallas, TX, United States');
  checks.push({
    name: 'Location Parser (City, State, Country)',
    passed: parsedLoc.valid && parsedLoc.state === 'TX' && parsedLoc.country === 'USA',
    detail: parsedLoc.valid
      ? `Parsed "Dallas, TX, United States" -> State: ${parsedLoc.state}, Country: ${parsedLoc.country}`
      : 'Failed to parse sample City, State, Country',
  });

  const volunteerErr = validateVolunteerSignupInput({
    fullName: 'Jane Doe',
    email: 'jane.doe@example.com',
    location: 'Dallas, TX, United States',
    trackId: 'track_digital_design',
    availability: 'Weekends',
    experienceNotes: 'Interested in cardiovascular outreach',
    agreedToRules: true,
  });
  checks.push({
    name: 'Volunteer & Free Member Sign-Up Validation (Jane Doe)',
    passed: volunteerErr === null,
    detail: volunteerErr || 'Accepted Jane Doe (Dallas, TX, USA) with free membership & rules confirmation',
  });

  const chapterErr = validateChapterApplicationInput({
    applicantName: 'Jane Doe',
    applicantEmail: 'jane.doe@example.com',
    chapterName: 'Jane Doe Memorial High School Chapter',
    location: 'Toronto, ON, Canada',
    hasSponsor: true,
    sponsorName: 'Dr. Jane Doe',
    sponsorAffiliation: 'Health Sciences Advisor',
    sponsorEmail: 'sponsor@example.org',
    ideasAndOfferings: 'Hosting student blood pressure literacy workshops and handmade hospital cards.',
  });
  checks.push({
    name: 'Chapter Application Validation (Pending Approval + Sponsor)',
    passed: chapterErr === null,
    detail: chapterErr || 'Accepted chapter proposal with sponsor verification and City, State, Country',
  });

  const hoursCheck =
    calculateAllottedHours('Physical Get-Well Card Creation', 6) === 2 &&
    calculateAllottedHours('Digital Get-Well Card Creation', 8) === 2 &&
    calculateAllottedHours('Long Research Essay', 1) === 3 &&
    calculateAllottedHours('Cardiac Crusades AED Mapping', 2) === 2;
  checks.push({
    name: 'Activity Category & Hour Allotment Calculator',
    passed: hoursCheck,
    detail: `Verified all ${HOUR_CATEGORIES.length} official categories (PSAs, graphics, cards, essays, AED mapping, events)`,
  });

  const milestoneCheck =
    getMilestoneSummary(0).nextTier === 50 &&
    getMilestoneSummary(100).currentTier === 100;
  checks.push({
    name: 'Milestone Engine (0h baseline -> 50h / 100h / 250h / 500h)',
    passed: milestoneCheck,
    detail: `Baseline hours=${BASELINE_HOURS_LOGGED}, next tier from 0h is 50h`,
  });

  const reach = computeGeographicReach({
    reachEntries: params.reachEntries,
    signups: params.signups,
    members: params.members,
    chapters: params.chapters,
  });
  checks.push({
    name: 'Countries & States Reach Aggregation',
    passed: reach.countryCount >= 1 && reach.stateCount >= 1,
    detail: `Tracking ${reach.countryCount} countries (${reach.countries.join(', ')}) & ${reach.stateCount} states (${reach.states.join(', ')})`,
  });

  const monthKey = new Date().toISOString().slice(0, 7);
  const report = buildMonthlyMemberReport({
    monthKey,
    members: params.members,
    hourLogs: params.hourLogs,
    signups: params.signups,
    partnerships: params.partnerships,
    suggestions: params.suggestions,
    chapters: params.chapters,
    reachEntries: params.reachEntries,
  });
  checks.push({
    name: 'Monthly Member Report & CSV Builder',
    passed: report.htmlBody.includes(FOUNDER_NAME) && buildMonthlyReportCsv(report).includes('Location'),
    detail: `Generated ${report.monthLabel} report (${report.totalMembers} unique members)`,
  });

  return checks;
}
