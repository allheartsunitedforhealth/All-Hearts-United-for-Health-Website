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
import { makeMemberJoinId } from '../src/utils/cardioDomain.ts';
import { getVisibleTocSections } from '../src/components/PageTableOfContents.tsx';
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

    const sudokuScore = await api('/api/games/scores', {
      method: 'POST',
      body: { playerName: 'SudokuHeart', gameId: 'pink_sudoku', score: 340 },
    });
    assert.equal(sudokuScore.status, 200);
    assert.equal(sudokuScore.json?.isPersonalBest, true);

    const scoreList = await api('/api/games/scores?gameId=block_stacker');
    assert.equal(scoreList.status, 200);
    const board = scoreList.json?.scores as Array<{ playerName: string; score: number }>;
    assert.equal(board[0].playerName, 'PinkGamer');
    assert.equal(board[0].score, 420);

    const sudokuList = await api('/api/games/scores?gameId=pink_sudoku');
    assert.equal(sudokuList.status, 200);
    const sudokuBoard = sudokuList.json?.scores as Array<{ playerName: string; score: number }>;
    assert.equal(sudokuBoard[0].playerName, 'SudokuHeart');
    assert.equal(sudokuBoard[0].score, 340);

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
      last14DaysPageViews: number;
      anonymousUniqueVisitors: number;
      returningAnonymousVisitors: number;
      lifetimeReturnRatePercent: number;
      anonymousReturnRatePercent: number;
      averageVisitsPerVisitor: number;
      totalDaysTracked: number;
      monthlyTrend: Array<{ month: string; views: number; uniqueVisitors: number }>;
    };
    assert.equal(analytics.totalPageViews, 3);
    assert.equal(analytics.last14DaysPageViews, 3);
    assert.equal(analytics.anonymousUniqueVisitors, 2);
    assert.equal(analytics.returningAnonymousVisitors, 1);
    assert.equal(analytics.lifetimeReturnRatePercent, 50);
    assert.equal(analytics.anonymousReturnRatePercent, 50);
    assert.equal(analytics.averageVisitsPerVisitor, 1.5);
    assert.equal(analytics.totalDaysTracked, 1);
    assert.ok(analytics.monthlyTrend.length >= 1);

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

    // 9. Verify EVERY Spreadsheet Tab 3 email is pre-seeded + Volunteer Signup auto-creates account + set-password & profile persistence work
    const nikhilBlockedAccounts = await api('/api/admin/member-accounts', { token: nikhilToken });
    assert.equal(nikhilBlockedAccounts.status, 403);

    const adminAccountsBefore = await api('/api/admin/member-accounts', { token: rithvikToken });
    assert.equal(adminAccountsBefore.status, 200);
    const summaryBefore = adminAccountsBefore.json?.summary as {
      totalAccounts: number;
      tab3SeededCount: number;
      missingTab3EmailsCount: number;
    };
    assert.ok(summaryBefore.tab3SeededCount >= 85);
    assert.equal(summaryBefore.missingTab3EmailsCount, 0);

    // Submitting Volunteer & Research Sign-ups creates an account record automatically
    const notifySignup = await api('/api/notify', {
      method: 'POST',
      body: {
        channel: 'Volunteer & Research Sign-ups',
        subject: 'New signup',
        senderName: 'Jordan Taylor',
        senderEmail: 'jordan.taylor.new@example.com',
        summary: 'Joined Outreach track',
        fields: { location: 'Plano, TX, United States', selectedActivities: 'Outreach' },
      },
    });
    assert.equal(notifySignup.status, 200);

    // Returning Tab 3 member without password can use /api/auth/set-password directly
    const tab3SetPass = await api('/api/auth/set-password', {
      method: 'POST',
      body: {
        email: 'ishaxshah10@gmail.com',
        password: 'IshaNewPassword123',
      },
    });
    assert.equal(tab3SetPass.status, 200);
    const ishaToken = String(tab3SetPass.json?.sessionToken || '');
    assert.ok(ishaToken.length > 10);

    // Profile persistence works for Email+Password accounts
    const saveProfileRes = await api('/api/member/profile', {
      method: 'POST',
      token: ishaToken,
      body: {
        track: 'Cardio Research',
        goalHours: 65,
        location: 'Frisco, TX, United States',
      },
    });
    assert.equal(saveProfileRes.status, 200);
    const getProfileRes = await api('/api/member/profile', { token: ishaToken });
    assert.equal(getProfileRes.status, 200);
    const loadedProfile = getProfileRes.json?.profile as {
      track: string;
      goalHours: number;
      location: string;
      createdAt?: string;
    };
    assert.equal(loadedProfile.track, 'Cardio Research');
    assert.equal(loadedProfile.goalHours, 65);
    assert.ok(loadedProfile.location.includes('Frisco'));
    assert.ok(Boolean(loadedProfile.createdAt));

    // Executive Admin live Sign-In Diagnostic & Self-Test
    const selfTestRes = await api('/api/admin/check-signin', {
      method: 'POST',
      token: rithvikToken,
      body: { action: 'run_self_test' },
    });
    assert.equal(selfTestRes.status, 200);
    const selfTestResult = selfTestRes.json?.result as {
      selfTestSteps?: Array<{ passed: boolean }>;
    };
    assert.ok((selfTestResult.selfTestSteps || []).length >= 3);
    assert.ok((selfTestResult.selfTestSteps || []).every((s) => s.passed));

    const inspectSignupAcc = await api('/api/admin/check-signin', {
      method: 'POST',
      token: rithvikToken,
      body: { action: 'inspect', email: 'jordan.taylor.new@example.com' },
    });
    assert.equal(inspectSignupAcc.status, 200);
    const inspectedResult = inspectSignupAcc.json?.result as {
      accountExists?: boolean;
      account?: { email?: string };
    };
    assert.equal(inspectedResult.accountExists, true);
    assert.equal(inspectedResult.account?.email, 'jordan.taylor.new@example.com');

    // Non-exec officers are blocked from /api/admin/sync-member-join
    const nikhilBlockedSync = await api('/api/admin/sync-member-join', {
      method: 'POST',
      token: nikhilToken,
      body: { email: 'diakpatel@icloud.com', joinedDate: '2026-12-09' },
    });
    assert.equal(nikhilBlockedSync.status, 403);

    // Executive Admin syncs member with explicit join date & location -> appears in New Members + Member Accounts
    const manualSyncRes = await api('/api/admin/sync-member-join', {
      method: 'POST',
      token: rithvikToken,
      body: {
        email: 'diakpatel@icloud.com',
        displayName: 'Dia Patel',
        location: 'Dallas, TX, United States',
        joinedDate: '2026-12-09',
      },
    });
    assert.equal(manualSyncRes.status, 200);
    const syncedEntry = manualSyncRes.json?.member as {
      email: string;
      displayName: string;
      createdAtIso?: string;
    };
    assert.equal(syncedEntry.email, 'diakpatel@icloud.com');
    assert.equal(syncedEntry.displayName, 'Dia Patel');
    assert.ok((syncedEntry.createdAtIso || '').startsWith('2026-12-09'));

    // Batch cloud-to-server backfill picks earliest join date & ignores duplicates cleanly
    const batchSyncRes = await api('/api/admin/sync-member-join', {
      method: 'POST',
      token: rithvikToken,
      body: {
        members: [
          {
            email: 'diakpatel@icloud.com',
            joinedAtIso: '2026-12-08T10:00:00.000Z',
          },
          {
            email: 'cloud.synced.member@example.org',
            displayName: 'Cloud Member',
            location: 'Austin, TX, United States',
            joinedAtIso: '2026-12-07T09:30:00.000Z',
            signupSource: 'google',
          },
        ],
      },
    });
    assert.equal(batchSyncRes.status, 200);
    assert.equal(batchSyncRes.json?.syncedCount, 2);

    // Executive Dashboard exposes New Members & Dates Joined across both direct & synced paths
    const rithvikDash = await api('/api/officer/dashboard-data', { token: rithvikToken });
    assert.equal(rithvikDash.status, 200);
    const newMembersJoined = rithvikDash.json?.newMembersJoined as Array<{
      email: string;
      createdAtIso?: string;
      signupSource: string;
    }>;
    assert.ok(Array.isArray(newMembersJoined));
    const jordanRow = newMembersJoined.find((m) => m.email === 'jordan.taylor.new@example.com');
    assert.ok(jordanRow);
    assert.ok(Boolean(jordanRow.createdAtIso));
    assert.equal(jordanRow.signupSource, 'volunteer_signup');

    const diaRow = newMembersJoined.find((m) => m.email === 'diakpatel@icloud.com');
    assert.ok(diaRow);
    assert.ok((diaRow.createdAtIso || '').startsWith('2026-12-08'));

    const cloudRow = newMembersJoined.find((m) => m.email === 'cloud.synced.member@example.org');
    assert.ok(cloudRow);
    assert.ok((cloudRow.createdAtIso || '').startsWith('2026-12-07'));
    assert.equal(cloudRow.signupSource, 'google');

    // Synced member re-signing up activates password cleanly without duplicate or losing join date
    const diaReSignup = await api('/api/auth/register', {
      method: 'POST',
      body: {
        email: 'diakpatel@icloud.com',
        password: 'DiaHeartPassword123',
        displayName: 'Dia Patel',
      },
    });
    assert.equal(diaReSignup.status, 200);
    assert.equal((diaReSignup.json?.user as { email: string }).email, 'diakpatel@icloud.com');
    const rithvikDashAfter = await api('/api/officer/dashboard-data', { token: rithvikToken });
    const diaMatches = ((rithvikDashAfter.json?.newMembersJoined as Array<{ email: string; createdAtIso?: string }>) || [])
      .filter((m) => m.email === 'diakpatel@icloud.com');
    assert.equal(diaMatches.length, 1);
    assert.ok((diaMatches[0]?.createdAtIso || '').startsWith('2026-12-08'));

    // Executive Admin signed in via Email + Password can dispatch Monthly Member Report cleanly
    const monthlyReportRes = await api('/api/monthly-report', {
      method: 'POST',
      token: rithvikToken,
      body: {
        monthKey: '2026-12',
        monthLabel: 'December 2026',
        subject: '[Monthly Report] December 2026',
        htmlBody: '<p>Monthly summary</p>',
        plainTextBody: 'Monthly summary',
      },
    });
    assert.equal(monthlyReportRes.status, 200);
    assert.equal(monthlyReportRes.json?.ok, true);

    // Non-Executive officer cannot edit user records via /api/admin/update-user
    const nikhilEditBlocked = await api('/api/admin/update-user', {
      method: 'POST',
      token: nikhilToken,
      body: {
        originalEmail: 'diakpatel@icloud.com',
        displayName: 'Unauthorized Edit',
      },
    });
    assert.equal(nikhilEditBlocked.status, 403);

    // Executive Admin edits member name, location, join date, track, goalHours, and email
    const execEditRes = await api('/api/admin/update-user', {
      method: 'POST',
      token: rithvikToken,
      body: {
        originalEmail: 'diakpatel@icloud.com',
        email: 'dia.patel.updated@icloud.com',
        displayName: 'Dia K. Patel',
        location: 'Frisco, TX, United States',
        joinedDate: '2026-12-06',
        track: 'Cardio Research',
        goalHours: 65,
      },
    });
    assert.equal(execEditRes.status, 200);
    assert.equal(execEditRes.json?.ok, true);
    const editedMember = execEditRes.json?.member as {
      displayName: string;
      email: string;
      location: string;
      createdAtIso?: string;
      track?: string;
      goalHours?: number;
      adminEditedAtIso?: string;
    };
    assert.equal(editedMember.displayName, 'Dia K. Patel');
    assert.equal(editedMember.email, 'dia.patel.updated@icloud.com');
    assert.equal(editedMember.location, 'Frisco, TX, USA');
    assert.ok((editedMember.createdAtIso || '').startsWith('2026-12-06'));
    assert.equal(editedMember.track, 'Cardio Research');
    assert.equal(editedMember.goalHours, 65);
    assert.ok(Boolean(editedMember.adminEditedAtIso));

    // Reject duplicate email conflict when editing another user to an existing email
    const conflictEditRes = await api('/api/admin/update-user', {
      method: 'POST',
      token: rithvikToken,
      body: {
        originalEmail: 'cloud.synced.member@example.org',
        email: 'dia.patel.updated@icloud.com',
        displayName: 'Cloud Member',
      },
    });
    assert.equal(conflictEditRes.status, 409);

    // Edited details propagate to New Members list, Member Accounts list, and Audit Logs
    const dashAfterEdit = await api('/api/officer/dashboard-data', { token: rithvikToken });
    assert.equal(dashAfterEdit.status, 200);
    const editedNewMember = (
      (dashAfterEdit.json?.newMembersJoined as Array<{
        displayName: string;
        email: string;
        location: string;
        createdAtIso?: string;
        track?: string;
        goalHours?: number;
      }>) || []
    ).find((m) => m.email === 'dia.patel.updated@icloud.com');
    assert.ok(editedNewMember);
    assert.equal(editedNewMember.displayName, 'Dia K. Patel');
    assert.equal(editedNewMember.location, 'Frisco, TX, USA');
    assert.ok((editedNewMember.createdAtIso || '').startsWith('2026-12-06'));
    assert.equal(editedNewMember.track, 'Cardio Research');
    assert.equal(editedNewMember.goalHours, 65);

    const auditLogs = (dashAfterEdit.json?.auditLogs as Array<{ action: string; targetTitle: string }>) || [];
    assert.ok(
      auditLogs.some(
        (log) => log.action === 'updated_user_record' && log.targetTitle.includes('Dia K. Patel')
      )
    );

    const accountsAfterEdit = await api('/api/admin/member-accounts?q=dia.patel.updated', {
      token: rithvikToken,
    });
    assert.equal(accountsAfterEdit.status, 200);
    const matchedAccounts = (accountsAfterEdit.json?.accounts as Array<{
      displayName: string;
      email: string;
      altEmails?: string[];
      location: string;
      goalHours?: number;
    }>) || [];
    assert.equal(matchedAccounts.length, 1);
    assert.equal(matchedAccounts[0].displayName, 'Dia K. Patel');
    assert.ok((matchedAccounts[0].altEmails || []).includes('diakpatel@icloud.com'));

    // Executive Admin can also edit a pre-registered Tab 3 member's display name and location
    const tab3Inspect = await api('/api/admin/member-accounts', { token: rithvikToken });
    const preRegAcc = ((tab3Inspect.json?.accounts as Array<{ email: string; preRegistered: boolean }>) || []).find(
      (a) => a.preRegistered && a.email.includes('@')
    );
    if (preRegAcc) {
      const tab3EditRes = await api('/api/admin/update-user', {
        method: 'POST',
        token: rithvikToken,
        body: {
          originalEmail: preRegAcc.email,
          email: preRegAcc.email,
          displayName: 'Tab Three Edited Name',
          location: 'Austin, TX, United States',
        },
      });
      assert.equal(tab3EditRes.status, 200);
      assert.equal((tab3EditRes.json?.member as { displayName: string }).displayName, 'Tab Three Edited Name');
      assert.equal(
        (tab3EditRes.json?.member as { location: string }).location,
        'Austin, TX, USA'
      );
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('makeMemberJoinId produces deterministic non-PII IDs and TOC hides Officer Portal from public', () => {
  const idA = makeMemberJoinId('Friend.Member@gmail.com');
  const idB = makeMemberJoinId('  friend.member@gmail.com  ');
  const idC = makeMemberJoinId('another.person@example.org');
  assert.match(idA, /^join_[0-9a-f]{16}$/);
  assert.equal(idA, idB);
  assert.notEqual(idA, idC);
  assert.equal(idA.includes('@'), false);

  const publicSections = getVisibleTocSections(false);
  assert.equal(publicSections.some((s) => s.id === 'officer-portal'), false);
  const officerSections = getVisibleTocSections(true);
  assert.equal(officerSections.some((s) => s.id === 'officer-portal'), true);
});


