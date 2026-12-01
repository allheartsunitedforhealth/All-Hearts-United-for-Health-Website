import { FOUNDER_NAME, ORG_FULL_NAME } from './cardioDomain.ts';

export type CertificateTemplateId =
  | 'volunteer_welcome'
  | 'individual_hours'
  | 'chapter_welcome'
  | 'chapter_milestone';

export interface CertificateTemplateSpec {
  id: CertificateTemplateId;
  label: string;
  shortLabel: string;
  audience: 'Individual' | 'Chapter';
  badgeTitle: string;
  leadIn: string;
  requiredPlaceholders: Array<
    '{{VolunteerName}}' | '{{ChapterName}}' | '{{LeaderName}}' | '{{Hours}}' | '{{Date Issued}}'
  >;
  rawTemplateText: string;
  description: string;
}

export const CERTIFICATE_SIGNATURE_LINE = `${FOUNDER_NAME} | | President & Founder`;

export const CERTIFICATE_TEMPLATES: CertificateTemplateSpec[] = [
  {
    id: 'volunteer_welcome',
    label: 'Official Volunteer Welcome (Individuals)',
    shortLabel: 'Volunteer Welcome',
    audience: 'Individual',
    badgeTitle: 'Official Volunteer Welcome',
    leadIn: 'This certificate is presented to:',
    requiredPlaceholders: ['{{VolunteerName}}', '{{Date Issued}}'],
    description:
      'Presented to new individual volunteers welcoming them as an official volunteer of All Hearts United for Health.',
    rawTemplateText: [
      'Official Volunteer Welcome',
      'This certificate is presented to:',
      '{{VolunteerName}}',
      'To formally welcome you as an official volunteer of All Hearts United for Health.',
      'Thank you for your commitment to heart health advocacy, education, and global community service.',
      '{{Date Issued}}',
      'Date Issued',
      CERTIFICATE_SIGNATURE_LINE,
    ].join('\n'),
  },
  {
    id: 'individual_hours',
    label: 'Individual Volunteer Certificate (Certified Hours)',
    shortLabel: 'Individual Hours',
    audience: 'Individual',
    badgeTitle: 'Individual Volunteer Certificate',
    leadIn: 'Proudly Presented To:',
    requiredPlaceholders: ['{{VolunteerName}}', '{{Hours}}', '{{Date Issued}}'],
    description:
      'Recognizes outstanding dedication and certified cumulative service hours contributed to our healthcare mission.',
    rawTemplateText: [
      'Proudly Presented To:',
      '{{VolunteerName}}',
      'For outstanding dedication and certified service contributing a total of {{Hours}} hours to our healthcare mission.',
      '{{Date Issued}}',
      'Date Issued',
      CERTIFICATE_SIGNATURE_LINE,
    ].join('\n'),
  },
  {
    id: 'chapter_welcome',
    label: 'Official Chapter Recognition (Chapters)',
    shortLabel: 'Chapter Recognition',
    audience: 'Chapter',
    badgeTitle: 'Official Chapter Recognition',
    leadIn: 'This chapter is granted to',
    requiredPlaceholders: ['{{ChapterName}}', '{{LeaderName}}', '{{Date Issued}}'],
    description:
      'Granted to an officially approved chapter and its Founder & Chapter President to promote cardiovascular wellness.',
    rawTemplateText: [
      'Official Chapter Recognition',
      'This chapter is granted to',
      '{{ChapterName}}',
      'Under the leadership of Founder & Chapter President:',
      '{{LeaderName}}',
      'To promote cardiovascular wellness, community service, and health education in their region.',
      '{{Date Issued}}',
      'Date Issued',
      CERTIFICATE_SIGNATURE_LINE,
    ].join('\n'),
  },
  {
    id: 'chapter_milestone',
    label: 'Chapter Milestone Certificate (Collective Hours)',
    shortLabel: 'Chapter Milestone',
    audience: 'Chapter',
    badgeTitle: 'Chapter Milestone Certificate',
    leadIn: 'Formally Awarded To The:',
    requiredPlaceholders: [
      '{{ChapterName}}',
      '{{LeaderName}}',
      '{{Hours}}',
      '{{Date Issued}}',
    ],
    description:
      'Awarded to a local chapter and Chapter President upon passing a historic collective service hours milestone.',
    rawTemplateText: [
      'Formally Awarded To The:',
      '{{ChapterName}}',
      'Led by Chapter President {{LeaderName}}, for passing the historic milestone of {{Hours}} collective hours.',
      '{{Date Issued}}',
      'Date Issued',
      CERTIFICATE_SIGNATURE_LINE,
    ].join('\n'),
  },
];

