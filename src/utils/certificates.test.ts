import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCertificateContent,
  buildCertificateEmailPayload,
  buildCertificatePrintableHtml,
  CERTIFICATE_SIGNATURE_LINE,
  CERTIFICATE_TEMPLATES,
  detectNewlyReachedGoalOrMilestones,
  formatCertificateHours,
} from './certificates';

test('CERTIFICATE_TEMPLATES exposes all 4 official templates with required placeholders', () => {
  assert.equal(CERTIFICATE_TEMPLATES.length, 4);
  const ids = CERTIFICATE_TEMPLATES.map((t) => t.id);
  assert.deepEqual(ids, [
    'volunteer_welcome',
    'individual_hours',
    'chapter_welcome',
    'chapter_milestone',
  ]);
});

test('buildCertificateContent renders Official Volunteer Welcome with exact copy', () => {
  const cert = buildCertificateContent({
    templateId: 'volunteer_welcome',
    volunteerName: 'Meghana Maddi',
    dateIssued: 'November 29, 2026',
  });

  assert.equal(cert.badgeTitle, 'Official Volunteer Welcome');
  assert.equal(cert.leadIn, 'This certificate is presented to:');
  assert.equal(cert.primaryRecipient, 'Meghana Maddi');
  assert.ok(
    cert.bodyText.includes(
      'To formally welcome you as an official volunteer of All Hearts United for Health.'
    )
  );
  assert.ok(
    cert.secondaryText?.includes(
      'Thank you for your commitment to heart health advocacy, education, and global community service.'
    )
  );
  assert.equal(cert.dateIssued, 'November 29, 2026');
  assert.equal(cert.signatureLine, CERTIFICATE_SIGNATURE_LINE);
  assert.equal(cert.resolvedVariables['{{VolunteerName}}'], 'Meghana Maddi');
});

test('buildCertificateContent renders Individual Volunteer Certificate with certified hours', () => {
  const cert = buildCertificateContent({
    templateId: 'individual_hours',
    volunteerName: 'Niam Savaliya',
    hours: 50,
    dateIssued: 'November 29, 2026',
  });

  assert.equal(cert.leadIn, 'Proudly Presented To:');
  assert.equal(cert.primaryRecipient, 'Niam Savaliya');
  assert.equal(
    cert.bodyText,
    'For outstanding dedication and certified service contributing a total of 50 hours to our healthcare mission.'
  );
  assert.equal(cert.resolvedVariables['{{Hours}}'], '50');
  assert.equal(cert.signatureLine, 'Pari Desai | | President & Founder');
});

test('buildCertificateContent renders Official Chapter Recognition with ChapterName and LeaderName', () => {
  const cert = buildCertificateContent({
    templateId: 'chapter_welcome',
    chapterName: 'Apex North Carolina Chapter',
    leaderName: 'Gaurav Talanki Girish',
    dateIssued: 'November 29, 2026',
  });

  assert.equal(cert.badgeTitle, 'Official Chapter Recognition');
  assert.equal(cert.leadIn, 'This chapter is granted to');
  assert.equal(cert.primaryRecipient, 'Apex North Carolina Chapter');
  assert.equal(
    cert.leaderEyebrow,
    'Under the leadership of Founder & Chapter President:'
  );
  assert.equal(cert.leaderName, 'Gaurav Talanki Girish');
  assert.ok(
    cert.bodyText.includes(
      'To promote cardiovascular wellness, community service, and health education in their region.'
    )
  );
});

test('buildCertificateContent renders Chapter Milestone Certificate with collective hours', () => {
  const cert = buildCertificateContent({
    templateId: 'chapter_milestone',
    chapterName: 'Apex North Carolina Chapter',
    leaderName: 'Gaurav Talanki Girish',
    hours: 100,
    dateIssued: 'November 29, 2026',
  });

  assert.equal(cert.leadIn, 'Formally Awarded To The:');
  assert.equal(cert.primaryRecipient, 'Apex North Carolina Chapter');
  assert.equal(
    cert.bodyText,
    'Led by Chapter President Gaurav Talanki Girish, for passing the historic milestone of 100 collective hours.'
  );
});

