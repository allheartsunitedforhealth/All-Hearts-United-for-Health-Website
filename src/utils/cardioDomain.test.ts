import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVITY_ALLOTMENTS,
  BASELINE_HOURS_LOGGED,
  buildMemberLocationSheet,
  buildMemberLocationSheetCsv,
  buildMonthlyMemberReport,
  buildMonthlyReportCsv,
  buildPersonalizedDenialEmail,
  buildScopedLocation,
  calculateAllottedHours,
  calculateVolunteerStats,
  canPublishHourLogWork,
  classifyAndSortEvents,
  computeGeographicReach,
  deduplicateMembers,
  formatDaysAgo,
  formatEventCountdown,
  FOUNDER_NAME,
  getLocalIsoDateInTimeZone,
  getMilestoneSummary,
  getMillisecondsUntilNextMidnight,
  inferTimeZoneFromLocation,
  isFounderAdminEmail,
  isVisualSocialCategory,
  isWritingResearchCategory,
  MAX_REQUESTED_HOURS_PER_ENTRY,
  parseLocationString,
  PUBLISHING_TERMS_AND_CONDITIONS,
  RESEARCH_TOPIC_IDEAS,
  resolvePublishedAuthorCredit,
  resolveUserTimeZone,
  runWebsiteSystemTestSuite,
  selectDailyFunFact,
  SOCIAL_LINKS,
  SOCIAL_MEDIA_RELEASE_TERMS,
  US_STATE_OPTIONS,
  validateChapterApplicationInput,
  validateHourLogInput,
  validatePartnershipInput,
  validateSuggestionInput,
  validateVolunteerSignupInput,
  WRITING_RESEARCH_CATEGORIES,
} from './cardioDomain';
import {
  DEFAULT_GOOGLE_FORM_ID,
  filterGoogleFormResponses,
  parseGoogleFormApiResponses,
  parseGoogleFormsCsv,
} from './googleFormsSync';
import {
  findPreRegisteredMemberByEmail,
  inferLocationFromEmailDomain,
  normalizeMemberEmail,
  parseBulkRosterText,
  PRE_REGISTERED_MEMBERS,
} from '../data/preRegisteredMembers';
import { FUN_FACT_BANK, FUN_FACT_BANK_SIZE } from '../data/funFactBank';
import type { FunFact, HourLog, MemberProfile, UpcomingEvent } from '../types';

test('BASELINE_HOURS_LOGGED starts at 0 until members log verified service', () => {
  assert.equal(BASELINE_HOURS_LOGGED, 0);
});

test('parseLocationString enforces City, State, Country format and normalizes states & countries', () => {
  const valid = parseLocationString('Allen, Texas, United States of America');
  assert.equal(valid.valid, true);
  assert.equal(valid.city, 'Allen');
  assert.equal(valid.state, 'TX');
  assert.equal(valid.country, 'USA');

  const canada = parseLocationString('Toronto, ON, Canada');
  assert.equal(canada.valid, true);
  assert.equal(canada.state, 'ON');
  assert.equal(canada.country, 'Canada');

  const invalid = parseLocationString('Dallas, TX');
  assert.equal(invalid.valid, false);
});

test('computeGeographicReach starts at 4 countries and 15 US states from current sheets', () => {
  const baseline = computeGeographicReach({});
  assert.equal(baseline.countryCount, 4);
  assert.equal(baseline.stateCount, 15);
  assert.deepEqual(baseline.countries, ['Canada', 'Germany', 'UK', 'USA']);

  const expanded = computeGeographicReach({
    reachEntries: [
      { id: 'r1', state: 'New York', country: 'United States', sourceType: 'volunteer' },
      { id: 'r2', state: 'ON', country: 'Canada', sourceType: 'chapter' },
      { id: 'r3', state: 'DC', country: 'United States', sourceType: 'volunteer' },
    ],
  });
  assert.equal(expanded.countryCount, 4);
  assert.equal(expanded.stateCount, 16);
  assert.ok(expanded.states.includes('NY'));
  assert.ok(!expanded.states.includes('ON'));
  assert.ok(!expanded.states.includes('DC'));
});

test('selectDailyFunFact prefers exact activeDate match and rotates deterministically otherwise', () => {
  const facts: FunFact[] = [
    {
      id: 'f1',
      fact: 'A healthy adult heart pumps roughly 2,000 gallons of blood each day.',
      sourceCitation: 'AHA 2025',
      category: 'Physiology',
      activeDate: '2026-11-26',
      isFeatured: true,
    },
    {
      id: 'f2',
      fact: 'Walking briskly for 30 minutes daily lowers cardiovascular risk significantly.',
      sourceCitation: 'NHLBI 2025',
      category: 'Prevention',
      activeDate: '2026-11-27',
      isFeatured: true,
    },
  ];

  const match = selectDailyFunFact(facts, '2026-11-27');
  assert.equal(match?.id, 'f2');

  const fallback = selectDailyFunFact(facts, '2026-12-01');
  const nextDayFallback = selectDailyFunFact(facts, '2026-12-02');
  assert.ok(fallback !== null);
  assert.ok(nextDayFallback !== null);
  assert.notEqual(fallback?.id, nextDayFallback?.id);
  assert.equal(selectDailyFunFact([], '2026-11-27'), null);
});

