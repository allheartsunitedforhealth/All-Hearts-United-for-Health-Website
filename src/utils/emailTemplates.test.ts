import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBiweeklyOpportunityEmail,
  buildEventReminderBlastEmail,
  buildUnifiedSignupFounderEmail,
  buildUnifiedSignupWelcomeEmail,
  DEFAULT_EMAIL_SAMPLE_VARS,
  EMAIL_TEMPLATE_CATALOG,
  isActivityRemoteAnytime,
  REMOTE_ANYTIME_ACTIVITIES,
} from './emailTemplates';
import { ACTIVITY_ALLOTMENTS } from './cardioDomain';

test('isActivityRemoteAnytime identifies 10 remote/anytime activities vs Social Event Attendance', () => {
  assert.equal(isActivityRemoteAnytime('Social Event Attendance'), false);
  assert.equal(isActivityRemoteAnytime('Physical Get-Well Card Creation'), true);
  assert.equal(isActivityRemoteAnytime('Short Research Article'), true);
  assert.equal(isActivityRemoteAnytime('Digital Graphic Design'), true);
  assert.equal(isActivityRemoteAnytime('PSA / Short Video Content'), true);
  assert.equal(isActivityRemoteAnytime('Cardiac Crusades AED Mapping'), true);
  assert.equal(REMOTE_ANYTIME_ACTIVITIES.length, ACTIVITY_ALLOTMENTS.length - 1);
  assert.ok(
    REMOTE_ANYTIME_ACTIVITIES.every((a) => a.category !== 'Social Event Attendance')
  );
});

test('buildBiweeklyOpportunityEmail tailors content for specific multi-select picks vs No Preference', () => {
  const cardsAndResearch = buildBiweeklyOpportunityEmail({
    memberName: 'Maya Patel',
    recipientEmail: 'maya@example.com',
    selectedActivities: ['Physical Get-Well Card Creation', 'Short Research Article'],
    noPreference: false,
    customOpportunityHighlight: 'Hospital Card Drive Week!',
  });

  assert.ok(cardsAndResearch.subject.includes('Physical Get-Well Card Creation'));
  assert.ok(cardsAndResearch.htmlBody.includes('P.O. Box'));
  assert.ok(cardsAndResearch.htmlBody.includes('Hospital Card Drive Week!'));
  assert.ok(cardsAndResearch.htmlBody.includes('no time constraints'));
  assert.equal(cardsAndResearch.resolvedVariables['{{noPreference}}'], 'false');
  assert.equal(cardsAndResearch.resolvedVariables['{{physicalCardsMailingNote}}'], 'Included');

  const designOnly = buildBiweeklyOpportunityEmail({
    memberName: 'Maya Patel',
    recipientEmail: 'maya@example.com',
    selectedActivities: ['Digital Graphic Design'],
    noPreference: false,
  });
  assert.equal(designOnly.resolvedVariables['{{physicalCardsMailingNote}}'], 'Omitted (cards not selected)');

  const noPref = buildBiweeklyOpportunityEmail({
    memberName: 'Alex Kim',
    recipientEmail: 'alex@example.com',
    selectedActivities: [],
    noPreference: true,
  });
  assert.ok(noPref.subject.includes('Remote Ways to Earn Hours Anytime'));
  assert.ok(noPref.htmlBody.includes('All Remote &amp; Anytime Opportunities'));
  assert.equal(noPref.resolvedVariables['{{noPreference}}'], 'true (All Opportunities)');
  for (const act of REMOTE_ANYTIME_ACTIVITIES) {
    assert.ok(noPref.plainTextBody.includes(act.category));
  }
});