export interface CertificateBuildInput {
  templateId: CertificateTemplateId;
  volunteerName?: string;
  chapterName?: string;
  leaderName?: string;
  hours?: number | string;
  dateIssued?: string;
}

export interface BuiltCertificate {
  templateId: CertificateTemplateId;
  audience: 'Individual' | 'Chapter';
  badgeTitle: string;
  leadIn: string;
  primaryRecipient: string;
  leaderEyebrow?: string;
  leaderName?: string;
  bodyText: string;
  secondaryText?: string;
  dateIssued: string;
  dateLabel: string;
  signatureLine: string;
  organizationName: string;
  resolvedVariables: Record<string, string>;
  renderedPlainText: string;
  suggestedFileBase: string;
}

export function formatCertificateDate(date: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function formatCertificateHours(rawHours?: number | string): string {
  if (typeof rawHours === 'string') {
    const trimmed = rawHours.trim();
    if (!trimmed) return '0';
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed) || parsed < 0) return '0';
    return Number.isInteger(parsed)
      ? String(parsed)
      : parsed.toFixed(1).replace(/\.0$/, '');
  }
  if (typeof rawHours === 'number' && Number.isFinite(rawHours) && rawHours >= 0) {
    return Number.isInteger(rawHours)
      ? String(rawHours)
      : rawHours.toFixed(1).replace(/\.0$/, '');
  }
  return '0';
}

function slugifyFilePart(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'certificate'
  );
}