test('timezone helpers flip date cleanly at 12:00 AM local time and infer signed-in user timezones', () => {
  // 2026-11-30T07:59:59Z is 23:59:59 PST on 2026-11-29 in Los Angeles, but already 2026-11-30 in New York
  const beforeMidnightLa = new Date('2026-11-30T07:59:59.000Z');
  const atMidnightLa = new Date('2026-11-30T08:00:00.000Z');
  assert.equal(getLocalIsoDateInTimeZone(beforeMidnightLa, 'America/Los_Angeles'), '2026-11-29');
  assert.equal(getLocalIsoDateInTimeZone(atMidnightLa, 'America/Los_Angeles'), '2026-11-30');
  assert.equal(getLocalIsoDateInTimeZone(beforeMidnightLa, 'America/New_York'), '2026-11-30');

  const thirtySecondsBeforeMidnightLa = new Date('2026-11-30T07:59:30.000Z');
  assert.equal(
    getMillisecondsUntilNextMidnight(thirtySecondsBeforeMidnightLa, 'America/Los_Angeles'),
    30_000
  );

  assert.equal(inferTimeZoneFromLocation('Dallas, TX, United States'), 'America/Chicago');
  assert.equal(inferTimeZoneFromLocation('Los Angeles, CA, United States'), 'America/Los_Angeles');
  assert.equal(inferTimeZoneFromLocation('London, United Kingdom'), 'Europe/London');

  assert.equal(
    resolveUserTimeZone({
      browserTimeZone: 'America/New_York',
      savedTimeZone: 'America/Chicago',
      profileLocation: 'Dallas, TX, United States',
    }),
    'America/New_York'
  );
  assert.equal(
    resolveUserTimeZone({
      browserTimeZone: 'Invalid/Zone',
      savedTimeZone: null,
      profileLocation: 'Dallas, TX, United States',
    }),
    'America/Chicago'
  );
});

test('calculateAllottedHours computes fixed, per-card, per-AED, and duration allotments accurately', () => {
  assert.equal(ACTIVITY_ALLOTMENTS.length, 11);
  assert.equal(calculateAllottedHours('Digital Graphic Design', 1), 1);
  assert.equal(calculateAllottedHours('PSA / Short Video Content', 1), 1);
  assert.equal(calculateAllottedHours('PSA / Short Video Content', 2), 2);
  assert.equal(calculateAllottedHours('Short Research Article', 1), 2);
  assert.equal(calculateAllottedHours('Long Research Essay', 1), 3);
  assert.equal(calculateAllottedHours('Physical Get-Well Card Creation', 6), 2);
  assert.equal(calculateAllottedHours('Physical Get-Well Card Creation', 3), 1);
  assert.equal(calculateAllottedHours('Digital Get-Well Card Creation', 4), 1);
  assert.equal(calculateAllottedHours('Digital Get-Well Card Creation', 8), 2);
  assert.equal(calculateAllottedHours('Cardiac Crusades AED Mapping', 4), 4);
  assert.equal(calculateAllottedHours('Social Event Attendance', 2.5), 2.5);
});

test('calculateVolunteerStats and getMilestoneSummary compute milestones accurately', () => {
  const logs: HourLog[] = [
    {
      id: 'l1',
      uid: 'u1',
      memberName: 'Jane Doe',
      opportunityTitle: 'Hospital Card Drive',
      category: 'Physical Get-Well Card Creation',
      hours: 2,
      date: '2026-11-20',
      supervisor: 'Jane Doe',
      notes: 'Created 6 handmade cards',
      status: 'verified',
    },
    {
      id: 'l2',
      uid: 'u1',
      memberName: 'Jane Doe',
      opportunityTitle: 'Hypertension Disparities Essay',
      category: 'Long Research Essay',
      hours: 3,
      date: '2026-11-22',
      supervisor: 'Research Lead',
      notes: 'APA 7th citations included',
      status: 'pending',
    },
    {
      id: 'l3',
      uid: 'u1',
      memberName: 'Jane Doe',
      opportunityTitle: 'Unverified Canva Graphic',
      category: 'Digital Graphic Design',
      hours: 1,
      date: '2026-11-23',
      supervisor: 'Social Media Lead',
      notes: 'Draft',
      status: 'denied',
    },
  ];

  const stats = calculateVolunteerStats(logs, 20);
  assert.equal(stats.totalHours, 5);
  assert.equal(stats.verifiedHours, 2);
  assert.equal(stats.pendingHours, 3);
  assert.equal(stats.deniedCount, 1);
  assert.equal(stats.goalProgressPercent, 25);

  const ms0 = getMilestoneSummary(12);
  assert.equal(ms0.currentTier, 0);
  assert.equal(ms0.nextTier, 50);
  assert.equal(ms0.remainingToNext, 38);

  const ms100 = getMilestoneSummary(125);
  assert.equal(ms100.currentTier, 100);
  assert.equal(ms100.nextTier, 250);
  assert.deepEqual(ms100.unlockedTiers, [50, 100]);
});

