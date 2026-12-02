import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import {
  canAccessExecutiveAdmin,
  canAccessFunFactPortal,
  canAccessResearchPublishingPortal,
  canManageEventAttendance,
  canReviewSubmissionCategory,
  canReviewSuggestionCategory,
  getNotificationRecipientsForSubmission,
  getNotificationRecipientsForSuggestion,
  resolveOfficerRole,
} from '../src/utils/rbac.ts';
import { issueActionToken, resetServerStoreForTests } from '../server/store.ts';
import { createAppServer } from '../server.ts';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ahu-upgrade-test-'));
process.env.AHU_STORE_PATH = path.join(tmpDir, 'ahu-state.json');
process.env.SESSION_SECRET = 'test-session-secret-0123456789abcdef';

test.after(() => {
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup failure
  }
});

test('RBAC role resolution and portal permissions enforce exact officer boundaries', () => {
  assert.equal(resolveOfficerRole('pari.desaii18@gmail.com'), 'executive_admin');
  assert.equal(resolveOfficerRole('rithvik.shabari09@gmail.com'), 'executive_admin');
  assert.equal(resolveOfficerRole('nikhilvallurupalli@gmail.com'), 'research_publisher');
  assert.equal(resolveOfficerRole('viniha1.sutariya@gmail.com'), 'volunteer_coordinator');
  assert.equal(resolveOfficerRole('vini.sutariya@student.allenisd.org'), 'volunteer_coordinator');
  assert.equal(resolveOfficerRole('yuvrajkharadi10@gmail.com'), 'volunteer_coordinator');
  assert.equal(resolveOfficerRole('random.member@example.com'), 'member');

  // Nikhil: Research & Publishing + Fun Facts ONLY
  assert.equal(canAccessResearchPublishingPortal('research_publisher'), true);
  assert.equal(canAccessFunFactPortal('research_publisher'), true);
  assert.equal(canManageEventAttendance('research_publisher'), false);
  assert.equal(canAccessExecutiveAdmin('research_publisher'), false);
  assert.equal(canReviewSubmissionCategory('research_publisher', 'Short Research Article'), true);
  assert.equal(canReviewSubmissionCategory('research_publisher', 'Digital Graphic Design'), false);
  assert.equal(canReviewSuggestionCategory('research_publisher', 'Research-Backed Fun Fact'), true);
  assert.equal(canReviewSuggestionCategory('research_publisher', 'Community Event Idea'), false);

  // Yuvi & Vini: General Volunteer Hours, Suggestions, Event Attendance ONLY
  assert.equal(canAccessResearchPublishingPortal('volunteer_coordinator'), false);
  assert.equal(canAccessFunFactPortal('volunteer_coordinator'), false);
  assert.equal(canManageEventAttendance('volunteer_coordinator'), true);
  assert.equal(canAccessExecutiveAdmin('volunteer_coordinator'), false);
  assert.equal(canReviewSubmissionCategory('volunteer_coordinator', 'Digital Graphic Design'), true);
  assert.equal(canReviewSubmissionCategory('volunteer_coordinator', 'Long Research Essay'), false);

  // Notification routing labels & recipients
  const researchRoute = getNotificationRecipientsForSubmission('Long Research Essay');
  assert.deepEqual(researchRoute.emails, ['nikhilvallurupalli@gmail.com']);
  assert.equal(researchRoute.actionApproveLabel, 'Grant Hours');
  assert.equal(researchRoute.actionDenyLabel, 'Deny Hours');

  const volunteerRoute = getNotificationRecipientsForSubmission('Digital Graphic Design');
  assert.ok(volunteerRoute.emails.includes('viniha1.sutariya@gmail.com'));
  assert.ok(volunteerRoute.emails.includes('yuvrajkharadi10@gmail.com'));
  assert.equal(volunteerRoute.actionApproveLabel, 'Approve Hours');
  assert.equal(volunteerRoute.actionDenyLabel, 'Deny Request');

  const eventSuggestionRecipients = getNotificationRecipientsForSuggestion('Community Event Idea');
  assert.ok(eventSuggestionRecipients.includes('viniha1.sutariya@gmail.com'));
  assert.ok(eventSuggestionRecipients.includes('yuvrajkharadi10@gmail.com'));
  assert.ok(!eventSuggestionRecipients.includes('nikhilvallurupalli@gmail.com'));

  const funFactRecipients = getNotificationRecipientsForSuggestion('Research-Backed Fun Fact');
  assert.ok(funFactRecipients.includes('nikhilvallurupalli@gmail.com'));
  assert.ok(funFactRecipients.includes('viniha1.sutariya@gmail.com'));
});