export function buildCertificateContent(
  input: CertificateBuildInput
): BuiltCertificate {
  const spec =
    CERTIFICATE_TEMPLATES.find((t) => t.id === input.templateId) ||
    CERTIFICATE_TEMPLATES[0];

  const volunteerName =
    (input.volunteerName || '').trim() || 'Official Volunteer';
  const chapterName =
    (input.chapterName || '').trim() || 'All Hearts United Local Chapter';
  const leaderName =
    (input.leaderName || '').trim() || 'Chapter Founder & President';
  const formattedHours = formatCertificateHours(input.hours);
  const dateIssued =
    (input.dateIssued || '').trim() || formatCertificateDate(new Date());

  if (spec.id === 'volunteer_welcome') {
    const bodyText = `To formally welcome you as an official volunteer of ${ORG_FULL_NAME}.`;
    const secondaryText =
      'Thank you for your commitment to heart health advocacy, education, and global community service.';
    const resolvedVariables = {
      '{{VolunteerName}}': volunteerName,
      '{{Date Issued}}': dateIssued,
    };
    return {
      templateId: spec.id,
      audience: spec.audience,
      badgeTitle: spec.badgeTitle,
      leadIn: spec.leadIn,
      primaryRecipient: volunteerName,
      bodyText,
      secondaryText,
      dateIssued,
      dateLabel: 'Date Issued',
      signatureLine: CERTIFICATE_SIGNATURE_LINE,
      organizationName: ORG_FULL_NAME,
      resolvedVariables,
      renderedPlainText: [
        spec.badgeTitle,
        spec.leadIn,
        volunteerName,
        bodyText,
        secondaryText,
        dateIssued,
        'Date Issued',
        CERTIFICATE_SIGNATURE_LINE,
      ].join('\n'),
      suggestedFileBase: `ahu_welcome_certificate_${slugifyFilePart(volunteerName)}`,
    };
  }

  if (spec.id === 'individual_hours') {
    const bodyText = `For outstanding dedication and certified service contributing a total of ${formattedHours} hours to our healthcare mission.`;
    const resolvedVariables = {
      '{{VolunteerName}}': volunteerName,
      '{{Hours}}': formattedHours,
      '{{Date Issued}}': dateIssued,
    };
    return {
      templateId: spec.id,
      audience: spec.audience,
      badgeTitle: spec.badgeTitle,
      leadIn: spec.leadIn,
      primaryRecipient: volunteerName,
      bodyText,
      dateIssued,
      dateLabel: 'Date Issued',
      signatureLine: CERTIFICATE_SIGNATURE_LINE,
      organizationName: ORG_FULL_NAME,
      resolvedVariables,
      renderedPlainText: [
        spec.leadIn,
        volunteerName,
        bodyText,
        dateIssued,
        'Date Issued',
        CERTIFICATE_SIGNATURE_LINE,
      ].join('\n'),
      suggestedFileBase: `ahu_volunteer_certificate_${slugifyFilePart(volunteerName)}_${formattedHours}h`,
    };
  }

  if (spec.id === 'chapter_welcome') {
    const leaderEyebrow = 'Under the leadership of Founder & Chapter President:';
    const bodyText =
      'To promote cardiovascular wellness, community service, and health education in their region.';
    const resolvedVariables = {
      '{{ChapterName}}': chapterName,
      '{{LeaderName}}': leaderName,
      '{{Date Issued}}': dateIssued,
    };
    return {
      templateId: spec.id,
      audience: spec.audience,
      badgeTitle: spec.badgeTitle,
      leadIn: spec.leadIn,
      primaryRecipient: chapterName,
      leaderEyebrow,
      leaderName,
      bodyText,
      dateIssued,
      dateLabel: 'Date Issued',
      signatureLine: CERTIFICATE_SIGNATURE_LINE,
      organizationName: ORG_FULL_NAME,
      resolvedVariables,
      renderedPlainText: [
        spec.badgeTitle,
        spec.leadIn,
        chapterName,
        leaderEyebrow,
        leaderName,
        bodyText,
        dateIssued,
        'Date Issued',
        CERTIFICATE_SIGNATURE_LINE,
      ].join('\n'),
      suggestedFileBase: `ahu_chapter_recognition_${slugifyFilePart(chapterName)}`,
    };
  }

  const bodyText = `Led by Chapter President ${leaderName}, for passing the historic milestone of ${formattedHours} collective hours.`;
  const resolvedVariables = {
    '{{ChapterName}}': chapterName,
    '{{LeaderName}}': leaderName,
    '{{Hours}}': formattedHours,
    '{{Date Issued}}': dateIssued,
  };
  return {
    templateId: spec.id,
    audience: 'Chapter',
    badgeTitle: spec.badgeTitle,
    leadIn: spec.leadIn,
    primaryRecipient: chapterName,
    bodyText,
    dateIssued,
    dateLabel: 'Date Issued',
    signatureLine: CERTIFICATE_SIGNATURE_LINE,
    organizationName: ORG_FULL_NAME,
    resolvedVariables,
    renderedPlainText: [
      spec.leadIn,
      chapterName,
      bodyText,
      dateIssued,
      'Date Issued',
      CERTIFICATE_SIGNATURE_LINE,
    ].join('\n'),
    suggestedFileBase: `ahu_chapter_milestone_${slugifyFilePart(chapterName)}_${formattedHours}h`,
  };
}

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildCertificatePrintableHtml(cert: BuiltCertificate): string {
  const leaderHtml = cert.leaderName
    ? `<p style="margin:14px 0 4px 0;font-size:13px;letter-spacing:0.4px;color:#6D4C37;">${escapeHtml(
        cert.leaderEyebrow || 'Founder & Chapter President:'
      )}</p>
       <p style="margin:0 0 14px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:26px;font-weight:700;color:#4A2816;">${escapeHtml(
         cert.leaderName
       )}</p>`
    : '';

  const secondaryHtml = cert.secondaryText
    ? `<p style="margin:10px auto 0 auto;max-width:660px;font-size:14px;line-height:1.65;color:#5E4231;">${escapeHtml(
        cert.secondaryText
      )}</p>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(cert.badgeTitle)} — ${escapeHtml(cert.primaryRecipient)}</title>
  <style>
    @page { size: landscape; margin: 0.4in; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: #EFE2CE;
      font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
      color: #2E1A10;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
    }
    .print-bar {
      margin-bottom: 18px;
      display: flex;
      gap: 10px;
    }
    .print-btn {
      background: #5C3A21;
      color: #FCF7EE;
      border: none;
      padding: 10px 18px;
      border-radius: 8px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .sheet {
      width: 100%;
      max-width: 980px;
      background: #F6EBDC;
      border: 8px solid #4E2E1D;
      padding: 12px;
      box-shadow: 0 20px 50px rgba(46, 26, 16, 0.18);
    }
    .mid-frame {
      border: 2px solid #9E734B;
      padding: 8px;
      background: #F6EBDC;
    }
    .inner-frame {
      border: 1.5px solid #C7A680;
      background: #FBF4E8;
      padding: 42px 52px;
      text-align: center;
      position: relative;
    }
    @media print {
      body { background: #FFFFFF; padding: 0; }
      .print-bar { display: none; }
      .sheet { box-shadow: none; max-width: 100%; }
    }
  </style>
</head>
<body>
  <div class="print-bar">
    <button type="button" class="print-btn" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <main class="sheet">
    <div class="mid-frame">
      <div class="inner-frame">
        <div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-bottom:14px;">
          <svg width="46" height="38" viewBox="0 0 92 78" fill="none" aria-hidden="true">
            <path d="M29 66C14 55 6 43 6 29C6 18 14.5 10 25 10C31.5 10 37 13.5 40 19C43 13.5 48.5 10 55 10C65.5 10 74 18 74 29C74 43 66 55 51 66L40 73L29 66Z" fill="#FB95AF" stroke="#4E2E1D" stroke-width="5.5" stroke-linejoin="round"/>
            <path d="M51 63C40 54 34 45 34 34C34 25.5 40.5 19.5 48.5 19.5C53.5 19.5 58 22 60.5 26.5C63 22 67.5 19.5 72.5 19.5C80.5 19.5 87 25.5 87 34C87 45 81 54 70 63L60.5 69L51 63Z" fill="#D43B35" stroke="#4E2E1D" stroke-width="5" stroke-linejoin="round"/>
          </svg>
          <span style="font-size:12px;font-weight:700;letter-spacing:2.4px;text-transform:uppercase;color:#6E4427;">
            ${escapeHtml(cert.organizationName)}
          </span>
        </div>

        <h1 style="margin:0 0 10px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:38px;font-weight:700;color:#2E1A10;letter-spacing:0.4px;">
          ${escapeHtml(cert.badgeTitle)}
        </h1>
        <div style="width:120px;height:2px;background:#9E734B;margin:0 auto 18px auto;"></div>

        <p style="margin:0 0 10px 0;font-size:13px;letter-spacing:1.4px;text-transform:uppercase;color:#6D4C37;font-weight:600;">
          ${escapeHtml(cert.leadIn)}
        </p>

        <div style="margin:0 auto 14px auto;max-width:680px;padding-bottom:10px;border-bottom:2px solid #8B5E3C;">
          <p style="margin:0;font-family:'Cormorant Garamond',Georgia,serif;font-size:42px;font-weight:700;color:#4A2816;line-height:1.15;">
            ${escapeHtml(cert.primaryRecipient)}
          </p>
        </div>

        ${leaderHtml}

        <p style="margin:14px auto 0 auto;max-width:680px;font-size:16px;line-height:1.65;color:#382216;font-weight:500;">
          ${escapeHtml(cert.bodyText)}
        </p>

        ${secondaryHtml}

        <div style="margin-top:42px;display:flex;justify-content:space-between;align-items:flex-end;gap:32px;padding-top:16px;">
          <div style="flex:1;text-align:center;">
            <p style="margin:0 0 6px 0;font-size:15px;font-weight:600;color:#2E1A10;">${escapeHtml(
              cert.dateIssued
            )}</p>
            <div style="height:1px;background:#5C3A21;max-width:220px;margin:0 auto 6px auto;"></div>
            <p style="margin:0;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#6D4C37;font-weight:600;">${escapeHtml(
              cert.dateLabel
            )}</p>
          </div>
          <div style="flex:1;text-align:center;">
            <p style="margin:0 0 6px 0;font-family:'Cormorant Garamond',Georgia,serif;font-size:22px;font-weight:700;font-style:italic;color:#4A2816;">
              ${escapeHtml(FOUNDER_NAME)}
            </p>
            <div style="height:1px;background:#5C3A21;max-width:280px;margin:0 auto 6px auto;"></div>
            <p style="margin:0;font-size:11px;letter-spacing:0.8px;color:#6D4C37;font-weight:600;">
              ${escapeHtml(cert.signatureLine)}
            </p>
          </div>
        </div>
      </div>
    </div>
  </main>
</body>
</html>`;
}