test('deduplicateMembers and buildMonthlyMemberReport aggregate monthly roster, location, and chapters', () => {
  const members: MemberProfile[] = [
    {
      uid: 'u1',
      displayName: 'Jane Doe',
      email: 'Jane@example.com',
      location: 'Austin, TX, USA',
      state: 'TX',
      country: 'USA',
      track: 'Cardio Research',
      totalHours: 55,
      goalHours: 60,
      createdAt: '2026-11-05T10:00:00Z',
    },
    {
      uid: 'u1_dup',
      displayName: 'Jane D.',
      email: 'jane@example.com',
      track: 'Cardio Research',
      totalHours: 55,
      goalHours: 60,
      createdAt: '2026-11-05T10:00:00Z',
    },
  ];

  assert.equal(deduplicateMembers(members).length, 1);

  const hourLogs: HourLog[] = [
    {
      id: 'h1',
      uid: 'u1',
      memberName: 'Jane Doe',
      opportunityTitle: 'Health Policy Essay',
      category: 'Long Research Essay',
      hours: 52,
      date: '2026-11-10',
      supervisor: 'Pari Desai',
      notes: '',
      status: 'verified',
    },
  ];

  const report = buildMonthlyMemberReport({
    monthKey: '2026-11',
    members,
    hourLogs,
    signups: [],
    partnerships: [],
    suggestions: [],
    chapters: [
      {
        id: 'c1',
        chapterName: 'Austin Chapter',
        location: 'Austin, TX, USA',
        city: 'Austin',
        state: 'TX',
        country: 'USA',
        sponsorSummary: 'Jane Doe · Advisor',
        ideasAndOfferings: 'Monthly heart drives',
        status: 'pending',
      },
    ],
    nowIso: '2026-11-27T18:50:00Z',
  });

  assert.equal(report.totalMembers, 1);
  assert.equal(report.chaptersPending, 1);
  assert.equal(report.memberRows[0].location, 'Austin, TX, USA');
  assert.equal(report.memberRows[0].milestoneTier, 50);
  assert.ok(report.htmlBody.includes('Pari Desai'));

  const csv = buildMonthlyReportCsv(report);
  assert.ok(csv.includes('Jane Doe'));
  assert.ok(csv.includes('Austin, TX, USA'));
});

test('runWebsiteSystemTestSuite passes all end-to-end pure workflow checks', () => {
  const results = runWebsiteSystemTestSuite({
    members: [],
    hourLogs: [],
    signups: [],
    partnerships: [],
    suggestions: [],
    chapters: [],
    reachEntries: [],
  });
  assert.ok(results.length >= 6);
  for (const r of results) {
    assert.equal(r.passed, true, `Expected test check "${r.name}" to pass: ${r.detail}`);
  }
});

test('branding constants reflect founder and official social handles', () => {
  assert.equal(FOUNDER_NAME, 'Pari Desai');
  assert.equal(SOCIAL_LINKS.instagram.handle, '@allheartsunited_official');
  assert.equal(SOCIAL_LINKS.tiktok.handle, '@allheartsunited');
  assert.equal(isFounderAdminEmail('pari.desaii18@gmail.com'), true);
  assert.equal(isFounderAdminEmail('allheartsunited_official@gmail.com'), false);
  assert.equal(isFounderAdminEmail('allheartsunited.official@gmail.com'), true);
  assert.equal(isFounderAdminEmail('Pari.Desaii18@gmail.com'), true);
  assert.equal(isFounderAdminEmail('member@example.com'), false);
  assert.equal(isFounderAdminEmail(null), false);
});

test('form validators validate location, chapter sponsors, partnerships, and volunteer signups', () => {
  assert.ok(
    validatePartnershipInput({
      contactName: 'A',
      organizationName: 'Clinic',
      email: 'bad-email',
      whoTheyAre: 'Health clinic',
      whatTheyWantToDo: 'Host screening',
      howToPartner: 'Monthly event',
    }) !== null
  );

  assert.equal(
    validateVolunteerSignupInput({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      location: 'Dallas, TX, USA',
      trackId: 't1',
      availability: 'Weekends',
      experienceNotes: '',
      agreedToRules: true,
    }),
    null
  );

  assert.equal(
    validateVolunteerSignupInput({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      location: 'Dallas, TX, USA',
      selectedActivities: ['Digital Graphic Design', 'Short Research Article'],
      noPreference: false,
      availability: '',
      experienceNotes: '',
      agreedToRules: true,
    }),
    null
  );

  assert.equal(
    validateVolunteerSignupInput({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      location: 'Dallas, TX, USA',
      selectedActivities: [],
      noPreference: true,
      availability: '',
      experienceNotes: '',
      agreedToRules: true,
    }),
    null
  );

  assert.ok(
    validateVolunteerSignupInput({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      location: 'Dallas, TX, USA',
      trackId: '',
      selectedActivities: [],
      noPreference: false,
      availability: '',
      experienceNotes: '',
      agreedToRules: true,
    }) !== null
  );

  assert.ok(
    validateVolunteerSignupInput({
      fullName: 'Jane Doe',
      email: 'jane@example.com',
      location: 'Dallas TX',
      trackId: 't1',
      availability: 'Weekends',
      experienceNotes: '',
      agreedToRules: true,
    }) !== null
  );

  assert.ok(
    validateChapterApplicationInput({
      applicantName: 'Jane Doe',
      applicantEmail: 'jane@example.com',
      chapterName: 'Westlake Chapter',
      location: 'Austin, TX, USA',
      hasSponsor: false,
      sponsorName: 'Jane Doe',
      sponsorAffiliation: 'Advisor',
      sponsorEmail: 'advisor@school.edu',
      ideasAndOfferings: 'CPR awareness and card making events every month.',
    }) !== null
  );

  assert.equal(
    validateChapterApplicationInput({
      applicantName: 'Jane Doe',
      applicantEmail: 'jane@example.com',
      chapterName: 'Westlake Chapter',
      location: 'Austin, TX, USA',
      hasSponsor: true,
      sponsorName: 'Jane Doe',
      sponsorAffiliation: 'Biology Teacher',
      sponsorEmail: 'advisor@school.edu',
      ideasAndOfferings: 'CPR awareness and card making events every month.',
    }),
    null
  );

  assert.equal(
    validateHourLogInput({
      opportunityTitle: 'Mapped 2 campus AED stations',
      hours: 2,
      date: '2026-11-27',
      supervisor: 'Cardiac Crusades Lead',
      notes: 'Uploaded photos and coordinates.',
    }),
    null
  );

  assert.ok(
    validateHourLogInput({
      opportunityTitle: 'Spring Chapter Bonding Social',
      category: 'Social Event Attendance',
      hours: 1.5,
      date: '2026-11-27',
      supervisor: 'Alexandra Dunlap',
      notes: 'Attended Q&A and team bonding.',
      hasProofImage: false,
    }) !== null
  );

  assert.equal(
    validateHourLogInput({
      opportunityTitle: 'Spring Chapter Bonding Social',
      category: 'Social Event Attendance',
      hours: 1.5,
      date: '2026-11-27',
      supervisor: 'Alexandra Dunlap',
      notes: 'Attended Q&A and team bonding.',
      hasProofImage: true,
    }),
    null
  );

  assert.ok(
    validateSuggestionInput({
      authorName: 'Jane Doe',
      authorEmail: '',
      category: 'Research-Backed Fun Fact',
      title: 'Sleep and blood pressure',
      details: 'Consistent sleep reduces nocturnal blood pressure dipping disruptions.',
      researchCitation: '',
    }) !== null
  );
});

