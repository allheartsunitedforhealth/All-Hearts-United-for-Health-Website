import test from 'node:test';
import assert from 'node:assert/strict';
import { PRE_REGISTERED_MEMBERS } from '../data/preRegisteredMembers.ts';
import { DEFAULT_OFFICER_ROSTER } from './rbac.ts';
import {
  isSyntheticTestEmail,
  isSyntheticTestName,
  isSyntheticTestVolunteerRecord,
} from './testVolunteerFilter.ts';

test('isSyntheticTestEmail detects @example.* and synthetic test domains without touching real members', () => {
  assert.equal(isSyntheticTestEmail('jane.doe@example.com'), true);
  assert.equal(isSyntheticTestEmail('MEMBER@EXAMPLE.ORG'), true);
  assert.equal(isSyntheticTestEmail('student@example.ca'), true);
  assert.equal(isSyntheticTestEmail('lead@example.uk'), true);
  assert.equal(isSyntheticTestEmail('user@example.jp'), true);
  assert.equal(isSyntheticTestEmail('tester@sub.example'), true);
  assert.equal(isSyntheticTestEmail('qa@test.com'), true);
  assert.equal(isSyntheticTestEmail('anon@mailinator.com'), true);

  assert.equal(isSyntheticTestEmail('pari.desaii18@gmail.com'), false);
  assert.equal(isSyntheticTestEmail('nickdesail@gmail.com'), false);
  assert.equal(isSyntheticTestEmail('vini.sutariya@student.allenisd.org'), false);
  assert.equal(isSyntheticTestEmail('volunteer@icloud.com'), false);
  assert.equal(isSyntheticTestEmail(''), false);

  // Zero real pre-registered members or officers are flagged
  for (const m of PRE_REGISTERED_MEMBERS) {
    assert.equal(isSyntheticTestEmail(m.email), false, `Real member flagged: ${m.email}`);
  }
  for (const o of DEFAULT_OFFICER_ROSTER) {
    for (const em of o.emails) {
      assert.equal(isSyntheticTestEmail(em), false, `Real officer flagged: ${em}`);
    }
  }
});

test('isSyntheticTestName catches synthetic test names without flagging real volunteers or officers', () => {
  assert.equal(isSyntheticTestName('Test Volunteer'), true);
  assert.equal(isSyntheticTestName('Demo Member'), true);
  assert.equal(isSyntheticTestName('Sample Account 2'), true);
  assert.equal(isSyntheticTestName('Fake Student'), true);

  assert.equal(isSyntheticTestName('Kaushik Desai'), false);
  assert.equal(isSyntheticTestName('Pari Desai'), false);
  assert.equal(isSyntheticTestName('Jane Doe'), false);
  assert.equal(isSyntheticTestName(''), false);
});

test('isSyntheticTestVolunteerRecord detects synthetic emails, Oakridge demo chapter, and synthetic test names while respecting preRegistered', () => {
  assert.equal(
    isSyntheticTestVolunteerRecord({
      email: 'jordan@example.com',
      displayName: 'Jordan Taylor',
    }),
    true
  );
  assert.equal(
    isSyntheticTestVolunteerRecord({
      senderEmail: 'creative@example.org',
      senderName: 'Creative Member',
    }),
    true
  );
  assert.equal(
    isSyntheticTestVolunteerRecord({
      chapterName: 'Oakridge Heart Chapter',
      applicantEmail: '',
    }),
    true
  );
  assert.equal(
    isSyntheticTestVolunteerRecord({
      displayName: 'Test Volunteer',
      email: '',
    }),
    true
  );
  assert.equal(
    isSyntheticTestVolunteerRecord({
      email: 'jane.doe@gmail.com',
      displayName: 'Jane Doe',
    }),
    false
  );
  assert.equal(
    isSyntheticTestVolunteerRecord({
      preRegistered: true,
      email: 'pre@example.com',
    }),
    false
  );
});

