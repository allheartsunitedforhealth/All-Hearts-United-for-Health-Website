import type {
  HourCategory,
  SuggestionCategory,
} from '../types';
import {
  ACTIVITY_ALLOTMENTS,
  ADMIN_EMAIL,
  FOUNDER_NAME,
  ORG_FULL_NAME,
  SOCIAL_LINKS,
  buildPersonalizedDenialEmail,
  buildProjectApprovalEmail,
  formatEventCountdown,
} from './cardioDomain';
import {
  buildCertificateContent,
  buildCertificateEmailPayload,
  formatCertificateDate,
} from './certificates';

export function isActivityRemoteAnytime(category: HourCategory): boolean {
  return category !== 'Social Event Attendance';
}

export const REMOTE_ANYTIME_ACTIVITIES = ACTIVITY_ALLOTMENTS.filter((a) =>
  isActivityRemoteAnytime(a.category)
);

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface RenderedEmailOutput {
  recipient: string;
  cc?: string;
  subject: string;
  plainTextBody: string;
  htmlBody: string;
  resolvedVariables: Record<string, string>;
}

export interface BiweeklyEmailParams {
  memberName: string;
  recipientEmail: string;
  selectedActivities: HourCategory[];
  noPreference: boolean;
  customOpportunityHighlight?: string;
  cycleLabel?: string;
}