test('buildMemberLocationSheet and buildPersonalizedDenialEmail aggregate members and craft feedback', () => {
  const sheet = buildMemberLocationSheet({
    members: [
      {
        uid: 'm1',
        displayName: 'Alex Kim',
        email: 'alex@example.com',
        location: 'Austin, TX, USA',
        state: 'TX',
        country: 'USA',
        track: 'Community Outreach',
        totalHours: 4,
        goalHours: 20,
      },
    ],
    signups: [
      {
        id: 's1',
        uid: 'm2',
        fullName: 'Maya Patel',
        email: 'maya@example.com',
        location: 'Toronto, ON, Canada',
        state: 'ON',
        country: 'Canada',
        signupType: 'Research',
        trackId: 'track_short_research',
        trackTitle: 'Short Research Article',
        availability: 'Weekends',
        experienceNotes: '',
        agreedToRules: true,
        emailRoutedTo: 'allheartsunited.official@gmail.com',
        notificationStatus: 'queued',
      },
    ],
    hourLogs: [
      {
        id: 'h1',
        uid: 'm1',
        memberName: 'Alex Kim',
        opportunityTitle: '4 Digital Cards',
        category: 'Digital Get-Well Card Creation',
        hours: 1,
        date: '2026-11-26',
        supervisor: 'Outreach Lead',
        notes: 'Submitted cards',
        status: 'verified',
      },
      {
        id: 'h2',
        uid: 'm1',
        memberName: 'Alex Kim',
        opportunityTitle: 'Graphic Without Logo',
        category: 'Digital Graphic Design',
        hours: 1,
        date: '2026-11-27',
        supervisor: 'Social Lead',
        notes: 'Missing AHU logo',
        status: 'denied',
      },
    ],
  });

  assert.equal(sheet.length, 2);
  const alex = sheet.find((r) => r.email === 'alex@example.com');
  assert.ok(alex);
  assert.equal(alex.verifiedHours, 1);
  assert.equal(alex.deniedEntries, 1);
  assert.equal(alex.location, 'Austin, TX, USA');
  assert.equal(alex.state, 'TX');
  assert.equal(alex.country, 'USA');

  const csv = buildMemberLocationSheetCsv(sheet);
  assert.ok(csv.includes('Maya Patel'));
  assert.ok(csv.includes('Toronto'));

  const email = buildPersonalizedDenialEmail({
    memberName: 'Alex Kim',
    opportunityTitle: 'Graphic Without Logo',
    category: 'Digital Graphic Design',
    violatedRules: ['Include the official AHU Health logo in a corner'],
    aiFeedback:
      'Your graphic looks clean, but it is missing the official AHU Health logo and source citation at the bottom.',
  });

  assert.ok(email.subject.includes('Graphic Without Logo'));
  assert.ok(email.htmlBody.includes('Include the official AHU Health logo'));
  assert.ok(email.htmlBody.includes('missing the official AHU Health logo'));
});

test('validateHourLogInput requires uploaded photo for Physical Get-Well Card Creation', () => {
  const missingPhotoErr = validateHourLogInput({
    opportunityTitle: 'Hospital Card Drive (6 cards)',
    category: 'Physical Get-Well Card Creation',
    hours: 2,
    date: '2026-11-28',
    supervisor: 'Outreach Lead',
    notes: 'Created 6 handmade cards',
    hasProofImage: false,
  });
  assert.ok(missingPhotoErr !== null);

  const okWithPhoto = validateHourLogInput({
    opportunityTitle: 'Hospital Card Drive (6 cards)',
    category: 'Physical Get-Well Card Creation',
    hours: 2,
    date: '2026-11-28',
    supervisor: 'Outreach Lead',
    notes: 'Created 6 handmade cards',
    hasProofImage: true,
  });
  assert.equal(okWithPhoto, null);
});