test('Full end-to-end API suite: auth activation, RBAC submissions, 1-click links, events RSVP, arcade leaderboard, and anonymous retention analytics', async () => {
  resetServerStoreForTests();
  const app = await createAppServer();
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
    s.once('error', reject);
  });
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  async function api(
    urlPath: string,
    options: { method?: string; token?: string; body?: unknown } = {}
  ) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method: options.method || 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
      },
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await res.text();
    let json: Record<string, unknown> | null = null;
    try {
      json = JSON.parse(text) as Record<string, unknown>;
    } catch {
      json = null;
    }
    return { status: res.status, json, text };
  }

  try {
    // 1. Pre-registered existing member ("Aashni Reddy") can activate Email+Password login directly without Google Sign-In
    const preRegCheck = await api('/api/auth/check-roster?email=alexandra_dunlap@icloud.com');
    assert.equal(preRegCheck.status, 200);
    assert.equal(preRegCheck.json?.isPreRegisteredMember, true);

    const activateMember = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'alexandra_dunlap@icloud.com',
        password: 'HeartMemberPassword123',
      },
    });
    assert.equal(activateMember.status, 200);
    const memberUser = activateMember.json?.user as { displayName: string; role: string; preRegistered: boolean };
    const memberToken = String(activateMember.json?.sessionToken || '');
    assert.equal(memberUser.role, 'member');
    assert.equal(memberUser.preRegistered, true);
    assert.ok(memberUser.displayName.length > 0);
    assert.ok(memberToken.length > 10);

    // Existing member signs back in with Email + Password
    const loginMember = await api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'alexandra_dunlap@icloud.com',
        password: 'HeartMemberPassword123',
      },
    });
    assert.equal(loginMember.status, 200);

    // 2. Submitting Sign Up form with the same matching password signs in cleanly instead of erroring; wrong password fails
    const repeatSamePass = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'alexandra_dunlap@icloud.com',
        password: 'HeartMemberPassword123',
      },
    });
    assert.equal(repeatSamePass.status, 200);

    const repeatWrongPass = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'alexandra_dunlap@icloud.com',
        password: 'WrongPassword999',
      },
    });
    assert.equal(repeatWrongPass.status, 409);

    // Non-pre-registered Google-era email with no password yet receives needsActivation on /login and activates via /register
    const legacyLoginCheck = await api('/api/auth/login', {
      method: 'POST',
      body: {
        email: 'legacy.google.member@example.com',
        password: 'short6',
      },
    });
    assert.equal(legacyLoginCheck.status, 404);
    assert.equal(legacyLoginCheck.json?.needsActivation, true);

    const legacyActivate = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'legacy.google.member@example.com',
        displayName: 'Legacy Google Member',
        password: 'short6',
      },
    });
    assert.equal(legacyActivate.status, 200);

    // 3. Officers (Rithvik, Pari, Nikhil, Vini, Yuvi) ALL sign up directly with NO invite code required
    const rithvikReg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'rithvik.shabari09@gmail.com',
        password: 'RithvikExecPassword123',
      },
    });
    assert.equal(rithvikReg.status, 200);
    const rithvikToken = String(rithvikReg.json?.sessionToken || '');
    assert.equal((rithvikReg.json?.user as { role: string }).role, 'executive_admin');

    const pariReg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'pari.desaii18@gmail.com',
        password: 'PariExecPassword123',
      },
    });
    assert.equal(pariReg.status, 200);
    assert.equal((pariReg.json?.user as { role: string }).role, 'executive_admin');

    const nikhilReg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'nikhilvallurupalli@gmail.com',
        password: 'NikhilStrongPassword123',
      },
    });
    assert.equal(nikhilReg.status, 200);
    const nikhilToken = String(nikhilReg.json?.sessionToken || '');
    assert.equal((nikhilReg.json?.user as { role: string }).role, 'research_publisher');

    const viniReg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'vini.sutariya@student.allenisd.org',
        password: 'ViniCoordPassword123',
      },
    });
    assert.equal(viniReg.status, 200);
    const viniToken = String(viniReg.json?.sessionToken || '');
    assert.equal((viniReg.json?.user as { role: string }).role, 'volunteer_coordinator');

    const yuviReg = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'yuvrajkharadi10@gmail.com',
        password: 'YuviCoordPassword123',
      },
    });
    assert.equal(yuviReg.status, 200);
    assert.equal((yuviReg.json?.user as { role: string }).role, 'volunteer_coordinator');

    // 4. Create Competition Event & Social Event; test Social Event RSVP + one-click Confirm Attendance
    const compCreate = await api('/api/events', {
      method: 'POST',
      token: viniToken,
      body: {
        title: 'Spring Cardiovascular Essay Competition',
        description: 'Open to youth researchers across all chapters.',
        location: 'Online Submission',
        eventDateTime: '2027-05-15T18:00:00Z',
        status: 'scheduled',
        eventType: 'Competition',
      },
    });
    assert.equal(compCreate.status, 200);
    const compEvent = compCreate.json?.event as { id: string; title: string; eventType: string };
    assert.equal(compEvent.eventType, 'Competition');

    const socialCreate = await api('/api/events', {
      method: 'POST',
      token: viniToken,
      body: {
        title: 'Heart-Healthy Cooking Social',
        description: 'Casual virtual cooking night.',
        location: 'Zoom Community Room',
        eventDateTime: '2027-06-01T19:00:00Z',
        status: 'scheduled',
        eventType: 'Social Event',
      },
    });
    assert.equal(socialCreate.status, 200);
    const socialEvent = socialCreate.json?.event as { id: string; title: string };

    const rsvpRes = await api('/api/events/rsvp', {
      method: 'POST',
      body: {
        eventId: socialEvent.id,
        eventTitle: socialEvent.title,
        eventType: 'Social Event',
        memberName: 'Aashni Reddy',
        memberEmail: 'alexandra_dunlap@icloud.com',
      },
    });
    assert.equal(rsvpRes.status, 200);
    const rsvp = rsvpRes.json?.rsvp as { id: string; status: string };
    assert.equal(rsvp.status, 'pending_confirmation');

    const rsvpToken = issueActionToken({
      kind: 'rsvp_confirm',
      eventId: socialEvent.id,
      rsvpId: rsvp.id,
      email: 'alexandra_dunlap@icloud.com',
    });
    const confirmRsvp = await api(`/api/events/confirm-rsvp?token=${encodeURIComponent(rsvpToken)}`);
    assert.equal(confirmRsvp.status, 200);
    assert.ok(confirmRsvp.text.includes('Attendance Confirmed'));

    // Verify attendance status is now 'confirmed' inside Officer Portal dashboard data for Vini
    const viniDashAfterRsvp = await api('/api/officer/dashboard-data', { token: viniToken });
    assert.equal(viniDashAfterRsvp.status, 200);
    const rsvpsList = viniDashAfterRsvp.json?.eventRsvps as Array<{ id: string; status: string }>;
    assert.equal(rsvpsList.find((r) => r.id === rsvp.id)?.status, 'confirmed');

    // 5. Member submits Research essay (for Competition) & incomplete Volunteer submission (AI deterministic flags)
    const researchSubRes = await api('/api/review-submission', {
      method: 'POST',
      token: memberToken,
      body: {
        opportunityTitle: 'Hypertension Screening Access in Rural Clinics',
        category: 'Short Research Article',
        claimedHours: 2,
        submissionText:
          'Rural primary care clinics face disproportionate hypertension disparities according to the American Heart Association (AHA) and CDC surveillance datasets. '.repeat(
            12
          ),
        competitionEventId: compEvent.id,
        competitionTitle: compEvent.title,
        publicationConsent: 'full_name',
        copyrightTermsAccepted: true,
      },
    });
    assert.equal(researchSubRes.status, 200);
    const researchSub = researchSubRes.json?.submission as {
      id: string;
      status: string;
      competitionTitle?: string;
      publicationConsent?: string;
    };
    assert.equal(researchSub.status, 'pending');
    assert.equal(researchSub.competitionTitle, compEvent.title);
    assert.equal(researchSub.publicationConsent, 'full_name');

    // Incomplete Graphic submission should trigger automated flags & suggested denial reasons
    const flaggedGraphicRes = await api('/api/review-submission', {
      method: 'POST',
      token: memberToken,
      body: {
        opportunityTitle: 'Stroke Poster',
        category: 'Digital Graphic Design',
        claimedHours: 1,
        submissionText: 'Quick draft',
      },
    });
    assert.equal(flaggedGraphicRes.status, 200);
    const flaggedGraphic = flaggedGraphicRes.json?.submission as {
      id: string;
      meritsVolunteerHours?: boolean;
      automatedFlags?: string[];
      suggestedDenialReasons?: string[];
    };
    assert.equal(flaggedGraphic.meritsVolunteerHours, false);
    assert.ok((flaggedGraphic.automatedFlags || []).length > 0);
    assert.ok((flaggedGraphic.suggestedDenialReasons || []).length > 0);

    // 6. Officer RBAC isolation checks:
    // Vini CANNOT approve Nikhil's Research submission
    const viniBlockedOnResearch = await api('/api/officer/review-decision', {
      method: 'POST',
      token: viniToken,
      body: { submissionId: researchSub.id, decision: 'verified' },
    });
    assert.equal(viniBlockedOnResearch.status, 403);

    // Nikhil CANNOT approve Vini's Digital Graphic Design submission
    const nikhilBlockedOnGraphic = await api('/api/officer/review-decision', {
      method: 'POST',
      token: nikhilToken,
      body: { submissionId: flaggedGraphic.id, decision: 'verified' },
    });
    assert.equal(nikhilBlockedOnGraphic.status, 403);

    // Nikhil CAN approve Research submission & publish it to Slide Archive & promote Fun Fact
    const nikhilApproveResearch = await api('/api/officer/review-decision', {
      method: 'POST',
      token: nikhilToken,
      body: { submissionId: researchSub.id, decision: 'verified', reason: 'Well-cited AHA research.' },
    });
    assert.equal(nikhilApproveResearch.status, 200);
    assert.equal(
      (nikhilApproveResearch.json?.submission as { reviewedByOfficerName?: string }).reviewedByOfficerName,
      'Nikhil Vallurupalli'
    );

    const pubRes = await api('/api/officer/publish-work', {
      method: 'POST',
      token: nikhilToken,
      body: { submissionId: researchSub.id },
    });
    assert.equal(pubRes.status, 200);
    assert.equal((pubRes.json?.work as { publicationConsent?: string }).publicationConsent, 'full_name');

    const factRes = await api('/api/officer/fun-facts/promote', {
      method: 'POST',
      token: nikhilToken,
      body: {
        fact: 'Walking briskly for 30 minutes a day lowers resting systolic blood pressure over time.',
        sourceCitation: 'American Heart Association (2025)',
        category: 'Daily Prevention',
      },
    });
    assert.equal(factRes.status, 200);

    // One-click email denial token by Vini for the flagged graphic
    const denyGraphicToken = issueActionToken({
      kind: 'review_decision',
      submissionId: flaggedGraphic.id,
      decision: 'denied',
      recipientEmail: 'vini.sutariya@student.allenisd.org',
    });
    const oneClickDenyRes = await api(
      `/api/review/email-action?token=${encodeURIComponent(denyGraphicToken)}`
    );
    assert.equal(oneClickDenyRes.status, 200);
    assert.ok(oneClickDenyRes.text.includes('Vini Sutariya'));

    // 7. Games Leaderboard lightweight name-only score tracking
    const score1 = await api('/api/games/scores', {
      method: 'POST',
      body: { playerName: 'PinkGamer', gameId: 'block_stacker', score: 420 },
    });
    assert.equal(score1.status, 200);
    assert.equal(score1.json?.isPersonalBest, true);

    const scoreList = await api('/api/games/scores?gameId=block_stacker');
    assert.equal(scoreList.status, 200);
    const board = scoreList.json?.scores as Array<{ playerName: string; score: number }>;
    assert.equal(board[0].playerName, 'PinkGamer');
    assert.equal(board[0].score, 420);

    // 8. Non-signed-in visitor retention analytics & Executive Biweekly Report (Rithvik & Pari only)
    const anonVisit1 = await api('/api/analytics/visit', {
      method: 'POST',
      body: { visitorId: 'anon_browser_abc123', signedIn: false },
    });
    assert.equal(anonVisit1.status, 200);

    const anonVisit2 = await api('/api/analytics/visit', {
      method: 'POST',
      body: { visitorId: 'anon_browser_abc123', signedIn: false },
    });
    assert.equal(anonVisit2.status, 200);

    const anonVisit3 = await api('/api/analytics/visit', {
      method: 'POST',
      body: { visitorId: 'anon_browser_one_timer', signedIn: false },
    });
    assert.equal(anonVisit3.status, 200);

    // Non-exec officers blocked from Executive Analytics & Biweekly Reports
    const nikhilBlockedAnalytics = await api('/api/analytics/summary', { token: nikhilToken });
    assert.equal(nikhilBlockedAnalytics.status, 403);

    const rithvikAnalytics = await api('/api/analytics/summary', { token: rithvikToken });
    assert.equal(rithvikAnalytics.status, 200);
    const analytics = rithvikAnalytics.json?.analytics as {
      totalPageViews: number;
      anonymousUniqueVisitors: number;
      returningAnonymousVisitors: number;
      anonymousReturnRatePercent: number;
    };
    assert.equal(analytics.totalPageViews, 3);
    assert.equal(analytics.anonymousUniqueVisitors, 2);
    assert.equal(analytics.returningAnonymousVisitors, 1);
    assert.equal(analytics.anonymousReturnRatePercent, 50);

    const biweeklyReportRes = await api('/api/reports/biweekly', { token: rithvikToken });
    assert.equal(biweeklyReportRes.status, 200);
    const report = biweeklyReportRes.json?.report as {
      recipients: string[];
      htmlBody: string;
      metrics: { auditActionsCount: number; confirmedAttendanceCount: number };
    };
    assert.ok(report.recipients.includes('rithvik.shabari09@gmail.com'));
    assert.ok(report.recipients.includes('pari.desaii18@gmail.com'));
    assert.ok(report.htmlBody.includes('Guest Retention'));
    assert.ok(report.metrics.auditActionsCount >= 4);
    assert.equal(report.metrics.confirmedAttendanceCount, 1);
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