export function buildBiweeklyOpportunityEmail(
  params: BiweeklyEmailParams
): RenderedEmailOutput {
  const memberName = params.memberName.trim() || 'Heart Advocate';
  const recipientEmail = params.recipientEmail.trim() || 'member@example.com';
  const cycleLabel = params.cycleLabel?.trim() || 'Biweekly Digest (Every 2 Weeks)';
  const selected = params.noPreference ? [] : params.selectedActivities;
  const isNoPref = params.noPreference || selected.length === 0;

  const chosenSpecs = isNoPref
    ? REMOTE_ANYTIME_ACTIVITIES
    : ACTIVITY_ALLOTMENTS.filter((a) => selected.includes(a.category));

  const otherRemoteSpecs = isNoPref
    ? []
    : REMOTE_ANYTIME_ACTIVITIES.filter((a) => !selected.includes(a.category));

  const customNote = (params.customOpportunityHighlight || '').trim();
  const includesPhysicalCards =
    isNoPref || selected.includes('Physical Get-Well Card Creation');

  const focusSummary = isNoPref
    ? 'No Preference (All Remote & Event Opportunities)'
    : selected.join(', ');

  const subject = isNoPref
    ? `[Biweekly Heart Opportunities] Remote Ways to Earn Hours Anytime — All Hearts United`
    : `[Biweekly Reminder] New Opportunities in ${selected.slice(0, 2).join(' & ')}${selected.length > 2 ? ` +${selected.length - 2} more` : ''} — All Hearts United`;

  const selectedListHtml = chosenSpecs
    .map((spec) => {
      const badge = isActivityRemoteAnytime(spec.category)
        ? '100% Remote · No Time Constraints'
        : 'Scheduled Event Date';
      return `<li style="margin-bottom:10px;"><b>${escapeHtml(spec.category)}</b> (${escapeHtml(spec.allotmentLabel)}) — <span style="color:#801824;font-weight:600;">${badge}</span><br/><span style="color:#5E514C;">${escapeHtml(spec.description)}</span></li>`;
    })
    .join('');

  const otherRemoteHtml =
    otherRemoteSpecs.length > 0
      ? `<div style="margin-top:16px;padding:14px;background:#FDF2EC;border:1px solid #EBD8CE;border-radius:8px;">
           <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:#1D1716;">More Zero-Time-Constraint Remote Ideas You Can Do Anytime:</p>
           <p style="margin:0;font-size:12px;line-height:1.6;color:#5E514C;">
             ${otherRemoteSpecs.map((s) => `${escapeHtml(s.category)} (${escapeHtml(s.allotmentLabel)})`).join(' · ')}
           </p>
         </div>`
      : '';

  const physicalCardReminderHtml = includesPhysicalCards
    ? `<div style="margin-top:14px;padding:12px 14px;background:#FFF0E7;border:1px solid #F7B99B;border-radius:8px;font-size:12px;color:#1D1716;">
         <b>Physical Card Delivery Note:</b> Upload a clear photo of your handmade cards when submitting hours. We are working on setting up a P.O. Box—if you cannot drop cards at a local hospital, you can mail them to us; email <b>${ADMIN_EMAIL}</b> if that is a concern.
       </div>`
    : '';

  const customNoteHtml = customNote
    ? `<div style="margin-bottom:14px;padding:12px 14px;background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #801824;border-radius:8px;">
         <p style="margin:0 0 4px 0;font-size:12px;font-weight:700;color:#801824;">New Highlight This Week</p>
         <p style="margin:0;font-size:13px;line-height:1.5;color:#1D1716;">${escapeHtml(customNote)}</p>
       </div>`
    : '';

  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">${ORG_FULL_NAME} · ${escapeHtml(cycleLabel)}</p>
  <h2 style="margin:0 0 10px 0;font-size:20px;color:#1D1716;">New Ways to Volunteer &amp; Earn Hours Anytime</h2>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hi ${escapeHtml(memberName)},</p>
  <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">
    Here is your biweekly reminder of volunteer &amp; research opportunities based on your preference: <b>${escapeHtml(focusSummary)}</b>. Almost all activities (9 out of 10—everything besides scheduled social events) work <b>100% remotely with no time constraints</b>, so you can make cards, design graphics, write research, or map AEDs on your own schedule.
  </p>
  ${customNoteHtml}
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;padding:16px;border-radius:10px;">
    <p style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#801824;">${isNoPref ? 'All Remote &amp; Anytime Opportunities (No Preference):' : 'Your Selected Focus Activities:'}</p>
    <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;">
      ${selectedListHtml}
    </ul>
    ${physicalCardReminderHtml}
    ${otherRemoteHtml}
  </div>
  <p style="margin:16px 0 0 0;font-size:13px;line-height:1.6;color:#5E514C;">
    Whenever you finish a project, upload your files or card photos in the Member Project &amp; Hours Portal for instant AI guideline review and verified hour credit.
  </p>
  <p style="margin:14px 0 0 0;font-size:12px;color:#5E514C;">
    With gratitude,<br/>
    <b>${FOUNDER_NAME}</b> &amp; the ${ORG_FULL_NAME} Team · ${ADMIN_EMAIL}
  </p>
</div>`.trim();

  const plainTextBody = [
    `${ORG_FULL_NAME} — ${cycleLabel}`,
    '',
    `Hi ${memberName},`,
    '',
    `Here is your biweekly reminder based on your saved activity preference: ${focusSummary}.`,
    'Reminder: Almost all activities (9 out of 10—everything besides scheduled social events) work 100% remotely with zero time constraints!',
    ...(customNote ? ['', `New Highlight: ${customNote}`] : []),
    '',
    isNoPref ? 'Remote & Anytime Opportunities:' : 'Your Selected Focus Activities:',
    ...chosenSpecs.map(
      (s) =>
        `- ${s.category} [${s.allotmentLabel}] (${isActivityRemoteAnytime(s.category) ? 'Remote · Anytime' : 'Scheduled Event'}): ${s.description}`
    ),
    ...(includesPhysicalCards
      ? [
          '',
          `Physical Cards Note: Upload a clear photo of your cards when logging hours. We are working on a P.O. Box—if you cannot drop them at a local hospital, you can mail them to us; email ${ADMIN_EMAIL} if that is a concern.`,
        ]
      : []),
    ...(otherRemoteSpecs.length > 0
      ? [
          '',
          `More Anytime Remote Options: ${otherRemoteSpecs.map((s) => `${s.category} (${s.allotmentLabel})`).join(', ')}`,
        ]
      : []),
    '',
    'Submit finished work anytime inside the Member Project & Hours Portal.',
    `${FOUNDER_NAME} — ${ORG_FULL_NAME} (${ADMIN_EMAIL})`,
  ].join('\n');

  return {
    recipient: recipientEmail,
    subject: subject.slice(0, 160),
    plainTextBody,
    htmlBody,
    resolvedVariables: {
      '{{memberName}}': memberName,
      '{{recipientEmail}}': recipientEmail,
      '{{noPreference}}': isNoPref ? 'true (All Opportunities)' : 'false',
      '{{selectedActivities}}': focusSummary,
      '{{remoteAnytimeNote}}': `${REMOTE_ANYTIME_ACTIVITIES.length} of ${ACTIVITY_ALLOTMENTS.length} activities work 100% remotely with no time constraints (besides Social Event Attendance)`,
      '{{customOpportunityHighlight}}': customNote || '(None added)',
      '{{cycleLabel}}': cycleLabel,
      '{{physicalCardsMailingNote}}': includesPhysicalCards ? 'Included' : 'Omitted (cards not selected)',
    },
  };
}

export interface EventReminderBlastParams {
  memberName: string;
  recipientEmail: string;
  eventTitle: string;
  eventDateTime: string;
  eventLocation: string;
  eventDescription: string;
  blastDay: 'Monday' | 'Thursday';
  flyerLink?: string;
  rsvpUrl?: string;
  nowMs?: number;
}

export function buildEventReminderBlastEmail(
  params: EventReminderBlastParams
): RenderedEmailOutput {
  const memberName = params.memberName.trim() || 'Heart Member';
  const recipientEmail = params.recipientEmail.trim() || 'member@example.com';
  const countdown = formatEventCountdown(params.eventDateTime, params.nowMs);
  const formattedDate = params.eventDateTime
    ? new Date(params.eventDateTime).toLocaleString('en-US', {
        weekday: 'short',
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'Date TBA';

  const subject = `[${params.blastDay} Event Reminder · ${countdown}] ${params.eventTitle} — All Hearts United`.slice(
    0,
    160
  );

  const actionLinksHtml = [
    params.rsvpUrl
      ? `<a href="${escapeHtml(params.rsvpUrl)}" style="display:inline-block;padding:10px 16px;background:#801824;color:#FFFFFF;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;margin-right:8px;">RSVP for Event</a>`
      : '',
    params.flyerLink
      ? `<a href="${escapeHtml(params.flyerLink)}" style="display:inline-block;padding:10px 16px;background:#FFFFFF;color:#1D1716;border:1px solid #EBD8CE;text-decoration:none;border-radius:8px;font-weight:700;font-size:13px;">View Event Flyer</a>`
      : '',
  ]
    .filter(Boolean)
    .join('');

  const htmlBody = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">${ORG_FULL_NAME} · ${params.blastDay} Event Reminder (Sent Mon &amp; Thu Until Event)</p>
  <h2 style="margin:0 0 8px 0;font-size:21px;color:#1D1716;">${escapeHtml(params.eventTitle)}</h2>
  <p style="margin:0 0 14px 0;font-size:13px;font-weight:700;color:#801824;">Countdown: ${escapeHtml(countdown)} · ${escapeHtml(formattedDate)}</p>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Hi ${escapeHtml(memberName)},</p>
  <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;">
    Everyone in our community receives our Monday &amp; Thursday reminder leading up to an official event!
  </p>
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #801824;padding:15px 16px;border-radius:8px;margin-bottom:14px;">
    <p style="margin:0 0 6px 0;font-size:13px;"><b>When:</b> ${escapeHtml(formattedDate)}</p>
    <p style="margin:0 0 8px 0;font-size:13px;"><b>Where:</b> ${escapeHtml(params.eventLocation || 'See flyer / virtual link')}</p>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#5E514C;">${escapeHtml(params.eventDescription)}</p>
  </div>
  ${actionLinksHtml ? `<div style="margin-bottom:14px;">${actionLinksHtml}</div>` : ''}
  <p style="margin:0 0 12px 0;font-size:12px;line-height:1.55;color:#5E514C;">
    <b>Earning Hours:</b> Attending earns volunteer hours for the full event duration—take a clear photo of the event (venue, slides, sign-in table, or virtual meeting screen; you do not have to be in the photo) to upload in the Member Portal. Can't make this date? Remember ${REMOTE_ANYTIME_ACTIVITIES.length} of our other ${ACTIVITY_ALLOTMENTS.length} activities work 100% remotely with no time constraints!
  </p>
  <p style="margin:0;font-size:12px;color:#5E514C;">
    See you soon,<br/>
    <b>${FOUNDER_NAME}</b> &amp; the ${ORG_FULL_NAME} Team · ${ADMIN_EMAIL}
  </p>
</div>`.trim();

  const plainTextBody = [
    `${ORG_FULL_NAME} — ${params.blastDay} Event Reminder (Sent Twice Weekly Mon/Thu Until Event Date)`,
    '',
    `Hi ${memberName},`,
    '',
    `Upcoming Event: ${params.eventTitle}`,
    `Countdown: ${countdown}`,
    `When: ${formattedDate}`,
    `Where: ${params.eventLocation || 'Details on website'}`,
    '',
    params.eventDescription,
    ...(params.rsvpUrl ? ['', `RSVP: ${params.rsvpUrl}`] : []),
    ...(params.flyerLink ? [`Flyer: ${params.flyerLink}`] : []),
    '',
    `Hours Tip: Upload a photo of the event room, slides, or virtual screen (face optional) after attending. Can’t make this event? ${REMOTE_ANYTIME_ACTIVITIES.length} of ${ACTIVITY_ALLOTMENTS.length} other activities work remotely with no time constraints!`,
    `${FOUNDER_NAME} — ${ORG_FULL_NAME} (${ADMIN_EMAIL})`,
  ].join('\n');

  return {
    recipient: recipientEmail,
    subject,
    plainTextBody,
    htmlBody,
    resolvedVariables: {
      '{{memberName}}': memberName,
      '{{recipientEmail}}': recipientEmail,
      '{{blastDay}}': params.blastDay,
      '{{eventTitle}}': params.eventTitle,
      '{{eventDateTime}}': formattedDate,
      '{{countdownLabel}}': countdown,
      '{{eventLocation}}': params.eventLocation || '(Not specified)',
      '{{flyerLink}}': params.flyerLink || '(No flyer link)',
      '{{rsvpUrl}}': params.rsvpUrl || '(No RSVP link)',
      '{{cadenceRule}}': 'Twice weekly (Monday & Thursday) to all members until event date',
    },
  };
}