test('classifyAndSortEvents pins closest upcoming event first, separates coming_soon, and sorts past events most-recent first', () => {
  const nowMs = Date.parse('2026-11-28T12:00:00Z');
  const events: UpcomingEvent[] = [
    {
      id: 'ev_soon',
      title: 'Winter Card Drive',
      description: 'Coming soon details',
      location: 'Virtual',
      eventDateTime: '',
      status: 'coming_soon',
      flyerUrl: '',
      flyerLink: '',
      rsvpUrl: '',
    },
    {
      id: 'ev_far',
      title: 'Spring Symposium',
      description: 'Future workshop',
      location: 'Allen, TX',
      eventDateTime: '2026-12-15T18:00:00Z',
      status: 'scheduled',
      flyerUrl: '',
      flyerLink: '',
      rsvpUrl: '',
    },
    {
      id: 'ev_close',
      title: 'CPR Community Night',
      description: 'Closest event',
      location: 'Dallas, TX',
      eventDateTime: '2026-11-30T14:30:00Z',
      status: 'scheduled',
      flyerUrl: '',
      flyerLink: '',
      rsvpUrl: '',
    },
    {
      id: 'ev_past_old',
      title: 'Fall Kickoff',
      description: 'Older past event',
      location: 'Allen, TX',
      eventDateTime: '2026-11-20T12:00:00Z',
      status: 'scheduled',
      flyerUrl: '',
      flyerLink: '',
      rsvpUrl: '',
    },
    {
      id: 'ev_past_recent',
      title: 'Thanksgiving Card Workshop',
      description: 'Yesterday event',
      location: 'Virtual',
      eventDateTime: '2026-11-27T12:00:00Z',
      status: 'scheduled',
      flyerUrl: '',
      flyerLink: '',
      rsvpUrl: '',
    },
  ];

  const sorted = classifyAndSortEvents(events, nowMs);
  assert.equal(sorted.closestUpcoming?.id, 'ev_close');
  assert.deepEqual(
    sorted.otherUpcoming.map((e) => e.id),
    ['ev_far']
  );
  assert.deepEqual(
    sorted.comingSoon.map((e) => e.id),
    ['ev_soon']
  );
  assert.deepEqual(
    sorted.pastEvents.map((e) => e.id),
    ['ev_past_recent', 'ev_past_old']
  );

  assert.equal(formatEventCountdown('2026-11-30T14:30:00Z', nowMs), '2d 2h 30m left');
  assert.equal(formatDaysAgo('2026-11-27T12:00:00Z', nowMs), '1 day ago');
  assert.equal(formatDaysAgo('2026-11-20T12:00:00Z', nowMs), '8 days ago');
  assert.equal(formatDaysAgo('2026-11-28T08:00:00Z', nowMs), 'Earlier today');
});

test('preRegisteredMembers normalizes emails, infers school-district locations, and deduplicates aliases in MemberLocationSheet', () => {
  assert.equal(normalizeMemberEmail('greysonsharp944&gmail.com'), 'greysonsharp944@gmail.com');
  assert.equal(normalizeMemberEmail('vanshmevada414@gnail.com'), 'vanshmevada414@gmail.com');
  assert.equal(normalizeMemberEmail('niamsavaliya@gmail.com (from Wylie)'), 'niamsavaliya@gmail.com');
  assert.equal(normalizeMemberEmail('arjunallu0605'), 'arjunallu0605@gmail.com');

  assert.equal(
    inferLocationFromEmailDomain('swetha.pulapaka@student.allenisd.org').location,
    'Allen, TX, USA'
  );
  assert.equal(
    inferLocationFromEmailDomain('avaani330@apps.wylieisd.net').location,
    'Wylie, TX, USA'
  );
  assert.equal(
    inferLocationFromEmailDomain('bansari.patel.089@k12.friscoisd.org').location,
    'Frisco, TX, USA'
  );
  assert.equal(
    inferLocationFromEmailDomain('sevuganri@northvilleschools.net').location,
    'Northville, MI, USA'
  );

  const meghanaMatch = findPreRegisteredMemberByEmail('meghana.maddi@student.allenisd.org');
  assert.ok(meghanaMatch);
  assert.equal(meghanaMatch.fullName, 'Meghana Maddi');

  const sheetWithPre = buildMemberLocationSheet({
    members: [
      {
        uid: 'u_meghana',
        displayName: 'Meghana Maddi',
        email: 'meghana.maddi@student.allenisd.org',
        location: 'Allen, TX, USA',
        state: 'TX',
        country: 'USA',
        track: 'Community Outreach',
        totalHours: 3,
        goalHours: 40,
      },
    ],
    signups: [],
    hourLogs: [
      {
        id: 'hl_1',
        uid: 'u_meghana',
        memberName: 'Meghana Maddi',
        opportunityTitle: '3 Cards',
        category: 'Physical Get-Well Card Creation',
        hours: 1,
        date: '2026-11-28',
        supervisor: 'Outreach',
        notes: 'Attached photo',
        status: 'verified',
      },
    ],
    preRegistered: PRE_REGISTERED_MEMBERS,
  });

  // Meghana Maddi should appear only once (primary rainymaddi@gmail.com merged with school email)
  const meghanaRows = sheetWithPre.filter((r) => r.fullName === 'Meghana Maddi');
  assert.equal(meghanaRows.length, 1);
  assert.equal(meghanaRows[0].source, 'Registered Member');
  assert.equal(meghanaRows[0].verifiedHours, 1);

  const bulk = parseBulkRosterText('Jane Student, jane.student@student.allenisd.org\njohn.doe@example.com');
  assert.equal(bulk.length, 2);
  assert.equal(bulk[0].fullName, 'Jane Student');
  assert.equal(bulk[0].location, 'Allen, TX, USA');

  const parisMember = findPreRegisteredMemberByEmail('khaled.zakarie05@gmail.com');
  assert.equal(parisMember?.location, 'Paris, France');
  assert.equal(parisMember?.country, 'France');
  assert.equal(findPreRegisteredMemberByEmail('elizabeth.terrell@student.allenisd.org')?.location, 'Allen, TX, USA');
  assert.equal(findPreRegisteredMemberByEmail('fynnkaufmannx@gmail.com')?.country, 'Germany');
  assert.equal(findPreRegisteredMemberByEmail('a68008548@gmail.com')?.state, 'FL');
  assert.equal(findPreRegisteredMemberByEmail('alexandra.dunlap@student.allenisd.org')?.fullName, 'Alexandra Dunlap');
});