test('purgeSyntheticTestVolunteersFromState removes @example.* volunteers and test chapters while keeping real accounts', async () => {
  const { purgeSyntheticTestVolunteersFromState } = await import('../../server/store.ts');
  const mockState = {
    version: 1,
    users: {
      pre_real: {
        id: 'pre_real',
        email: 'real.member@gmail.com',
        displayName: 'Real PreReg Member',
        emailVerified: true,
        preRegistered: true,
        authProvider: 'email_password' as const,
        createdAtIso: '2026-01-01T00:00:00.000Z',
        lastLoginAtIso: '',
      },
      usr_real: {
        id: 'usr_real',
        email: 'volunteer@icloud.com',
        displayName: 'Real Volunteer',
        emailVerified: true,
        preRegistered: false,
        authProvider: 'email_password' as const,
        createdAtIso: '2026-02-01T00:00:00.000Z',
        lastLoginAtIso: '',
      },
      usr_synth: {
        id: 'usr_synth',
        email: 'jordan@example.com',
        displayName: 'Jordan Taylor',
        emailVerified: true,
        preRegistered: false,
        authProvider: 'email_password' as const,
        createdAtIso: '2026-02-02T00:00:00.000Z',
        lastLoginAtIso: '',
      },
    },
    verificationCodes: {},
    officerInvites: [],
    officerRoster: DEFAULT_OFFICER_ROSTER,
    submissions: {
      sub_synth: {
        id: 'sub_synth',
        uid: 'usr_synth',
        memberName: 'Jordan Taylor',
        submitterEmail: 'jordan@example.org',
        opportunityTitle: 'Test Essay',
        category: 'Short Research Article' as const,
        hours: 2,
        date: '2026-02-02',
        supervisor: '',
        notes: '',
        status: 'pending' as const,
        createdAt: '2026-02-02T00:00:00.000Z',
      },
    },
    suggestions: {
      sug_synth: {
        id: 'sug_synth',
        uid: 'guest',
        authorName: 'Test Volunteer',
        authorEmail: 'test@gmail.com',
        category: 'Community Event Idea' as const,
        title: 'Test Idea',
        details: 'Synthetic',
        status: 'submitted' as const,
      },
    },
    publishedWorks: {},
    funFacts: {},
    events: {},
    eventRsvps: {
      rsvp_synth: {
        id: 'rsvp_synth',
        eventId: 'ev1',
        eventTitle: 'Heart Walk',
        eventType: 'Social Event' as const,
        memberName: 'Sam',
        memberEmail: 'sam@example.net',
        status: 'pending_confirmation' as const,
        createdAtIso: '2026-02-02T00:00:00.000Z',
      },
    },
    auditLogs: [],
    gameScores: [],
    visitors: {},
    dailyViews: {},
    joinOverrides: {
      join_1: { id: 'join_1', displayName: 'Test Volunteer', adminEditedAtIso: '2026-02-02T00:00:00.000Z' },
    },
    syncedFormResponses: {
      resp_synth: {
        id: 'resp_synth',
        formId: 'f1',
        responseId: 'r1',
        fullName: 'Oakridge Lead',
        email: 'lead@example.ca',
        location: 'Austin, TX, USA',
        city: 'Austin',
        state: 'TX',
        country: 'USA',
        locationScope: 'us' as const,
        selectedActivities: [],
        availability: 'Remote',
        notes: '',
        submittedAtIso: '2026-02-02T00:00:00.000Z',
        syncedAtIso: '2026-02-02T00:00:00.000Z',
        sourceMethod: 'csv_import' as const,
        accountCreatedOrLinked: false,
      },
    },
    lastBiweeklyReportSentIso: '',
  };

  const changed = purgeSyntheticTestVolunteersFromState(mockState);
  assert.equal(changed, true);
  assert.ok(mockState.users.pre_real);
  assert.ok(mockState.users.usr_real);
  assert.equal(mockState.users.usr_synth, undefined);
  assert.equal(mockState.submissions.sub_synth, undefined);
  assert.equal(mockState.suggestions.sug_synth, undefined);
  assert.equal(mockState.eventRsvps.rsvp_synth, undefined);
  assert.equal(mockState.joinOverrides.join_1, undefined);
  assert.equal(mockState.syncedFormResponses.resp_synth, undefined);
});