export interface UnifiedSignupEmailParams {
  fullName: string;
  email: string;
  location: string;
  selectedActivities: HourCategory[];
  noPreference: boolean;
  availability: string;
  experienceNotes: string;
  biweeklyEmailOptIn: boolean;
  eventReminderOptIn: boolean;
}

export function buildUnifiedSignupWelcomeEmail(
  params: UnifiedSignupEmailParams
): RenderedEmailOutput {
  const activitiesLabel =
    params.noPreference || params.selectedActivities.length === 0
      ? 'No Preference (All Volunteer & Research Opportunities)'
      : params.selectedActivities.join(', ');

  const cadenceLines = [
    params.biweeklyEmailOptIn
      ? 'Biweekly Activity Digest (every 2 weeks) matched to your selected interests'
      : 'Biweekly Digest paused (can re-enable anytime)',
    params.eventReminderOptIn
      ? 'Twice-weekly Event Countdown Reminders (Mondays & Thursdays whenever an event is scheduled)'
      : 'Event Countdown alerts paused',
  ];

  const subject = 'Welcome to the All Hearts United Family!';
  const safeName = params.fullName || 'Official Volunteer';

  const htmlBody = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;border:1px solid #EBD8CE;border-radius:10px;">
  <p style="margin:0 0 16px 0;">Hi ${escapeHtml(safeName)},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.</p>
  <p style="margin:0 0 16px 0;">Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.</p>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation for your dedicated service,</p>
  <p style="margin:0 0 20px 0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
  <div style="background:#FFF9F6;border:1px solid #EBD8CE;padding:14px 16px;border-radius:8px;font-size:13px;line-height:1.6;color:#1D1716;">
    <p style="margin:0 0 8px 0;font-weight:700;color:#801824;">Your Volunteer &amp; Research Preferences:</p>
    <p style="margin:0 0 6px 0;"><b>Selected Activities:</b> ${escapeHtml(activitiesLabel)}</p>
    <p style="margin:0 0 6px 0;"><b>Location Recorded:</b> ${escapeHtml(params.location)}</p>
    <p style="margin:0 0 6px 0;"><b>Schedule &amp; Remote Flexibility:</b> ${REMOTE_ANYTIME_ACTIVITIES.length} of ${ACTIVITY_ALLOTMENTS.length} activities work 100% remotely with no time constraints (${escapeHtml(params.availability || 'Anytime / Remote')}).</p>
    <p style="margin:0;"><b>Email Updates:</b> ${escapeHtml(cadenceLines.join(' · '))}</p>
  </div>
</div>`.trim();

  const plainTextBody = [
    `Hi ${safeName},`,
    '',
    'We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.',
    '',
    'Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.',
    '',
    'With profound gratitude and appreciation for your dedicated service,',
    '',
    'Pari Desai',
    'Founder & President, All Hearts United for Health',
    '',
    '--- Your Volunteer & Research Preferences ---',
    `Selected Activities: ${activitiesLabel}`,
    `Location: ${params.location}`,
    `Flexibility: ${REMOTE_ANYTIME_ACTIVITIES.length} of ${ACTIVITY_ALLOTMENTS.length} activities work 100% remotely with no time constraints (${params.availability || 'Anytime / Remote'}).`,
    `Email Cadence: ${cadenceLines.join(' | ')}`,
  ].join('\n');

  return {
    recipient: params.email,
    subject,
    plainTextBody,
    htmlBody,
    resolvedVariables: {
      '{{fullName}}': params.fullName,
      '{{email}}': params.email,
      '{{location}}': params.location,
      '{{selectedActivities}}': activitiesLabel,
      '{{noPreference}}': String(params.noPreference),
      '{{availability}}': params.availability || 'Remote / Anytime (No Time Constraints)',
      '{{biweeklyEmailOptIn}}': params.biweeklyEmailOptIn ? 'Yes (Every 2 Weeks)' : 'No',
      '{{eventReminderOptIn}}': params.eventReminderOptIn ? 'Yes (Mon & Thu)' : 'No',
    },
  };
}

export function buildUnifiedSignupFounderEmail(
  params: UnifiedSignupEmailParams
): RenderedEmailOutput {
  const activitiesLabel =
    params.noPreference || params.selectedActivities.length === 0
      ? 'No Preference (All Activities)'
      : params.selectedActivities.join(', ');
  const subject = `[Sign-up] ${params.fullName} joined Volunteer & Research — ${activitiesLabel}`.slice(
    0,
    160
  );

  const htmlBody = `
<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#801824;font-weight:700;">All Hearts United · Volunteer &amp; Research Sign-ups</p>
  <h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(subject)}</h2>
  <p style="margin:0 0 12px 0;font-size:13px;color:#5E514C;">From: <b>${escapeHtml(params.fullName)}</b> &lt;${escapeHtml(params.email)}&gt;</p>
  <table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBD8CE;font-size:12px;">
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Membership</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">Free Unified Volunteer &amp; Research Member</td></tr>
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Location</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${escapeHtml(params.location)}</td></tr>
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Selected Activities</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${escapeHtml(activitiesLabel)}</td></tr>
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Availability / Pace</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${escapeHtml(params.availability || 'Remote / Anytime (No Time Constraints)')}</td></tr>
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Biweekly Emails</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${params.biweeklyEmailOptIn ? 'Opted In (Every 2 Weeks)' : 'Opted Out'}</td></tr>
    <tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">Mon/Thu Event Alerts</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${params.eventReminderOptIn ? 'Opted In (Twice Weekly)' : 'Opted Out'}</td></tr>
    <tr><td style="padding:6px 10px;font-weight:600;">Notes</td><td style="padding:6px 10px;">${escapeHtml(params.experienceNotes || '(none)')}</td></tr>
  </table>