test('research & writing publication requires explicit copyright Terms & Conditions acceptance and isolates author display credit', () => {
  assert.equal(isWritingResearchCategory('Short Research Article'), true);
  assert.equal(isWritingResearchCategory('Long Research Essay'), true);
  assert.equal(isWritingResearchCategory('Personal Story Essay'), true);
  assert.equal(isWritingResearchCategory('Cardiovascular Disease Impact Statement'), true);
  assert.equal(isWritingResearchCategory('Digital Graphic Design'), false);

  assert.ok(
    PUBLISHING_TERMS_AND_CONDITIONS.legalRuleNotice.includes(
      'explicit permission or a legal right'
    )
  );

  // Opting into website publishing without checking Copyright Terms & Conditions must fail validation
  const missingTermsErr = validateHourLogInput({
    opportunityTitle: 'Hypertension Screening Article',
    category: 'Short Research Article',
    hours: 2,
    date: '2026-11-29',
    supervisor: 'Research Lead',
    notes: 'APA 7th sources included',
    submissionText: 'Full 650-word cardiovascular research article text...',
    publicationConsent: 'first_name',
    copyrightTermsAccepted: false,
  });
  assert.ok(missingTermsErr !== null);

  // Opting into website publishing WITH Copyright Terms & Conditions checked passes
  const acceptedTermsOk = validateHourLogInput({
    opportunityTitle: 'Hypertension Screening Article',
    category: 'Short Research Article',
    hours: 2,
    date: '2026-11-29',
    supervisor: 'Research Lead',
    notes: 'APA 7th sources included',
    submissionText: 'Full 650-word cardiovascular research article text...',
    publicationConsent: 'first_name',
    copyrightTermsAccepted: true,
  });
  assert.equal(acceptedTermsOk, null);

  // Keeping internal only works cleanly without checking website publication terms
  const internalOnlyOk = validateHourLogInput({
    opportunityTitle: 'Private Impact Reflection',
    category: 'Personal Story Essay',
    hours: 2,
    date: '2026-11-29',
    supervisor: '',
    notes: '',
    submissionText: 'Personal reflection submitted strictly for volunteer hours review...',
    publicationConsent: 'internal_only',
    copyrightTermsAccepted: false,
  });
  assert.equal(internalOnlyOk, null);

  assert.equal(resolvePublishedAuthorCredit('Alexandra Dunlap', 'anonymous'), 'Anonymous Author');
  assert.equal(resolvePublishedAuthorCredit('Alexandra Dunlap', 'first_name'), 'Alexandra D.');
  assert.equal(resolvePublishedAuthorCredit('Alexandra Dunlap', 'full_name'), 'Alexandra Dunlap');

  assert.equal(
    canPublishHourLogWork({
      category: 'Long Research Essay',
      publicationConsent: 'first_name',
      copyrightTermsAccepted: false,
      submissionText: 'Valid essay body exceeding ten chars',
      projectUrl: '',
    }),
    false
  );
  assert.equal(
    canPublishHourLogWork({
      category: 'Long Research Essay',
      publicationConsent: 'internal_only',
      copyrightTermsAccepted: true,
      submissionText: 'Valid essay body exceeding ten chars',
      projectUrl: '',
    }),
    false
  );
  assert.equal(
    canPublishHourLogWork({
      category: 'Long Research Essay',
      publicationConsent: 'first_name',
      copyrightTermsAccepted: true,
      submissionText: 'Valid essay body exceeding ten chars',
      projectUrl: '',
    }),
    true
  );

  // Visual / Social / PSA categories require Copyright & Likeness Release when opting into Instagram/YouTube/TikTok
  assert.equal(isVisualSocialCategory('PSA / Short Video Content'), true);
  assert.equal(isVisualSocialCategory('Digital Graphic Design'), true);
  assert.equal(isVisualSocialCategory('Social Media Post / Short Video'), true);
  assert.equal(isVisualSocialCategory('Short Research Article'), false);
  assert.ok(SOCIAL_MEDIA_RELEASE_TERMS.title.includes('Instagram, YouTube & TikTok'));
  assert.ok(SOCIAL_MEDIA_RELEASE_TERMS.clauses.some((term) => term.includes('Instagram')));

  const missingSocialRelease = validateHourLogInput({
    opportunityTitle: 'Faceless Hands-Only CPR PSA',
    category: 'PSA / Short Video Content',
    hours: 2,
    date: '2026-12-13',
    supervisor: '',
    notes: 'Faceless voiceover explainer (2 min)',
    projectUrl: 'https://drive.google.com/file/d/example/view',
    instagramOptIn: true,
    copyrightTermsAccepted: false,
  });
  assert.ok(missingSocialRelease && missingSocialRelease.includes('Instagram, YouTube, and TikTok'));

  const acceptedSocialRelease = validateHourLogInput({
    opportunityTitle: 'Faceless Hands-Only CPR PSA',
    category: 'PSA / Short Video Content',
    hours: 2,
    date: '2026-12-13',
    supervisor: '',
    notes: 'Faceless voiceover explainer (2 min)',
    projectUrl: 'https://drive.google.com/file/d/example/view',
    instagramOptIn: true,
    copyrightTermsAccepted: true,
  });
  assert.equal(acceptedSocialRelease, null);
});

