import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChaptersForRegion,
  getCountryDisplayName,
  getStateAbbreviation,
  getStateFullName,
  isCountryReached,
  isOfficialUsState,
  isUsStateReached,
  US_50_STATE_NAME_BY_ABBR,
} from './mapReach';
import { BASELINE_COUNTRIES, BASELINE_STATES } from './cardioDomain';
import { SEED_APPROVED_CHAPTERS } from '../data/seedCatalog';

test('isCountryReached matches World Atlas names against reached countries accurately', () => {
  const reached = [...BASELINE_COUNTRIES];

  assert.equal(isCountryReached('United States of America', reached), true);
  assert.equal(isCountryReached('Canada', reached), true);
  assert.equal(isCountryReached('United Kingdom', reached), true);
  assert.equal(isCountryReached('Germany', reached), true);

  assert.equal(isCountryReached('France', reached), false);
  assert.equal(isCountryReached('Australia', reached), false);

  // Dynamically color newly reached countries when a member joins
  const updated = [...reached, 'Australia', 'UAE'];
  assert.equal(isCountryReached('Australia', updated), true);
  assert.equal(isCountryReached('United Arab Emirates', updated), true);
  assert.equal(getCountryDisplayName('United States of America'), 'USA');
});

test('isUsStateReached matches US Atlas full state names against reached state abbreviations', () => {
  const reached = [...BASELINE_STATES];

  assert.equal(isUsStateReached('Texas', reached), true);
  assert.equal(isUsStateReached('Michigan', reached), true);
  assert.equal(isUsStateReached('North Carolina', reached), true);
  assert.equal(isUsStateReached('California', reached), true);
  assert.equal(isUsStateReached('Arizona', reached), true);

  assert.equal(isUsStateReached('New York', reached), false);
  assert.equal(isUsStateReached('Oregon', reached), false);

  // Dynamically color newly reached state when a member joins
  assert.equal(isUsStateReached('New York', [...reached, 'NY']), true);
  assert.equal(getStateFullName('MI'), 'Michigan');
  assert.equal(getStateAbbreviation('North Carolina'), 'NC');

  // Official US state count is strictly 50 (excluding DC)
  assert.equal(Object.keys(US_50_STATE_NAME_BY_ABBR).length, 50);
  assert.equal(isOfficialUsState('TX'), true);
  assert.equal(isOfficialUsState('District of Columbia'), false);
  assert.equal(isOfficialUsState('DC'), false);
});

test('getChaptersForRegion associates approved chapters with their state and country', () => {
  assert.equal(SEED_APPROVED_CHAPTERS.length, 1);
  assert.equal(SEED_APPROVED_CHAPTERS[0].state, 'NC');
  assert.equal(SEED_APPROVED_CHAPTERS[0].chapterName, 'Apex North Carolina Chapter');
  assert.equal(SEED_APPROVED_CHAPTERS[0].founderName, 'Gaurav Talanki Girish');
  const ncChapters = getChaptersForRegion({
    regionType: 'state',
    codeOrName: 'North Carolina',
    chapters: SEED_APPROVED_CHAPTERS,
  });
  assert.equal(ncChapters.length, 1);
  assert.match(ncChapters[0].chapterName, /Apex.*Chapter/i);

  const sampleChapters = [
    {
      id: 'c1',
      chapterName: 'Austin Community Chapter',
      location: 'Austin, TX, USA',
      city: 'Austin',
      state: 'TX',
      country: 'USA',
      sponsorSummary: 'Advisor · Austin HS',
      ideasAndOfferings: 'Workshops and outreach.',
      status: 'approved' as const,
    },
    {
      id: 'c2',
      chapterName: 'Draft Pending Chapter',
      location: 'Austin, TX, USA',
      city: 'Austin',
      state: 'TX',
      country: 'USA',
      sponsorSummary: 'Advisor · Draft',
      ideasAndOfferings: 'Pending review.',
      status: 'pending' as const,
    },
  ];

  const txChapters = getChaptersForRegion({
    regionType: 'state',
    codeOrName: 'Texas',
    chapters: sampleChapters,
  });
  assert.equal(txChapters.length, 1);
  assert.equal(txChapters[0].chapterName, 'Austin Community Chapter');

  const usaChapters = getChaptersForRegion({
    regionType: 'country',
    codeOrName: 'United States of America',
    chapters: sampleChapters,
  });
  assert.equal(usaChapters.length, 1);
});
