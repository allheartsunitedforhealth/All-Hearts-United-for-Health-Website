import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const rules = fs.readFileSync('firestore.rules', 'utf8');
const blueprint = JSON.parse(fs.readFileSync('firebase-blueprint.json', 'utf8'));

test('firestore.rules covers every collection defined in firebase-blueprint.json', () => {
  const collections = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
  for (const col of collections) {
    assert.ok(
      rules.includes(`match /${col}/`),
      `Missing match block for collection /${col}`
    );
  }
});

test('firestore.rules enforces default-deny catch-all and email_verified admin guard', () => {
  assert.ok(rules.includes('match /{document=**}'));
  assert.ok(rules.includes('allow read, write: if false;'));
  assert.ok(rules.includes('request.auth.token.email_verified == true'));
  assert.ok(rules.includes("'allheartsunited.official@gmail.com'"));
  assert.ok(!rules.includes("'allheartsunited_official@gmail.com'"));
  assert.ok(rules.includes("'pari.desaii18@gmail.com'"));
});

test('firestore.rules never uses blanket signed-in list queries on PII collections', () => {
  assert.ok(!/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules));
  assert.ok(!/allow\s+read\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules));
});

test('firestore.rules enforces split-collection atomicity and locked pending status on chapter intake', () => {
  assert.ok(rules.includes('match /chapter_applications/{chapterId}'));
  assert.ok(rules.includes('match /chapter_directory/{chapterId}'));
  assert.ok(rules.includes("incoming().status == 'pending'"));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/chapter_directory/$(chapterId))'));
  assert.ok(rules.includes('existsAfter(/databases/$(database)/documents/chapter_applications/$(chapterId))'));
});

test('firestore.rules supports all 11 hour categories and AI review channels securely', () => {
  assert.ok(rules.includes("'PSA / Short Video Content'"));
  assert.ok(rules.includes("'Digital Get-Well Card Creation'"));
  assert.ok(rules.includes("'denied'"));
  assert.ok(rules.includes("'Project Review Feedback'"));
  assert.ok(rules.includes("'Test Emails'"));
  assert.ok(rules.includes('incoming().recipientEmail == request.auth.token.email'));
});

test('firestore.rules governs upcoming_events, site_media, pre_registered_members, and attachment metadata securely', () => {
  assert.ok(rules.includes('match /upcoming_events/{eventId}'));
  assert.ok(rules.includes('match /site_media/{mediaId}'));
  assert.ok(rules.includes('match /pre_registered_members/{memberId}'));
  assert.ok(rules.includes("'attachedFileNames'"));
  assert.ok(rules.includes("'attachmentCount'"));
});

test('firestore.rules enforces copyrightTermsAccepted == true and admin-only publishing on published_works', () => {
  assert.ok(rules.includes('match /published_works/{workId}'));
  assert.ok(rules.includes('data.copyrightTermsAccepted == true'));
  assert.ok(rules.includes("data.publicationConsent in ['anonymous', 'first_name', 'full_name']"));
  assert.ok(rules.includes("'copyrightTermsAccepted'"));
  assert.ok(rules.includes('allow create: if isAdmin() && isValidId(workId) && isValidPublishedWork(incoming())'));
});

test('firestore.rules supports unified Volunteer & Research multi-select signups and admin-only cadence blasts', () => {
  assert.ok(rules.includes("'Volunteer & Research'"));
  assert.ok(rules.includes("'selectedActivities'"));
  assert.ok(rules.includes("'noPreference'"));
  assert.ok(rules.includes("'biweeklyEmailOptIn'"));
  assert.ok(rules.includes("'eventReminderOptIn'"));
  assert.ok(rules.includes("'Biweekly Opportunities'"));
  assert.ok(rules.includes("'Event Reminders (Mon/Thu)'"));
});

test('firestore.rules supports chapter founderName updates and scoped Certificates notifications', () => {
  assert.ok(rules.includes("'founderName'"));
  assert.ok(rules.includes("affectedKeys().hasOnly(['status', 'founderName'])"));
  assert.ok(rules.includes("'Certificates'"));
  assert.ok(rules.includes("incoming().channel in ['Project Review Feedback', 'Certificates']"));
  assert.ok(rules.includes("incoming().senderEmail == 'allheartsunited.official@gmail.com'"));
});

test('firestore.rules recognizes Executive Board Director Nick Desai, removes Shabs from admin allowlist, and allows optional state for international volunteer signups', () => {
  assert.ok(rules.includes("'nickdesail@gmail.com'"));
  assert.ok(!rules.includes("'rithvik.shabari09@gmail.com'"));
  assert.ok(rules.includes('data.state is string && data.state.size() <= 60'));
  assert.ok(rules.includes("'google_form'"));
  assert.ok(rules.includes("'Social Event'"));
  assert.ok(rules.includes("'Competition'"));
  assert.ok(rules.includes("'reviewedByOfficerEmail'"));
  assert.ok(rules.includes("'competitionEventId'"));
});

test('firestore.rules enforces non-PII split-collection rules for visitor_sessions and member_join_events', () => {
  assert.ok(rules.includes('match /visitor_sessions/{visitorId}'));
  assert.ok(rules.includes('isValidVisitorSession(incoming())'));
  assert.ok(rules.includes('incoming().visitCount == 1'));
  assert.ok(rules.includes("affectedKeys().hasOnly(['lastSeenIso', 'visitCount', 'daysActive', 'everSignedIn', 'updatedAt'])"));
  assert.ok(rules.includes('incoming().visitCount <= existing().visitCount + 5'));
  assert.ok(rules.includes('match /member_join_events/{joinId}'));
  assert.ok(rules.includes('isValidMemberJoinEvent(incoming())'));
  // Ensure member_join_events never stores PII email field
  const joinValidator = rules.slice(
    rules.indexOf('function isValidMemberJoinEvent'),
    rules.indexOf('// 1. Public Aggregate Site Stats')
  );
  assert.ok(!joinValidator.includes("'email'"));
});

test('firestore.rules supports flexible requested/awarded hours up to 2000 and required suggestion email', () => {
  assert.ok(rules.includes("'requestedHours'"));
  assert.ok(rules.includes("'officerDecisionNote'"));
  assert.ok(rules.includes('data.hours <= 2000'));
  assert.ok(rules.includes('data.requestedHours <= 2000'));
  assert.ok(rules.includes('existing().totalHoursLogged + 2000'));
  assert.ok(rules.includes('existing().totalHours + 2000'));
  assert.ok(
    rules.includes(
      "affectedKeys().hasOnly(['status', 'hours', 'requestedHours', 'officerDecisionNote', 'aiVerdict', 'aiFeedback', 'violatedRules', 'aiOverview', 'automatedFlags', 'suggestedDenialReasons', 'meritsVolunteerHours', 'reviewedByOfficerName', 'reviewedByOfficerEmail', 'reviewedByOfficerRole', 'reviewedAtIso'])"
    )
  );
  assert.ok(rules.includes('data.authorEmail.size() >= 3'));
});

test('firestore.rules enforces copyrightTermsAccepted == true when opting into multi-platform socials and allows 11 signup activities', () => {
  assert.ok(
    rules.includes(
      "(!(('instagramOptIn' in data) && data.instagramOptIn == true) || (('copyrightTermsAccepted' in data) && data.copyrightTermsAccepted == true))"
    )
  );
  assert.ok(rules.includes('isValidStringList(data.selectedActivities, 11)'));
});