test('validateHourLogInput allows >24 requested hours up to MAX_REQUESTED_HOURS_PER_ENTRY, validateSuggestionInput requires email, and RESEARCH_TOPIC_IDEAS covers all writing categories', () => {
  assert.equal(
    validateHourLogInput({
      opportunityTitle: 'Multi-Week Research Literature Synthesis',
      category: 'Long Research Essay',
      hours: 45,
      date: '2026-12-10',
      supervisor: 'Research Lead',
      notes: 'Extended data synthesis',
      submissionText: 'Comprehensive multi-week synthesis of pediatric hypertension studies...',
      publicationConsent: 'internal_only',
    }),
    null
  );

  assert.ok(
    validateHourLogInput({
      opportunityTitle: 'Excessive Hours Check',
      hours: MAX_REQUESTED_HOURS_PER_ENTRY + 1,
      date: '2026-12-10',
      supervisor: 'Lead',
      notes: '',
    }) !== null
  );

  assert.ok(
    validateSuggestionInput({
      authorName: 'Jane Doe',
      authorEmail: 'invalid-email',
      category: 'Research-Backed Fun Fact',
      title: 'Sleep and blood pressure',
      details: 'Consistent sleep reduces nocturnal blood pressure dipping disruptions.',
      researchCitation: 'AHA 2026',
    }) !== null
  );

  assert.equal(
    validateSuggestionInput({
      authorName: 'Jane Doe',
      authorEmail: 'jane@example.org',
      category: 'Community Event Idea',
      title: 'CPR Relay Workshop',
      details: 'Hands-only CPR practice relay with local EMTs and students.',
      researchCitation: '',
    }),
    null
  );

  for (const cat of WRITING_RESEARCH_CATEGORIES) {
    const matches = RESEARCH_TOPIC_IDEAS.filter((t) => t.category === cat);
    assert.ok(matches.length >= 2, `Expected topic ideas for ${cat}`);
    for (const idea of matches) {
      assert.ok(idea.title.length >= 5);
      assert.ok(idea.angle.length >= 15);
      assert.ok(idea.suggestedSources.length >= 5);
    }
  }
});

test('FUN_FACT_BANK contains 5,000+ unique cardiovascular facts with zero repeats across 5,000 consecutive days', () => {
  assert.ok(FUN_FACT_BANK_SIZE >= 5000, `Expected >= 5000 facts, got ${FUN_FACT_BANK_SIZE}`);
  assert.equal(FUN_FACT_BANK.length, FUN_FACT_BANK_SIZE);

  const uniqueTexts = new Set<string>();
  const categories = new Set<string>();
  for (const item of FUN_FACT_BANK) {
    assert.ok(item.fact.length >= 25 && item.fact.length <= 480);
    assert.ok(item.sourceCitation.length >= 5);
    assert.ok(item.category.length >= 3);
    uniqueTexts.add(item.fact.trim().toLowerCase());
    categories.add(item.category);
  }
  assert.equal(uniqueTexts.size, FUN_FACT_BANK.length);
  assert.ok(categories.size >= 8);

  const seenDayIds = new Set<string>();
  const seenDayFacts = new Set<string>();
  const baseMs = Date.UTC(2026, 11, 13);
  for (let d = 0; d < 5000; d++) {
    const isoDate = new Date(baseMs + d * 86_400_000).toISOString().slice(0, 10);
    const chosen = selectDailyFunFact(FUN_FACT_BANK, isoDate);
    assert.ok(chosen !== null);
    assert.ok(!seenDayIds.has(chosen.id), `Repeated fact ID on day ${d} (${isoDate})`);
    assert.ok(!seenDayFacts.has(chosen.fact), `Repeated fact text on day ${d} (${isoDate})`);
    seenDayIds.add(chosen.id);
    seenDayFacts.add(chosen.fact);
  }
  assert.equal(seenDayFacts.size, 5000);

  // Officer-promoted custom fact pinned to today overrides bank cleanly
  const promoted: FunFact = {
    id: 'fact_custom_today',
    fact: 'Custom chapter-submitted cardiovascular discovery verified by officers for today.',
    sourceCitation: 'AHA 2026',
    category: 'Community Research',
    activeDate: '2026-12-13',
    isFeatured: true,
  };
  const todayOverride = selectDailyFunFact([...FUN_FACT_BANK, promoted], '2026-12-13');
  assert.equal(todayOverride?.id, 'fact_custom_today');
  const nextDayBank = selectDailyFunFact([...FUN_FACT_BANK, promoted], '2026-12-14');
  assert.ok(nextDayBank && nextDayBank.id !== 'fact_custom_today');
});