</div>`.trim();

  const plainTextBody = [
    `Channel: Volunteer & Research Sign-ups`,
    `From: ${params.fullName} <${params.email}>`,
    `Location: ${params.location}`,
    `Selected Activities: ${activitiesLabel}`,
    `Availability: ${params.availability || 'Remote / Anytime (No Time Constraints)'}`,
    `Biweekly Digest Opt-In: ${params.biweeklyEmailOptIn ? 'Yes' : 'No'}`,
    `Mon/Thu Event Alerts Opt-In: ${params.eventReminderOptIn ? 'Yes' : 'No'}`,
    `Notes: ${params.experienceNotes || '(none)'}`,
  ].join('\n');

  return {
    recipient: ADMIN_EMAIL,
    subject,
    plainTextBody,
    htmlBody,
    resolvedVariables: {
      '{{fullName}}': params.fullName,
      '{{email}}': params.email,
      '{{location}}': params.location,
      '{{selectedActivities}}': activitiesLabel,
      '{{availability}}': params.availability || 'Remote / Anytime (No Time Constraints)',
      '{{biweeklyEmailOptIn}}': params.biweeklyEmailOptIn ? 'Yes' : 'No',
      '{{eventReminderOptIn}}': params.eventReminderOptIn ? 'Yes' : 'No',
      '{{experienceNotes}}': params.experienceNotes || '(none)',
    },
  };
}

export interface EmailVariableDescriptor {
  key: string;
  description: string;
  exampleValue: string;
}

export interface EmailScenarioPreset {
  id: string;
  label: string;
  overrides: Partial<EmailCatalogSampleVars>;
}

export interface EmailCatalogSampleVars {
  memberName: string;
  memberEmail: string;
  location: string;
  selectedActivities: HourCategory[];
  noPreference: boolean;
  availability: string;
  customHighlight: string;
  blastDay: 'Monday' | 'Thursday';
  eventTitle: string;
  eventDateTime: string;
  eventLocation: string;
  eventDescription: string;
  flyerLink: string;
  rsvpUrl: string;
  opportunityTitle: string;
  category: HourCategory;
  hours: number;
  aiFeedback: string;
  violatedRulesText: string;
  organizationName: string;
  chapterName: string;
  leaderName: string;
  certificateHours: number;
  chapterCertificateMode: 'chapter_welcome' | 'chapter_milestone';
  sponsorName: string;
  sponsorAffiliation: string;
  suggestionCategory: SuggestionCategory;
  suggestionTitle: string;
  suggestionCitation: string;
  monthLabel: string;
  totalMembersCount: number;
}

export const DEFAULT_EMAIL_SAMPLE_VARS: EmailCatalogSampleVars = {
  memberName: 'Jane Doe',
  memberEmail: 'jane.doe@example.com',
  location: 'Dallas, TX, USA',
  selectedActivities: ['Physical Get-Well Card Creation', 'Short Research Article'],
  noPreference: false,
  availability: 'Remote / Anytime (No Time Constraints)',
  customHighlight: 'Spring Hospital Card Drive + New Hypertension Research Topics Posted',
  blastDay: 'Monday',
  eventTitle: 'Community CPR & Blood Pressure Awareness Workshop',
  eventDateTime: '2026-12-14T17:00',
  eventLocation: 'Allen Public Library · Main Hall & Zoom Livestream',
  eventDescription: 'Hands-only CPR demonstration, blood pressure literacy Q&A, and live handmade card-making station.',
  flyerLink: 'https://allheartsunited.org/flyer',
  rsvpUrl: 'https://allheartsunited.org/rsvp',
  opportunityTitle: 'Hypertension Prevention Infographic',
  category: 'Digital Graphic Design',
  hours: 1,
  aiFeedback: 'Includes official AHU Health logo, concise text under 30 words, and valid AHA citation.',
  violatedRulesText: 'Missing authoritative medical statistic citation (AHA, CDC, or NIH) at the bottom of the graphic.\nPlease include the AHU Health logo in a legible corner.',
  organizationName: 'Oakridge Community Clinic',
  chapterName: 'Apex North Carolina Chapter',
  leaderName: 'Gaurav Talanki Girish',
  certificateHours: 50,
  chapterCertificateMode: 'chapter_welcome',
  sponsorName: 'Dr. Alex Rivera',
  sponsorAffiliation: 'Health Sciences Faculty Advisor',
  suggestionCategory: 'Research-Backed Fun Fact',
  suggestionTitle: 'Resting Heart Rate & Aerobic Conditioning',
  suggestionCitation: 'American Heart Association (2025), Circulation Journal',
  monthLabel: 'November 2026',
  totalMembersCount: 156,
};

export interface EmailCatalogDefinition {
  id:
    | 'biweekly_opportunity_digest'
    | 'event_mon_thu_blast'
    | 'signup_member_welcome'
    | 'signup_founder_alert'
    | 'ai_review_approved'
    | 'ai_review_denied'
    | 'partnership_alert'
    | 'chapter_application_alert'
    | 'suggestion_alert'
    | 'monthly_report'
    | 'cert_volunteer_welcome'
    | 'cert_individual_hours'
    | 'cert_chapter_recognition';
  title: string;
  channel: string;
  audience: string;
  cadence: string;
  triggerCondition: string;
  variables: EmailVariableDescriptor[];
  scenarios: EmailScenarioPreset[];
  render: (vars: EmailCatalogSampleVars) => RenderedEmailOutput;
}

export const EMAIL_TEMPLATE_CATALOG: EmailCatalogDefinition[] = [
  {
    id: 'biweekly_opportunity_digest',
    title: '1. Biweekly Personalized Opportunity Reminder',
    channel: 'Biweekly Opportunities',
    audience: 'Opted-in Members & Volunteers',
    cadence: 'Every 2 weeks (Biweekly)',
    triggerCondition:
      `Sent every 2 weeks based on the member’s selected activities (or all ${REMOTE_ANYTIME_ACTIVITIES.length} remote/anytime activities if "No Preference" is selected). Reminds members that almost everything besides social events works remotely with no time constraints.`,
    variables: [
      { key: '{{memberName}}', description: 'Volunteer / member full name', exampleValue: 'Jane Doe' },
      { key: '{{recipientEmail}}', description: 'Member email address', exampleValue: 'jane.doe@example.com' },
      { key: '{{noPreference}}', description: `Whether member picked No Preference (includes all ${REMOTE_ANYTIME_ACTIVITIES.length} remote tracks)`, exampleValue: 'false' },
      { key: '{{selectedActivities}}', description: 'Multi-select activity list or No Preference label', exampleValue: 'Physical Get-Well Card Creation, Short Research Article' },
      { key: '{{customOpportunityHighlight}}', description: 'Optional founder announcement for this biweekly cycle', exampleValue: 'Spring Hospital Card Drive' },
      { key: '{{physicalCardsMailingNote}}', description: 'Auto-injected when Physical Cards or No Preference is active (P.O. Box in progress + local hospital drop-off note)', exampleValue: 'Included' },
      { key: '{{remoteAnytimeNote}}', description: `Explains ${REMOTE_ANYTIME_ACTIVITIES.length} of ${ACTIVITY_ALLOTMENTS.length} tasks work remotely anytime with no deadlines`, exampleValue: `${REMOTE_ANYTIME_ACTIVITIES.length}/${ACTIVITY_ALLOTMENTS.length} remote anytime` },
    ],
    scenarios: [
      {
        id: 'specific_picks',
        label: 'Specific Picks (Cards + Research)',
        overrides: {
          noPreference: false,
          selectedActivities: ['Physical Get-Well Card Creation', 'Short Research Article'],
        },
      },
      {
        id: 'no_preference',
        label: 'No Preference (All Opportunities)',
        overrides: {
          noPreference: true,
          selectedActivities: [],
        },
      },
      {
        id: 'digital_aed',
        label: 'Design + AED Mapping Only',
        overrides: {
          noPreference: false,
          selectedActivities: ['Digital Graphic Design', 'Cardiac Crusades AED Mapping'],
        },
      },
    ],
    render: (vars) =>
      buildBiweeklyOpportunityEmail({
        memberName: vars.memberName,
        recipientEmail: vars.memberEmail,
        selectedActivities: vars.selectedActivities,
        noPreference: vars.noPreference,
        customOpportunityHighlight: vars.customHighlight,
      }),
  },
  {
    id: 'event_mon_thu_blast',
    title: '2. Event Countdown Blast (Monday & Thursday)',
    channel: 'Event Reminders (Mon/Thu)',
    audience: 'Everyone (All Members & Volunteer Sign-Ups)',
    cadence: 'Twice weekly (Monday & Thursday) until event date',
    triggerCondition:
      'Triggered automatically every Monday and Thursday whenever an upcoming event has a scheduled future date (`status === "scheduled"`), counting down until the event begins.',
    variables: [
      { key: '{{memberName}}', description: 'Recipient member name', exampleValue: 'Jane Doe' },
      { key: '{{blastDay}}', description: 'Current twice-weekly send day ("Monday" or "Thursday")', exampleValue: 'Monday' },
      { key: '{{eventTitle}}', description: 'Title of the upcoming scheduled event', exampleValue: 'Community CPR & Blood Pressure Workshop' },
      { key: '{{countdownLabel}}', description: 'Live time left until event date (e.g. "15d left")', exampleValue: '15d 8h left' },
      { key: '{{eventDateTime}}', description: 'Formatted local event date & time', exampleValue: 'Mon, Dec 14, 2026, 5:00 PM' },
      { key: '{{eventLocation}}', description: 'Venue address or Zoom link', exampleValue: 'Allen Public Library & Zoom' },
      { key: '{{rsvpUrl}}', description: 'Optional RSVP button link', exampleValue: 'https://allheartsunited.org/rsvp' },
      { key: '{{flyerLink}}', description: 'Optional flyer view/download URL', exampleValue: 'https://allheartsunited.org/flyer' },
    ],
    scenarios: [
      { id: 'monday_blast', label: 'Monday Blast (With RSVP & Flyer)', overrides: { blastDay: 'Monday' } },
      { id: 'thursday_blast', label: 'Thursday Blast (No Flyer URL)', overrides: { blastDay: 'Thursday', flyerLink: '' } },
    ],
    render: (vars) =>
      buildEventReminderBlastEmail({
        memberName: vars.memberName,
        recipientEmail: vars.memberEmail,
        eventTitle: vars.eventTitle,
        eventDateTime: vars.eventDateTime,
        eventLocation: vars.eventLocation,
        eventDescription: vars.eventDescription,
        blastDay: vars.blastDay,
        flyerLink: vars.flyerLink,
        rsvpUrl: vars.rsvpUrl,
      }),
  },
  {
    id: 'signup_member_welcome',
    title: '3. Unified Sign-Up Welcome Email (To Volunteer)',
    channel: 'Volunteer & Research Sign-ups',
    audience: 'New Member / Volunteer Sign-Up',
    cadence: 'Immediate on Unified Form Submit',
    triggerCondition:
      'Sent immediately to the person submitting the unified Volunteer & Research sign-up form, confirming free membership, their selected activities (or No Preference), and email schedule.',
    variables: [
      { key: '{{fullName}}', description: 'Applicant full name', exampleValue: 'Jane Doe' },
      { key: '{{email}}', description: 'Applicant email address', exampleValue: 'jane.doe@example.com' },
      { key: '{{location}}', description: 'Normalized City, State, Country', exampleValue: 'Dallas, TX, USA' },
      { key: '{{selectedActivities}}', description: 'Multiple chosen activities or No Preference', exampleValue: 'Physical Get-Well Card Creation, Short Research Article' },
      { key: '{{availability}}', description: 'Optional availability or Remote / Anytime default', exampleValue: 'Remote / Anytime (No Time Constraints)' },
      { key: '{{biweeklyEmailOptIn}}', description: 'Whether biweekly opportunity emails are enabled', exampleValue: 'Yes (Every 2 Weeks)' },
      { key: '{{eventReminderOptIn}}', description: 'Whether Mon/Thu event blasts are enabled', exampleValue: 'Yes (Mon & Thu)' },
    ],
    scenarios: [
      {
        id: 'multi_select',
        label: 'Multiple Activities Selected',
        overrides: {
          noPreference: false,
          selectedActivities: ['Digital Graphic Design', 'Physical Get-Well Card Creation', 'Long Research Essay'],
        },
      },
      {
        id: 'no_pref_welcome',
        label: 'No Preference Selected',
        overrides: { noPreference: true, selectedActivities: [] },
      },
    ],
    render: (vars) =>
      buildUnifiedSignupWelcomeEmail({
        fullName: vars.memberName,
        email: vars.memberEmail,
        location: vars.location,
        selectedActivities: vars.selectedActivities,
        noPreference: vars.noPreference,
        availability: vars.availability,
        experienceNotes: 'Excited to contribute remotely!',
        biweeklyEmailOptIn: true,
        eventReminderOptIn: true,
      }),
  },
  {
    id: 'signup_founder_alert',
    title: '4. Unified Sign-Up Alert (To Founder)',
    channel: 'Volunteer & Research Sign-ups',
    audience: `Founder (${ADMIN_EMAIL})`,
    cadence: 'Immediate on Unified Form Submit',
    triggerCondition:
      'Sent to allheartsunited.official@gmail.com whenever someone submits the unified Volunteer & Research sign-up form, including their City/State/Country reach and activity picks.',
    variables: [
      { key: '{{fullName}}', description: 'Applicant full name', exampleValue: 'Jane Doe' },
      { key: '{{email}}', description: 'Applicant reply-to email', exampleValue: 'jane.doe@example.com' },
      { key: '{{location}}', description: 'City, State, Country reach string', exampleValue: 'Dallas, TX, USA' },
      { key: '{{selectedActivities}}', description: 'Selected tracks or No Preference', exampleValue: 'No Preference (All Activities)' },
      { key: '{{biweeklyEmailOptIn}}', description: 'Biweekly digest opt-in status', exampleValue: 'Yes' },
      { key: '{{eventReminderOptIn}}', description: 'Mon/Thu event countdown opt-in status', exampleValue: 'Yes' },
    ],
    scenarios: [
      { id: 'founder_multi', label: 'Multiple Picks Alert', overrides: { noPreference: false } },
      { id: 'founder_nopref', label: 'No Preference Alert', overrides: { noPreference: true, selectedActivities: [] } },
    ],
    render: (vars) =>
      buildUnifiedSignupFounderEmail({
        fullName: vars.memberName,
        email: vars.memberEmail,
        location: vars.location,
        selectedActivities: vars.selectedActivities,
        noPreference: vars.noPreference,
        availability: vars.availability,
        experienceNotes: 'Interested in remote research and hospital card drives.',
        biweeklyEmailOptIn: true,
        eventReminderOptIn: true,
      }),
  },
  {
    id: 'ai_review_approved',
    title: '5. AI Project Review — Hours Verified (Approved)',
    channel: 'Project Review Feedback',
    audience: `Member + CC ${ADMIN_EMAIL}`,
    cadence: 'Immediate when Gemini AI approves submission',
    triggerCondition:
      'Sent directly to the member’s verified Google account email (with Founder CC) when a submitted project passes all rules, tutorials, and restrictions.',
    variables: [
      { key: '{{memberName}}', description: 'Member display name', exampleValue: 'Jane Doe' },
      { key: '{{opportunityTitle}}', description: 'Submitted project title', exampleValue: 'Hypertension Prevention Infographic' },
      { key: '{{category}}', description: `One of the ${ACTIVITY_ALLOTMENTS.length} activity categories`, exampleValue: 'Digital Graphic Design' },
      { key: '{{hours}}', description: 'Credited service hours', exampleValue: '1.00' },
      { key: '{{aiFeedback}}', description: 'Personalized Gemini approval summary', exampleValue: 'Met all guidelines' },
    ],
    scenarios: [
      { id: 'graphic_1hr', label: '1.00 hr Graphic Approved', overrides: { category: 'Digital Graphic Design', hours: 1 } },
      { id: 'cards_2hr', label: '2.00 hrs Physical Cards (6 cards)', overrides: { category: 'Physical Get-Well Card Creation', opportunityTitle: '6 Watercolor Hospital Cards', hours: 2 } },
    ],
    render: (vars) => {
      const built = buildProjectApprovalEmail({
        memberName: vars.memberName,
        opportunityTitle: vars.opportunityTitle,
        category: vars.category,
        hours: vars.hours,
        aiFeedback: vars.aiFeedback,
      });
      return {
        recipient: vars.memberEmail,
        cc: ADMIN_EMAIL,
        subject: built.subject,
        plainTextBody: built.plainTextBody,
        htmlBody: built.htmlBody,
        resolvedVariables: {
          '{{memberName}}': vars.memberName,
          '{{opportunityTitle}}': vars.opportunityTitle,
          '{{category}}': vars.category,
          '{{hours}}': vars.hours.toFixed(2),
          '{{aiFeedback}}': vars.aiFeedback,
        },
      };
    },
  },
  {
    id: 'ai_review_denied',
    title: '6. AI Project Review — Revision Needed (Denied)',
    channel: 'Project Review Feedback',
    audience: `Member + CC ${ADMIN_EMAIL}`,
    cadence: 'Immediate when Gemini AI finds violated rules',
    triggerCondition:
      'Sent to the member (CC Founder) whenever a project violates category rules, safety restrictions, or lacks required photos/citations—listing exact violated rules.',
    variables: [
      { key: '{{memberName}}', description: 'Member display name', exampleValue: 'Jane Doe' },
      { key: '{{opportunityTitle}}', description: 'Submitted project title', exampleValue: 'Hypertension Infographic' },
      { key: '{{category}}', description: 'Activity category', exampleValue: 'Digital Graphic Design' },
      { key: '{{aiFeedback}}', description: 'Personalized explanation of why hours were withheld', exampleValue: 'Missing AHA citation' },
      { key: '{{violatedRules}}', description: 'Bullet list of specific violated rules from Playbook', exampleValue: '2 violated rules' },
    ],
    scenarios: [
      {
        id: 'missing_citation',
        label: 'Missing Citation (Design)',
        overrides: {
          category: 'Digital Graphic Design',
          aiFeedback: 'Your layout looks clean, but it is missing an authoritative AHA/CDC/NIH source citation and logo placement.',
          violatedRulesText:
            'Include the AHU Health logo clearly and cite authoritative medical statistics (AHA, CDC, or NIH) at the bottom.\nKeep slide copy under 30 words.',
        },
      },
      {
        id: 'missing_card_photo',
        label: 'Missing Card Photo (Physical Cards)',
        overrides: {
          category: 'Physical Get-Well Card Creation',
          opportunityTitle: '6 Handmade Cards',
          aiFeedback: 'No clear photo showing all completed cards was attached.',
          violatedRulesText:
            'Required: Upload a clear photo showing all physical cards laid out so the count matches your claim.',
        },
      },
    ],
    render: (vars) => {
      const violatedRules = vars.violatedRulesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const built = buildPersonalizedDenialEmail({
        memberName: vars.memberName,
        opportunityTitle: vars.opportunityTitle,
        category: vars.category,
        aiFeedback: vars.aiFeedback,
        violatedRules,
      });
      return {
        recipient: vars.memberEmail,
        cc: ADMIN_EMAIL,
        subject: built.subject,
        plainTextBody: built.plainTextBody,
        htmlBody: built.htmlBody,
        resolvedVariables: {
          '{{memberName}}': vars.memberName,
          '{{opportunityTitle}}': vars.opportunityTitle,
          '{{category}}': vars.category,
          '{{aiFeedback}}': vars.aiFeedback,
          '{{violatedRules}}': violatedRules.join(' | ') || '(none)',
        },
      };
    },
  },
  {
    id: 'partnership_alert',
    title: '7. Partnership Inquiry Notification',
    channel: 'Partnerships',
    audience: `Founder (${ADMIN_EMAIL})`,
    cadence: 'Immediate on Partnership Form Submit',
    triggerCondition:
      'Routes clinic, school, or community partnership proposals directly into the Partnerships inbox label with reply-to set to the partner.',
    variables: [
      { key: '{{contactName}}', description: 'Partner contact name', exampleValue: 'Jane Doe' },
      { key: '{{organizationName}}', description: 'Clinic, school, or organization name', exampleValue: 'Oakridge Community Clinic' },
      { key: '{{email}}', description: 'Partner reply-to email', exampleValue: 'jane.doe@example.com' },
      { key: '{{whoTheyAre}}', description: 'Organization background', exampleValue: 'Free community health clinic' },
      { key: '{{whatTheyWantToDo}}', description: 'Proposed joint initiative', exampleValue: 'Blood pressure screening night' },
      { key: '{{howToPartner}}', description: 'Logistics & collaboration plan', exampleValue: 'Provide venue & nursing supervision' },
    ],
    scenarios: [{ id: 'clinic_partner', label: 'Community Clinic Proposal', overrides: {} }],
    render: (vars) => {
      const subject = `[Partnerships] New inquiry from ${vars.memberName} — ${vars.organizationName}`.slice(0, 160);
      const plainTextBody = [
        `Channel: Partnerships`,
        `From: ${vars.memberName} <${vars.memberEmail}>`,
        `Organization: ${vars.organizationName}`,
        `Who They Are: Community clinic serving uninsured adults.`,
        `What They Want To Do: Host a free BP screening & CPR awareness workshop.`,
        `How To Partner: Clinic provides nurses & blood pressure cuffs; AHU provides youth volunteers & educational pamphlets.`,
      ].join('\n');
      const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;"><p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United · Partnerships</p><h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(subject)}</h2><p style="font-size:13px;line-height:1.5;"><b>Organization:</b> ${escapeHtml(vars.organizationName)}<br/><b>Contact:</b> ${escapeHtml(vars.memberName)} (${escapeHtml(vars.memberEmail)})<br/><b>Proposal:</b> Joint BP screening &amp; CPR literacy workshop.</p></div>`;
      return {
        recipient: ADMIN_EMAIL,
        subject,
        plainTextBody,
        htmlBody,
        resolvedVariables: {
          '{{contactName}}': vars.memberName,
          '{{organizationName}}': vars.organizationName,
          '{{email}}': vars.memberEmail,
        },
      };
    },
  },
  {
    id: 'chapter_application_alert',
    title: '8. Chapter Proposal Notification',
    channel: 'Chapter Applications',
    audience: `Founder (${ADMIN_EMAIL})`,
    cadence: 'Immediate on Start-a-Chapter Submit',
    triggerCondition:
      'Sent when a student/organizer submits a proposed local chapter with confirmed faculty/community sponsor details.',
    variables: [
      { key: '{{applicantName}}', description: 'Proposed chapter founder name', exampleValue: 'Jane Doe' },
      { key: '{{chapterName}}', description: 'School or city chapter name', exampleValue: 'Allen High School Heart Chapter' },
      { key: '{{location}}', description: 'City, State, Country', exampleValue: 'Dallas, TX, USA' },
      { key: '{{sponsorName}}', description: 'Confirmed sponsor name', exampleValue: 'Dr. Alex Rivera' },
      { key: '{{sponsorAffiliation}}', description: 'Sponsor role / school', exampleValue: 'Health Sciences Advisor' },
    ],
    scenarios: [{ id: 'hs_chapter', label: 'High School Chapter Proposal', overrides: {} }],
    render: (vars) => {
      const subject = `[Chapter Pending Approval] ${vars.chapterName} — ${vars.memberName}`.slice(0, 160);
      const plainTextBody = [
        `Channel: Chapter Applications`,
        `Applicant: ${vars.memberName} <${vars.memberEmail}>`,
        `Chapter: ${vars.chapterName} (${vars.location})`,
        `Sponsor: ${vars.sponsorName} (${vars.sponsorAffiliation})`,
        `Status: Pending Founder Approval`,
      ].join('\n');
      const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;"><p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United · Chapter Applications</p><h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(subject)}</h2><p style="font-size:13px;line-height:1.5;"><b>Location:</b> ${escapeHtml(vars.location)}<br/><b>Sponsor:</b> ${escapeHtml(vars.sponsorName)} (${escapeHtml(vars.sponsorAffiliation)})<br/><b>Status:</b> Pending Founder Review</p></div>`;
      return {
        recipient: ADMIN_EMAIL,
        subject,
        plainTextBody,
        htmlBody,
        resolvedVariables: {
          '{{applicantName}}': vars.memberName,
          '{{chapterName}}': vars.chapterName,
          '{{location}}': vars.location,
          '{{sponsorName}}': vars.sponsorName,
          '{{sponsorAffiliation}}': vars.sponsorAffiliation,
        },
      };
    },
  },
  {
    id: 'suggestion_alert',
    title: '9. Community Suggestion Notification',
    channel: 'Community Suggestions',
    audience: `Founder (${ADMIN_EMAIL})`,
    cadence: 'Immediate on Suggestion Form Submit',
    triggerCondition:
      'Sent when a visitor or member suggests a Research-Backed Fun Fact (citation required), Community Event Idea, or Volunteer Catalog Addition.',
    variables: [
      { key: '{{authorName}}', description: 'Submitter name', exampleValue: 'Jane Doe' },
      { key: '{{category}}', description: 'Suggestion type', exampleValue: 'Research-Backed Fun Fact' },
      { key: '{{title}}', description: 'Suggestion headline', exampleValue: 'Resting Heart Rate & Aerobic Conditioning' },
      { key: '{{researchCitation}}', description: 'Peer-reviewed citation (required for Fun Facts)', exampleValue: 'AHA Circulation (2025)' },
    ],
    scenarios: [
      { id: 'fact_sug', label: 'Research-Backed Fun Fact', overrides: { suggestionCategory: 'Research-Backed Fun Fact' } },
      { id: 'event_sug', label: 'Community Event Idea', overrides: { suggestionCategory: 'Community Event Idea', suggestionTitle: 'Campus CPR Flash Workshop', suggestionCitation: '' } },
    ],
    render: (vars) => {
      const subject = `[Suggestion] ${vars.suggestionTitle} by ${vars.memberName}`.slice(0, 160);
      const plainTextBody = [
        `Channel: Community Suggestions`,
        `Category: ${vars.suggestionCategory}`,
        `From: ${vars.memberName} (${vars.memberEmail})`,
        `Title: ${vars.suggestionTitle}`,
        ...(vars.suggestionCitation ? [`Citation: ${vars.suggestionCitation}`] : []),
      ].join('\n');
      const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;"><p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United · ${escapeHtml(vars.suggestionCategory)}</p><h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(subject)}</h2><p style="font-size:13px;line-height:1.5;">Submitted by <b>${escapeHtml(vars.memberName)}</b>${vars.suggestionCitation ? `<br/><b>Citation:</b> ${escapeHtml(vars.suggestionCitation)}` : ''}</p></div>`;
      return {
        recipient: ADMIN_EMAIL,
        subject,
        plainTextBody,
        htmlBody,
        resolvedVariables: {
          '{{authorName}}': vars.memberName,
          '{{category}}': vars.suggestionCategory,
          '{{title}}': vars.suggestionTitle,
          '{{researchCitation}}': vars.suggestionCitation || '(Optional)',
        },
      };
    },
  },
  {
    id: 'monthly_report',
    title: '10. Monthly Member & Hours Executive Report',
    channel: 'Monthly Member Reports',
    audience: `Founder (${ADMIN_EMAIL})`,
    cadence: 'On-Demand / Monthly Summary',
    triggerCondition:
      'Compiles total unique members, geographic reach (countries & U.S. states), chapter counts, monthly & lifetime verified hours, and full member ledger table.',
    variables: [
      { key: '{{monthLabel}}', description: 'Report billing/calendar month', exampleValue: 'November 2026' },
      { key: '{{totalMembers}}', description: 'Unique registered members count', exampleValue: '156' },
      { key: '{{reachSummary}}', description: 'Countries & U.S. states reached', exampleValue: '4 countries · 15 states' },
      { key: '{{monthVerifiedHours}}', description: 'Verified service hours this month', exampleValue: '42.5 hrs' },
    ],
    scenarios: [{ id: 'monthly_nov', label: 'November 2026 Summary', overrides: {} }],
    render: (vars) => {
      const subject = `[Monthly Report] ${vars.monthLabel} — All Hearts United`.slice(0, 160);
      const plainTextBody = [
        `${ORG_FULL_NAME} — Monthly Member Report (${vars.monthLabel})`,
        `Total Registered Members: ${vars.totalMembersCount}`,
        `Geographic Reach: 4 countries · 15 states`,
        `Verified Hours Logged: ${(vars.hours * 12).toFixed(1)} hrs`,
        `Social Links: ${SOCIAL_LINKS.instagram.handle} · ${SOCIAL_LINKS.tiktok.handle}`,
      ].join('\n');
      const htmlBody = `<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;"><p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United · Monthly Member Report</p><h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(vars.monthLabel)} Summary</h2><p style="font-size:13px;line-height:1.6;"><b>Unique Members:</b> ${vars.totalMembersCount}<br/><b>Reach:</b> 4 countries · 15 U.S. states<br/><b>Verified Hours:</b> ${(vars.hours * 12).toFixed(1)} hrs</p></div>`;
      return {
        recipient: ADMIN_EMAIL,
        subject,
        plainTextBody,
        htmlBody,
        resolvedVariables: {
          '{{monthLabel}}': vars.monthLabel,
          '{{totalMembers}}': String(vars.totalMembersCount),
          '{{reachSummary}}': '4 countries · 15 U.S. states',
          '{{monthVerifiedHours}}': `${(vars.hours * 12).toFixed(1)} hrs`,
        },
      };
    },
  },
  {
    id: 'cert_volunteer_welcome',
    title: '11. Official Volunteer Welcome Certificate Email',
    channel: 'Certificates',
    audience: 'New Member / Volunteer',
    cadence: 'Immediate on Member Join or Unified Sign-Up',
    triggerCondition:
      'Automatically emails the heartfelt "Welcome to the All Hearts United Family!" letter signed by Pari Desai with the Official Volunteer Welcome PDF certificate attached as soon as a new member signs up.',
    variables: [
      { key: '{{VolunteerName}}', description: 'Volunteer full name', exampleValue: 'Jane Doe' },
      { key: '{{Date Issued}}', description: 'Formatted issue date', exampleValue: formatCertificateDate() },
    ],
    scenarios: [
      { id: 'welcome_jane', label: 'New Member Welcome', overrides: { memberName: 'Jane Doe' } },
    ],
    render: (vars) => {
      const cert = buildCertificateContent({
        templateId: 'volunteer_welcome',
        volunteerName: vars.memberName,
        dateIssued: formatCertificateDate(),
      });
      const safeName = vars.memberName || 'Official Volunteer';
      const plainTextBody = [
        `Hi ${safeName},`,
        '',
        'We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.',
        '',
        'Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.',
        '',
        'With profound gratitude and appreciation for your dedicated service,',
        '',
        'Pari Desai',
        'Founder & President, All Hearts United for Health',
        '',
        '--- Attached PDF Certificate Preview ---',
        cert.renderedPlainText,
      ].join('\n');
      const safeNameHtml = safeName
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
      const htmlBody = `<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;border:1px solid #EBD8CE;border-radius:10px;">
  <p style="margin:0 0 16px 0;">Hi ${safeNameHtml},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.</p>
  <p style="margin:0 0 16px 0;">Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.</p>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation for your dedicated service,</p>
  <p style="margin:0 0 16px 0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
  <p style="margin:0;padding:10px 12px;background:#FBF4E8;border:1px solid #C7A680;border-radius:8px;font-size:12px;color:#5E4231;">📎 Attachment: <strong>${cert.suggestedFileBase}.pdf</strong> (Official Volunteer Welcome Certificate)</p>
</div>`;
      return {
        recipient: vars.memberEmail,
        subject: 'Welcome to the All Hearts United Family!',
        plainTextBody,
        htmlBody,
        resolvedVariables: cert.resolvedVariables,
      };
    },
  },
  {
    id: 'cert_individual_hours',
    title: '12. Individual Volunteer Certificate (Goal / Milestone)',
    channel: 'Certificates',
    audience: `Member + CC ${ADMIN_EMAIL}`,
    cadence: 'Immediate on Reaching Service Goal or 50/100/250/500h Milestone',
    triggerCondition:
      'Automatically emails the original verbatim "Individual Volunteer Certificate" with printable HTML attachment whenever verified hours reach a member’s personal service goal or cross a 50/100/250/500-hour milestone.',
    variables: [
      { key: '{{VolunteerName}}', description: 'Volunteer full name', exampleValue: 'Jane Doe' },
      { key: '{{Hours}}', description: 'Certified cumulative hours earned', exampleValue: '50' },
      { key: '{{Date Issued}}', description: 'Formatted issue date', exampleValue: formatCertificateDate() },
    ],
    scenarios: [
      { id: 'goal_40', label: 'Personal Goal Reached (40h)', overrides: { certificateHours: 40 } },
      { id: 'milestone_100', label: '100-Hour National Milestone', overrides: { certificateHours: 100 } },
    ],
    render: (vars) => {
      const cert = buildCertificateContent({
        templateId: 'individual_hours',
        volunteerName: vars.memberName,
        hours: vars.certificateHours,
        dateIssued: formatCertificateDate(),
      });
      const payload = buildCertificateEmailPayload(cert, {
        triggerNote: `Congratulations on reaching ${cert.resolvedVariables['{{Hours}}']} verified hours! Here is your Individual Volunteer Certificate.`,
      });
      return {
        recipient: vars.memberEmail,
        cc: ADMIN_EMAIL,
        subject: payload.subject,
        plainTextBody: payload.text,
        htmlBody: payload.html,
        resolvedVariables: cert.resolvedVariables,
      };
    },
  },
  {
    id: 'cert_chapter_recognition',
    title: '13. Chapter Recognition & Milestone Certificate Email',
    channel: 'Certificates',
    audience: 'Chapter Founder & President',
    cadence: 'Immediate on Chapter Approval or Milestone Award',
    triggerCondition:
      'Automatically sends the original verbatim "Official Chapter Recognition" certificate when a chapter application is approved, plus "Chapter Milestone Certificate" for 50/100/250/500 collective chapter hours.',
    variables: [
      { key: '{{ChapterName}}', description: 'Approved chapter name', exampleValue: 'Apex North Carolina Chapter' },
      { key: '{{LeaderName}}', description: 'Founder & Chapter President name', exampleValue: 'Gaurav Talanki Girish' },
      { key: '{{Hours}}', description: 'Collective hours (Chapter Milestone only)', exampleValue: '50' },
      { key: '{{Date Issued}}', description: 'Formatted issue date', exampleValue: formatCertificateDate() },
    ],
    scenarios: [
      {
        id: 'chapter_welcome_scn',
        label: 'Official Chapter Recognition',
        overrides: { chapterCertificateMode: 'chapter_welcome' },
      },
      {
        id: 'chapter_milestone_scn',
        label: 'Chapter Milestone (100h)',
        overrides: { chapterCertificateMode: 'chapter_milestone', certificateHours: 100 },
      },
    ],
    render: (vars) => {
      const cert = buildCertificateContent({
        templateId: vars.chapterCertificateMode,
        chapterName: vars.chapterName,
        leaderName: vars.leaderName,
        hours: vars.certificateHours,
        dateIssued: formatCertificateDate(),
      });
      const payload = buildCertificateEmailPayload(cert, {
        triggerNote:
          vars.chapterCertificateMode === 'chapter_welcome'
            ? `Congratulations! ${vars.chapterName} is now officially recognized by All Hearts United for Health.`
            : `Congratulations to ${vars.chapterName} on passing ${cert.resolvedVariables['{{Hours}}']} collective service hours!`,
      });
      return {
        recipient: vars.memberEmail,
        cc: ADMIN_EMAIL,
        subject: payload.subject,
        plainTextBody: payload.text,
        htmlBody: payload.html,
        resolvedVariables: cert.resolvedVariables,
      };
    },
  },
];