export interface CertificateTriggerResult {
  shouldIssueIndividualCertificate: boolean;
  reason: 'goal_reached' | 'milestone_reached' | 'goal_and_milestone_reached' | null;
  reachedMilestones: number[];
  newlyReachedGoal: boolean;
  awardedHoursDisplay: number;
}

export const DEFAULT_MILESTONE_THRESHOLDS = [50, 100, 250, 500] as const;

export function detectNewlyReachedGoalOrMilestones(params: {
  prevVerifiedHours: number;
  nextVerifiedHours: number;
  goalHours?: number | null;
  milestoneThresholds?: readonly number[];
}): CertificateTriggerResult {
  const prev = Math.max(0, Number(params.prevVerifiedHours) || 0);
  const next = Math.max(0, Number(params.nextVerifiedHours) || 0);
  const thresholds = params.milestoneThresholds || DEFAULT_MILESTONE_THRESHOLDS;

  if (next <= prev) {
    return {
      shouldIssueIndividualCertificate: false,
      reason: null,
      reachedMilestones: [],
      newlyReachedGoal: false,
      awardedHoursDisplay: Math.round(next * 100) / 100,
    };
  }

  const reachedMilestones = thresholds.filter((tier) => prev < tier && next >= tier);
  const goal = Number(params.goalHours);
  const newlyReachedGoal =
    Number.isFinite(goal) && goal > 0 && prev < goal && next >= goal;

  let reason: CertificateTriggerResult['reason'] = null;
  if (newlyReachedGoal && reachedMilestones.length > 0) {
    reason = 'goal_and_milestone_reached';
  } else if (reachedMilestones.length > 0) {
    reason = 'milestone_reached';
  } else if (newlyReachedGoal) {
    reason = 'goal_reached';
  }

  return {
    shouldIssueIndividualCertificate: newlyReachedGoal || reachedMilestones.length > 0,
    reason,
    reachedMilestones,
    newlyReachedGoal,
    awardedHoursDisplay: Math.round(next * 100) / 100,
  };
}