test('buildScopedLocation handles US vs Outside-US toggle, parseLocationString supports City+Country outside US, and Nick Desai is founder admin', () => {
  assert.equal(US_STATE_OPTIONS.length, 51);

  const usLoc = buildScopedLocation({ scope: 'us', city: 'Allen', state: 'TX' });
  assert.equal(usLoc.valid, true);
  assert.equal(usLoc.country, 'USA');
  assert.equal(usLoc.state, 'TX');
  assert.equal(usLoc.formatted, 'Allen, TX, USA');

  const usMissingState = buildScopedLocation({ scope: 'us', city: 'Allen', state: '' });
  assert.equal(usMissingState.valid, false);

  const intlLocNoProvince = buildScopedLocation({ scope: 'international', city: 'Tokyo', country: 'Japan' });
  assert.equal(intlLocNoProvince.valid, true);
  assert.equal(intlLocNoProvince.country, 'Japan');
  assert.equal(intlLocNoProvince.formatted, 'Tokyo, Japan');

  const intlRejectsUsa = buildScopedLocation({ scope: 'international', city: 'Dallas', country: 'United States' });
  assert.equal(intlRejectsUsa.valid, false);

  const parsedIntl = parseLocationString('Tokyo, Japan');
  assert.equal(parsedIntl.valid, true);
  assert.equal(parsedIntl.country, 'Japan');

  const invalidTwoPart = parseLocationString('Toronto, ON');
  assert.equal(invalidTwoPart.valid, false);

  assert.equal(isFounderAdminEmail('nickdesail@gmail.com'), true);
  assert.equal(isFounderAdminEmail('rithvik.shabari09@gmail.com'), false);
});

test('googleFormsSync parses Google Forms API responses, CSV exports, and filters by US vs Outside-US and activity', () => {
  const apiParsed = parseGoogleFormApiResponses({
    formId: DEFAULT_GOOGLE_FORM_ID,
    schema: {
      formId: DEFAULT_GOOGLE_FORM_ID,
      info: { title: 'All Hearts United Sign-Up Form' },
      items: [
        { title: 'Full Name', questionItem: { question: { questionId: 'q_name' } } },
        { title: 'Email Address', questionItem: { question: { questionId: 'q_email' } } },
        { title: 'United States or Outside the U.S.?', questionItem: { question: { questionId: 'q_scope' } } },
        { title: 'City', questionItem: { question: { questionId: 'q_city' } } },
        { title: 'State / Province', questionItem: { question: { questionId: 'q_state' } } },
        { title: 'Country', questionItem: { question: { questionId: 'q_country' } } },
        { title: 'Selected Activities', questionItem: { question: { questionId: 'q_act' } } },
      ],
    },
    responses: [
      {
        responseId: 'resp_1',
        createTime: '2026-03-10T14:00:00Z',
        answers: {
          q_name: { textAnswers: { answers: [{ value: 'Samir Patel' }] } },
          q_email: { textAnswers: { answers: [{ value: 'samir.patel@example.org' }] } },
          q_scope: { textAnswers: { answers: [{ value: 'United States' }] } },
          q_city: { textAnswers: { answers: [{ value: 'Plano' }] } },
          q_state: { textAnswers: { answers: [{ value: 'Texas' }] } },
          q_country: { textAnswers: { answers: [{ value: 'United States' }] } },
          q_act: { textAnswers: { answers: [{ value: 'Digital Graphic Design, Short Research Article' }] } },
        },
      },
      {
        responseId: 'resp_2',
        createTime: '2026-03-11T09:00:00Z',
        answers: {
          q_name: { textAnswers: { answers: [{ value: 'Yuna Sato' }] } },
          q_email: { textAnswers: { answers: [{ value: 'yuna.sato@example.jp' }] } },
          q_scope: { textAnswers: { answers: [{ value: 'Outside the U.S.' }] } },
          q_city: { textAnswers: { answers: [{ value: 'Osaka' }] } },
          q_country: { textAnswers: { answers: [{ value: 'Japan' }] } },
          q_act: { textAnswers: { answers: [{ value: 'PSA / Short Video Content' }] } },
        },
      },
    ],
  });

  assert.equal(apiParsed.formTitle, 'All Hearts United Sign-Up Form');
  assert.equal(apiParsed.records.length, 2);
  assert.equal(apiParsed.records[0].locationScope, 'us');
  assert.equal(apiParsed.records[0].location, 'Plano, TX, USA');
  assert.equal(apiParsed.records[1].locationScope, 'international');
  assert.equal(apiParsed.records[1].location, 'Osaka, Japan');

  const csvRows = parseGoogleFormsCsv(
    [
      'Timestamp,Full Name,Email Address,Location',
      '2026-03-12,Elena Cruz,elena.cruz@example.uk,"London, United Kingdom"',
    ].join('\n')
  );
  assert.equal(csvRows.length, 1);
  assert.equal(csvRows[0].locationScope, 'international');
  assert.equal(csvRows[0].country, 'UK');

  const all = [...apiParsed.records, ...csvRows];
  assert.equal(filterGoogleFormResponses(all, { scope: 'us' }).length, 1);
  assert.equal(filterGoogleFormResponses(all, { scope: 'international' }).length, 2);
  assert.equal(filterGoogleFormResponses(all, { activity: 'PSA / Short Video' }).length, 1);
  assert.equal(filterGoogleFormResponses(all, { search: 'london' }).length, 1);
});