test('buildEventReminderBlastEmail handles Monday & Thursday cadence blasts with conditional links', () => {
  const monday = buildEventReminderBlastEmail({
    memberName: 'Jane Doe',
    recipientEmail: 'jane@example.com',
    eventTitle: 'Community CPR Night',
    eventDateTime: '2026-12-14T17:00',
    eventLocation: 'Allen Library',
    eventDescription: 'Hands-only CPR demo',
    blastDay: 'Monday',
    rsvpUrl: 'https://allheartsunited.org/rsvp',
    flyerLink: 'https://allheartsunited.org/flyer',
    nowMs: Date.parse('2026-12-01T12:00:00Z'),
  });

  assert.ok(monday.subject.includes('[Monday Event Reminder'));
  assert.ok(monday.htmlBody.includes('RSVP for Event'));
  assert.ok(monday.htmlBody.includes('View Event Flyer'));
  assert.ok(monday.htmlBody.includes('10 of our other 11 activities work 100% remotely'));

  const thursdayNoLinks = buildEventReminderBlastEmail({
    memberName: 'Jane Doe',
    recipientEmail: 'jane@example.com',
    eventTitle: 'Community CPR Night',
    eventDateTime: '2026-12-14T17:00',
    eventLocation: 'Allen Library',
    eventDescription: 'Hands-only CPR demo',
    blastDay: 'Thursday',
    nowMs: Date.parse('2026-12-04T12:00:00Z'),
  });

  assert.ok(thursdayNoLinks.subject.includes('[Thursday Event Reminder'));
  assert.ok(!thursdayNoLinks.htmlBody.includes('RSVP for Event'));
  assert.ok(!thursdayNoLinks.htmlBody.includes('View Event Flyer'));
  assert.equal(thursdayNoLinks.resolvedVariables['{{blastDay}}'], 'Thursday');
  assert.equal(thursdayNoLinks.resolvedVariables['{{flyerLink}}'], '(No flyer link)');
});

test('unified signup welcome & founder alert emails capture multi-select, noPreference, and opt-ins', () => {
  const welcome = buildUnifiedSignupWelcomeEmail({
    fullName: 'Samira Ali',
    email: 'samira@example.com',
    location: 'Frisco, TX, USA',
    selectedActivities: ['Digital Graphic Design', 'Long Research Essay'],
    noPreference: false,
    availability: '',
    experienceNotes: '',
    biweeklyEmailOptIn: true,
    eventReminderOptIn: true,
  });

  assert.equal(welcome.recipient, 'samira@example.com');
  assert.ok(welcome.plainTextBody.includes('Digital Graphic Design, Long Research Essay'));
  assert.ok(welcome.plainTextBody.includes('10 of 11 activities work 100% remotely'));
  assert.equal(
    welcome.resolvedVariables['{{availability}}'],
    'Remote / Anytime (No Time Constraints)'
  );

  const founder = buildUnifiedSignupFounderEmail({
    fullName: 'Samira Ali',
    email: 'samira@example.com',
    location: 'Frisco, TX, USA',
    selectedActivities: [],
    noPreference: true,
    availability: '',
    experienceNotes: 'Love art and research',
    biweeklyEmailOptIn: true,
    eventReminderOptIn: false,
  });

  assert.equal(founder.recipient, 'allheartsunited.official@gmail.com');
  assert.ok(founder.subject.includes('No Preference'));
  assert.equal(founder.resolvedVariables['{{biweeklyEmailOptIn}}'], 'Yes');
  assert.equal(founder.resolvedVariables['{{eventReminderOptIn}}'], 'No');
});

test('EMAIL_TEMPLATE_CATALOG renders all automated emails including 4 official certificate templates across every scenario preset', () => {
  assert.equal(EMAIL_TEMPLATE_CATALOG.length, 13);

  for (const tpl of EMAIL_TEMPLATE_CATALOG) {
    assert.ok(tpl.variables.length > 0, `Template ${tpl.id} must declare variables`);
    assert.ok(tpl.scenarios.length > 0, `Template ${tpl.id} must declare scenarios`);

    for (const scenario of tpl.scenarios) {
      const vars = { ...DEFAULT_EMAIL_SAMPLE_VARS, ...scenario.overrides };
      const rendered = tpl.render(vars);
      assert.ok(rendered.subject.length > 3, `Empty subject for ${tpl.id}/${scenario.id}`);
      assert.ok(rendered.plainTextBody.length > 10, `Empty text for ${tpl.id}/${scenario.id}`);
      assert.ok(rendered.htmlBody.includes('<div'), `Invalid HTML for ${tpl.id}/${scenario.id}`);
      assert.ok(
        Object.keys(rendered.resolvedVariables).length > 0,
        `Missing resolvedVariables for ${tpl.id}/${scenario.id}`
      );
    }
  }

  const welcomeCertTpl = EMAIL_TEMPLATE_CATALOG.find((t) => t.id === 'cert_volunteer_welcome');
  assert.ok(welcomeCertTpl);
  const welcomeRendered = welcomeCertTpl.render(DEFAULT_EMAIL_SAMPLE_VARS);
  assert.ok(
    welcomeRendered.plainTextBody.includes(
      'To formally welcome you as an official volunteer of All Hearts United for Health.'
    )
  );
  assert.ok(welcomeRendered.plainTextBody.includes('Pari Desai | | President & Founder'));
});