export function buildCertificateEmailPayload(
  cert: BuiltCertificate,
  options?: { triggerNote?: string }
): {
  subject: string;
  text: string;
  html: string;
  attachment: {
    filename: string;
    content: string;
    contentType: string;
  };
} {
  const printableHtml = buildCertificatePrintableHtml(cert);
  const subject = `[Official Certificate] ${cert.badgeTitle} — ${cert.primaryRecipient}`.slice(
    0,
    160
  );
  const introLine = (options?.triggerNote || '').trim();

  const text = [
    introLine || 'Congratulations from All Hearts United for Health!',
    '',
    cert.renderedPlainText,
    '',
    'Open the attached printable certificate sheet in any browser to print or save as PDF.',
  ].join('\n');

  const html = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:660px;margin:0 auto;color:#2E1A10;background:#F6EBDC;padding:24px;border:1px solid #C7A680;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#6E4427;font-weight:700;">All Hearts United for Health · Official Certificate</p>
  <h2 style="margin:0 0 10px 0;font-size:22px;color:#2E1A10;">${escapeHtml(cert.badgeTitle)}</h2>
  ${
    introLine
      ? `<p style="margin:0 0 14px 0;font-size:13px;line-height:1.55;color:#382216;">${escapeHtml(
          introLine
        )}</p>`
      : ''
  }
  <div style="background:#FBF4E8;border:4px solid #4E2E1D;border-radius:10px;padding:6px;margin-bottom:14px;">
    <div style="border:1.5px solid #9E734B;border-radius:6px;padding:22px;text-align:center;">
      <p style="margin:0 0 6px 0;font-size:12px;text-transform:uppercase;letter-spacing:1.1px;color:#6D4C37;font-weight:600;">${escapeHtml(cert.leadIn)}</p>
      <p style="margin:0 0 10px 0;font-family:Georgia,serif;font-size:28px;font-weight:700;color:#4A2816;border-bottom:2px solid #8B5E3C;display:inline-block;padding-bottom:4px;">${escapeHtml(cert.primaryRecipient)}</p>
      ${cert.leaderName ? `<p style="margin:6px 0 8px 0;font-size:13px;color:#6D4C37;">${escapeHtml(cert.leaderEyebrow || 'Founder & Chapter President:')} <strong style="color:#4A2816;">${escapeHtml(cert.leaderName)}</strong></p>` : ''}
      <p style="margin:8px 0 8px 0;font-size:14px;line-height:1.6;color:#382216;">${escapeHtml(cert.bodyText)}</p>
      ${cert.secondaryText ? `<p style="margin:0 0 12px 0;font-size:13px;line-height:1.5;color:#5E4231;">${escapeHtml(cert.secondaryText)}</p>` : ''}
      <p style="margin:12px 0 0 0;font-size:12px;color:#6D4C37;"><strong>${escapeHtml(cert.dateLabel)}:</strong> ${escapeHtml(cert.dateIssued)} · <strong>${escapeHtml(cert.signatureLine)}</strong></p>
    </div>
  </div>
  <p style="margin:0;font-size:12px;color:#5E4231;">A printable / save-as-PDF certificate file (${escapeHtml(cert.suggestedFileBase)}.html) is attached to this email.</p>
</div>`.trim();

  return {
    subject,
    text,
    html,
    attachment: {
      filename: `${cert.suggestedFileBase}.html`,
      content: printableHtml,
      contentType: 'text/html',
    },
  };
}

