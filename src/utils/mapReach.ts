import type { ChapterDirectoryEntry } from '../types';
import { normalizeCountryName, normalizeStateName } from './cardioDomain';

export const US_STATE_NAME_BY_ABBR: Record<string, string> = {
  AL: 'Alabama',
  AK: 'Alaska',
  AZ: 'Arizona',
  AR: 'Arkansas',
  CA: 'California',
  CO: 'Colorado',
  CT: 'Connecticut',
  DE: 'Delaware',
  DC: 'District of Columbia',
  FL: 'Florida',
  GA: 'Georgia',
  HI: 'Hawaii',
  ID: 'Idaho',
  IL: 'Illinois',
  IN: 'Indiana',
  IA: 'Iowa',
  KS: 'Kansas',
  KY: 'Kentucky',
  LA: 'Louisiana',
  ME: 'Maine',
  MD: 'Maryland',
  MA: 'Massachusetts',
  MI: 'Michigan',
  MN: 'Minnesota',
  MS: 'Mississippi',
  MO: 'Missouri',
  MT: 'Montana',
  NE: 'Nebraska',
  NV: 'Nevada',
  NH: 'New Hampshire',
  NJ: 'New Jersey',
  NM: 'New Mexico',
  NY: 'New York',
  NC: 'North Carolina',
  ND: 'North Dakota',
  OH: 'Ohio',
  OK: 'Oklahoma',
  OR: 'Oregon',
  PA: 'Pennsylvania',
  RI: 'Rhode Island',
  SC: 'South Carolina',
  SD: 'South Dakota',
  TN: 'Tennessee',
  TX: 'Texas',
  UT: 'Utah',
  VT: 'Vermont',
  VA: 'Virginia',
  WA: 'Washington',
  WV: 'West Virginia',
  WI: 'Wisconsin',
  WY: 'Wyoming',
};

export const US_50_STATE_NAME_BY_ABBR: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAME_BY_ABBR).filter(([abbr]) => abbr !== 'DC')
);

export function isOfficialUsState(abbrOrName: string): boolean {
  const abbr = getStateAbbreviation(abbrOrName).toUpperCase();
  return abbr in US_50_STATE_NAME_BY_ABBR;
}

export const US_STATE_ABBR_BY_NAME: Record<string, string> = Object.fromEntries(
  Object.entries(US_STATE_NAME_BY_ABBR).map(([abbr, name]) => [name.toLowerCase(), abbr])
);

const WORLD_FEATURE_ALIASES: Record<string, string> = {
  'united states of america': 'USA',
  'united kingdom': 'UK',
  'united arab emirates': 'UAE',
  'south korea': 'South Korea',
  'dem. rep. congo': 'Democratic Republic of the Congo',
  'dominican rep.': 'Dominican Republic',
  'bosnia and herz.': 'Bosnia and Herzegovina',
  czechia: 'Czech Republic',
  's. sudan': 'South Sudan',
  'central african rep.': 'Central African Republic',
};

export function getStateFullName(abbrOrName: string): string {
  const cleaned = String(abbrOrName || '').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (upper in US_STATE_NAME_BY_ABBR) {
    return US_STATE_NAME_BY_ABBR[upper];
  }
  const normalized = normalizeStateName(cleaned);
  if (normalized in US_STATE_NAME_BY_ABBR) {
    return US_STATE_NAME_BY_ABBR[normalized];
  }
  return cleaned;
}

export function getStateAbbreviation(stateFullName: string): string {
  const cleaned = String(stateFullName || '').trim();
  if (!cleaned) return '';
  const upper = cleaned.toUpperCase();
  if (upper in US_STATE_NAME_BY_ABBR) {
    return upper;
  }
  const lower = cleaned.toLowerCase();
  if (lower in US_STATE_ABBR_BY_NAME) {
    return US_STATE_ABBR_BY_NAME[lower];
  }
  return normalizeStateName(cleaned);
}

export function getCountryDisplayName(worldAtlasFeatureName: string): string {
  const cleaned = String(worldAtlasFeatureName || '').trim();
  if (!cleaned) return '';
  const lower = cleaned.toLowerCase();
  if (lower in WORLD_FEATURE_ALIASES) {
    return WORLD_FEATURE_ALIASES[lower];
  }
  return normalizeCountryName(cleaned);
}

export function isCountryReached(
  worldAtlasFeatureName: string,
  reachedCountries: string[]
): boolean {
  const canonicalFeature = getCountryDisplayName(worldAtlasFeatureName).toLowerCase();
  if (!canonicalFeature) return false;
  const rawLower = String(worldAtlasFeatureName || '').trim().toLowerCase();

  return reachedCountries.some((country) => {
    const normalized = normalizeCountryName(country).toLowerCase();
    return normalized === canonicalFeature || normalized === rawLower;
  });
}

export function isUsStateReached(
  usAtlasFeatureName: string,
  reachedStates: string[]
): boolean {
  const featureAbbr = getStateAbbreviation(usAtlasFeatureName).toUpperCase();
  const featureFull = getStateFullName(usAtlasFeatureName).toLowerCase();
  if (!featureAbbr && !featureFull) return false;

  return reachedStates.some((state) => {
    const normAbbr = getStateAbbreviation(state).toUpperCase();
    const normFull = getStateFullName(state).toLowerCase();
    return (
      (featureAbbr && normAbbr && featureAbbr === normAbbr) ||
      (featureFull && normFull && featureFull === normFull)
    );
  });
}

export function getChaptersForRegion(params: {
  regionType: 'country' | 'state';
  codeOrName: string;
  chapters: ChapterDirectoryEntry[];
}): ChapterDirectoryEntry[] {
  const { regionType, codeOrName, chapters } = params;
  const approved = chapters.filter((ch) => ch.status === 'approved');

  if (regionType === 'state') {
    const targetAbbr = getStateAbbreviation(codeOrName).toUpperCase();
    return approved.filter(
      (ch) =>
        normalizeCountryName(ch.country) === 'USA' &&
        getStateAbbreviation(ch.state).toUpperCase() === targetAbbr
    );
  }

  const targetCountry = getCountryDisplayName(codeOrName).toLowerCase();
  return approved.filter(
    (ch) => normalizeCountryName(ch.country).toLowerCase() === targetCountry
  );
}