test('formatCertificateHours and buildCertificatePrintableHtml escape values safely', () => {
  assert.equal(formatCertificateHours(12.5), '12.5');
  assert.equal(formatCertificateHours(12.0), '12');
  assert.equal(formatCertificateHours('25.0'), '25');

  const cert = buildCertificateContent({
    templateId: 'volunteer_welcome',
    volunteerName: 'Alice <Test>',
    dateIssued: 'November 29, 2026',
  });
  const html = buildCertificatePrintableHtml(cert);
  assert.ok(html.includes('Alice &lt;Test&gt;'));
  assert.ok(!html.includes('Alice <Test>'));
  assert.ok(html.includes('Pari Desai | | President &amp; Founder'));
  assert.ok(html.includes('#4E2E1D'));
  assert.ok(html.includes('#FBF4E8'));
});

test('detectNewlyReachedGoalOrMilestones triggers on service goal and milestone crossings only when newly reached', () => {
  // Crossing personal goal (e.g. 20h goal)
  const hitGoal = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: 18,
    nextVerifiedHours: 20,
    goalHours: 20,
  });
  assert.equal(hitGoal.shouldIssueIndividualCertificate, true);
  assert.equal(hitGoal.newlyReachedGoal, true);
  assert.equal(hitGoal.reason, 'goal_reached');
  assert.deepEqual(hitGoal.reachedMilestones, []);

  // Already past goal -> does not re-trigger on routine hours
  const alreadyPastGoal = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: 22,
    nextVerifiedHours: 24,
    goalHours: 20,
  });
  assert.equal(alreadyPastGoal.shouldIssueIndividualCertificate, false);
  assert.equal(alreadyPastGoal.reason, null);

  // Crossing both goal (50) and 50h milestone
  const hitBoth = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: 48,
    nextVerifiedHours: 51,
    goalHours: 50,
  });
  assert.equal(hitBoth.shouldIssueIndividualCertificate, true);
  assert.equal(hitBoth.newlyReachedGoal, true);
  assert.deepEqual(hitBoth.reachedMilestones, [50]);
  assert.equal(hitBoth.reason, 'goal_and_milestone_reached');
  assert.equal(hitBoth.awardedHoursDisplay, 51);

  // Reaching 100h milestone after goal (40h) was already completed
  const hitMilestoneOnly = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: 98,
    nextVerifiedHours: 100,
    goalHours: 40,
  });
  assert.equal(hitMilestoneOnly.shouldIssueIndividualCertificate, true);
  assert.equal(hitMilestoneOnly.newlyReachedGoal, false);
  assert.deepEqual(hitMilestoneOnly.reachedMilestones, [100]);
  assert.equal(hitMilestoneOnly.reason, 'milestone_reached');
});

test('buildCertificateEmailPayload formats email subject, body, and HTML attachment', () => {
  const cert = buildCertificateContent({
    templateId: 'individual_hours',
    volunteerName: 'Maya Patel',
    hours: 40,
    dateIssued: 'November 30, 2026',
  });
  const payload = buildCertificateEmailPayload(cert, {
    triggerNote: 'Congratulations on reaching your 40-hour service goal!',
  });

  assert.equal(
    payload.subject,
    '[Official Certificate] Individual Volunteer Certificate — Maya Patel'
  );
  assert.ok(payload.html.includes('Maya Patel'));
  assert.ok(payload.html.includes('40 hours to our healthcare mission'));
  assert.ok(payload.text.includes('Congratulations on reaching your 40-hour service goal!'));
  assert.equal(payload.attachment.filename, 'ahu_volunteer_certificate_maya_patel_40h.html');
  assert.equal(payload.attachment.contentType, 'text/html');
  assert.ok(payload.attachment.content.includes('Proudly Presented To:'));
});

