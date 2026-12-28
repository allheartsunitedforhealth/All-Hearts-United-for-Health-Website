import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import { GoogleGenAI, Type } from '@google/genai';
import {
  buildCertificateContent,
  buildCertificateEmailPayload,
  detectNewlyReachedGoalOrMilestones,
  formatCertificateDate,
  type CertificateTemplateId,
} from './src/utils/certificates.ts';
import { buildCertificatePdfAttachment } from './server/certificatePdf.ts';
import type {
  AiReviewVerdict,
  AppSessionUser,
  ArcadeGameId,
  EventTypeTag,
  HourCategory,
  HourLog,
  MemberTrack,
  OfficerRole,
  SponsorRecord,
  SuggestionCategory,
  UpcomingEvent,
} from './src/types.ts';
import { ACTIVITY_ALLOTMENTS, isVisualSocialCategory } from './src/utils/cardioDomain.ts';
import {
  canAccessExecutiveAdmin,
  canAccessFunFactPortal,
  canAccessResearchPublishingPortal,
  canCreateOrManageEvents,
  canManageEventAttendance,
  canReviewSubmissionCategory,
  canReviewSuggestionCategory,
  canReviewSuggestions,
  canReviewVolunteerHours,
  canViewMemberDirectory,
  getExecutiveAdminEmails,
  getNotificationRecipientsForSubmission,
  getNotificationRecipientsForSuggestion,
  getOfficerRoleDisplayLabel,
  isAnyOfficerRole,
  normalizeOfficerEmail,
  resolveOfficerAccount,
  resolveOfficerRole,
} from './src/utils/rbac.ts';
import {
  DEFAULT_GOOGLE_FORM_ID,
  extractGoogleFormId,
  normalizeMappedFormFields,
  parseGoogleFormApiResponses,
  parseGoogleFormsCsv,
  type RawGoogleFormResponsePayload,
  type RawGoogleFormSchema,
} from './src/utils/googleFormsSync.ts';
import {
  isNodeTestRuntime,
  isSyntheticTestEmail,
  isSyntheticTestVolunteerRecord,
  TEST_VOLUNTEER_REJECT_MESSAGE,
} from './src/utils/testVolunteerFilter.ts';
import {
  adminUpdateUserRecord,
  appendAuditLog,
  applySubmissionOfficerDecision,
  buildBiweeklyExecutiveReport,
  buildDeterministicReviewFallback,
  computeRetentionAnalytics,
  confirmEventRsvpById,
  countActiveExecutiveAdminAccounts,
  createEmailVerificationCode,
  createOfficerInviteCode,
  deletePublishedWork,
  deleteServerEvent,
  deleteServerSponsor,
  ensureMemberAccountFromSignup,
  findStoredUserByEmail,
  getAdminMemberAccountsSummary,
  getAllOfficerReachableContacts,
  getAllSubmissions,
  getArcadeLeaderboard,
  getAuditLogs,
  getEventById,
  getGoogleFormDashboardData,
  getJoinOverridesMap,
  getNewMembersJoinedList,
  getEventRsvps,
  getFunFacts,
  getOfficerRoster,
  getOrUpdateStoredMemberProfile,
  getPublishedWorks,
  getServerEvents,
  getServerSponsors,
  getSponsorById,
  getSubmissionById,
  getSuggestions,
  getVolunteerEventNotificationRecipients,
  isBiweeklyReportDue,
  issueActionToken,
  loginOrActivateWithEmailCode,
  loginWithEmailPasswordUser,
  markBiweeklyReportSent,
  normalizeSponsorsList,
  saveServerSponsor,
  markEventIdeaAsAdopted,
  promoteFunFact,
  publishWorkFromSubmission,
  recordAnalyticsVisit,
  registerEmailPasswordUser,
  runAdminSignInDiagnostic,
  saveOrUpdateSubmission,
  saveServerEvent,
  saveSuggestionRecord,
  setMemberPasswordUser,
  submitArcadeScore,
  syncMemberJoinToServerStore,
  updateEventRsvpStatusByOfficer,
  updateOfficerRosterConfig,
  updateSuggestionDecision,
  upsertEventRsvp,
  upsertGoogleFormResponses,
  verifyActionToken,
  verifySessionToken,
} from './server/store.ts';
import {
  findPreRegisteredMember,
  normalizeMemberEmail,
} from './src/data/preRegisteredMembers.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const RECIPIENT_EMAIL =
  process.env.NOTIFICATION_RECIPIENT_EMAIL || 'allheartsunited.official@gmail.com';
const SESSION_COOKIE_NAME = 'ahu_sid';

let firebaseProjectId = 'heroic-visitor-cpd8p';
try {
  const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
      projectId?: string;
    };
    if (parsed.projectId) firebaseProjectId = parsed.projectId;
  }
} catch {
  // Use default project ID
}

function getEmailTransportConfig() {
  const host = (process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (process.env.SMTP_USER || '').trim();
  const pass = (process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  return { host, port, user, pass, configured: Boolean(user && pass) };
}

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY || '';
  return Boolean(key && key !== 'MY_GEMINI_API_KEY' && key.trim().length > 10);
}

function getGeminiClient(): GoogleGenAI {
  if (!isGeminiConfigured()) {
    const err = new Error(
      'Gemini AI review is not configured yet (GEMINI_API_KEY missing on server).'
    );
    (err as Error & { code?: string }).code = 'GEMINI_NOT_CONFIGURED';
    throw err;
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

// Public Google x509 certificate cache for Firebase ID token verification
let cachedCerts: Record<string, string> = {};
let certsExpireAt = 0;

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (now < certsExpireAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public verification certificates.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const maxAgeMs = maxAgeMatch ? Number(maxAgeMatch[1]) * 1000 : 3600 * 1000;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpireAt = now + maxAgeMs;
  return cachedCerts;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<AppSessionUser | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const header = JSON.parse(decodeBase64Url(headerB64).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getFirebasePublicCerts();
    const pem = certs[header.kid];
    if (!pem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const validSig = verifier.verify(pem, decodeBase64Url(sigB64));
    if (!validSig) return null;

    const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== firebaseProjectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${firebaseProjectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (payload.iat && payload.iat > nowSec + 300) return null;

    const email = normalizeOfficerEmail(payload.email);
    if (!email || !payload.email_verified) return null;

    const roster = getOfficerRoster();
    const role = resolveOfficerRole(email, roster);
    const preReg = findPreRegisteredMember(email);
    const officerAccount = resolveOfficerAccount(email, roster);

    return {
      uid: payload.sub,
      email,
      displayName: payload.name || preReg?.fullName || officerAccount?.name || 'Heart Member',
      role,
      authProvider: 'google',
      preRegistered: Boolean(preReg),
      memberNumber: preReg?.memberNumber,
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

function parseCookieHeader(cookieHeader?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function isRequestHttps(req: express.Request): boolean {
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || forwardedProto.includes('https');
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const securePart = isRequestHttps(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Max-Age=${365 * 24 * 3600}${securePart}`
  );
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const securePart = isRequestHttps(req) ? '; Secure; SameSite=None; Partitioned' : '; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Max-Age=0${securePart}`
  );
}

function hasValidCookieMutationGuard(req: express.Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD') return true;
  if (req.headers['x-requested-with'] === 'AHU-Client') return true;
  const origin = String(req.headers.origin || '');
  const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!origin || !expectedHost) return false;
  try {
    return new URL(origin).host === expectedHost;
  } catch {
    return false;
  }
}

async function authenticateRequest(req: express.Request): Promise<AppSessionUser | null> {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      // Try server HMAC session token first, then Firebase RS256 ID token
      const serverUser = verifySessionToken(token);
      if (serverUser) return serverUser;
      const firebaseUser = await verifyFirebaseIdToken(token);
      if (firebaseUser) return firebaseUser;
    }
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME];
  if (cookieToken && hasValidCookieMutationGuard(req)) {
    return verifySessionToken(cookieToken);
  }
  return null;
}

function getSafePublicBaseUrl(req: express.Request): string {
  const configured = String(process.env.APP_URL || process.env.PUBLIC_URL || '').trim();
  if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?/.test(configured)) {
    return configured.replace(/\/+$/, '');
  }
  const protoHeader = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const proto = protoHeader === 'http' || protoHeader === 'https' ? protoHeader : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`)
    .split(',')[0]
    .trim();
  const safeHost = rawHost.replace(/[^a-zA-Z0-9.:-]/g, '') || `localhost:${PORT}`;
  return `${proto}://${safeHost}`;
}

function sanitizeSafeHttpOrUploadUrl(raw: unknown, allowUploadPath = false): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (allowUploadPath && /^\/uploads\/[a-zA-Z0-9._-]+$/.test(val)) {
    return val;
  }
  try {
    const parsed = new URL(val);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().slice(0, 500);
    }
  } catch {
    // ignore malformed URLs
  }
  return '';
}

async function sendWebsiteEmail(params: {
  to?: string | string[];
  cc?: string;
  bcc?: string | string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: string | Buffer; contentType?: string }>;
}): Promise<{ emailed: boolean; reason?: string; recipientEmail: string }> {
  const toList = Array.isArray(params.to)
    ? params.to.map((e) => e.trim()).filter(Boolean)
    : [String(params.to || RECIPIENT_EMAIL).trim()].filter(Boolean);
  const bccList = Array.isArray(params.bcc)
    ? params.bcc.map((e) => e.trim()).filter(Boolean)
    : typeof params.bcc === 'string' && params.bcc.trim()
      ? [params.bcc.trim()]
      : [];
  const targetEmail = toList.join(', ') || RECIPIENT_EMAIL;

  const cfg = getEmailTransportConfig();
  if (!cfg.configured) {
    return { emailed: false, reason: 'smtp_not_configured', recipientEmail: targetEmail };
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.port === 465,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
  });

  await transporter.sendMail({
    from: `"All Hearts United for Health" <${cfg.user}>`,
    to: targetEmail,
    cc:
      params.cc &&
      !toList.some((e) => e.toLowerCase() === params.cc!.trim().toLowerCase())
        ? params.cc
        : undefined,
    bcc: bccList.length > 0 ? bccList : undefined,
    replyTo: params.replyTo || undefined,
    subject: params.subject,
    text: params.text,
    html: params.html || undefined,
    attachments: params.attachments || undefined,
  });

  return { emailed: true, recipientEmail: targetEmail };
}

const REMOTE_ACTIVITY_COUNT = ACTIVITY_ALLOTMENTS.filter(
  (a) => a.category !== 'Social Event Attendance'
).length;
const TOTAL_ACTIVITY_COUNT = ACTIVITY_ALLOTMENTS.length;

async function sendAutomatedWelcomeEmail(params: {
  recipientEmail: string;
  memberName: string;
  selectedActivities?: string;
  availability?: string;
  location?: string;
  biweeklyEmailOptIn?: boolean;
  eventReminderOptIn?: boolean;
  sourceLabel?: string;
  notifyFounder?: boolean;
}): Promise<{
  emailed: boolean;
  reason?: string;
  recipientEmail: string;
  subject: string;
  founderNotified?: boolean;
}> {
  const safeEmail = String(params.recipientEmail || '').trim().slice(0, 120);
  const safeName = String(params.memberName || 'Official Volunteer').trim().slice(0, 100);
  const chosenLabel = String(
    params.selectedActivities || 'No Preference (All Volunteer & Research Opportunities)'
  ).slice(0, 350);
  const availLabel = String(
    params.availability || 'Remote / Anytime (No Time Constraints)'
  ).slice(0, 160);
  const safeLocation = String(params.location || '').trim().slice(0, 140);
  const biweeklyOn = params.biweeklyEmailOptIn !== false;
  const eventOn = params.eventReminderOptIn !== false;
  const sourceLabel = String(params.sourceLabel || 'Website Sign-Up').trim().slice(0, 80);

  const welcomeCert = buildCertificateContent({
    templateId: 'volunteer_welcome',
    volunteerName: safeName,
    dateIssued: formatCertificateDate(),
  });
  const welcomeCertPayload = buildCertificateEmailPayload(welcomeCert);
  let certAttachment: { filename: string; content: string | Buffer; contentType: string } =
    welcomeCertPayload.attachment;
  try {
    certAttachment = await buildCertificatePdfAttachment(welcomeCert);
  } catch (pdfErr) {
    console.warn('PDF certificate generation failed; falling back to printable HTML:', pdfErr);
  }

  const subject = 'Welcome to the All Hearts United Family!';

  const welcomeHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;">
  <p style="margin:0 0 16px 0;">Hi ${escapeHtml(safeName)},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.</p>
  <p style="margin:0 0 16px 0;">Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.</p>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation for your dedicated service,</p>
  <p style="margin:0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
</div>`.trim();

  const welcomeText = [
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
  ].join('\n');

  const welcomeRes = await sendWebsiteEmail({
    to: safeEmail,
    subject,
    text: welcomeText,
    html: welcomeHtml,
    replyTo: RECIPIENT_EMAIL,
    attachments: [certAttachment],
  });

  let founderNotified = false;
  if (params.notifyFounder && safeEmail.toLowerCase() !== RECIPIENT_EMAIL.toLowerCase()) {
    try {
      const founderRes = await sendWebsiteEmail({
        to: RECIPIENT_EMAIL,
        subject: `[New Member Sign-Up] ${safeName} (${sourceLabel})`,
        text: [
          `A new member joined All Hearts United for Health via ${sourceLabel}.`,
          `Name: ${safeName}`,
          `Email: ${safeEmail}`,
          ...(safeLocation ? [`Location: ${safeLocation}`] : []),
          `Selected Activities: ${chosenLabel}`,
          `Welcome Email Delivered: ${welcomeRes.emailed ? 'Yes' : `No (${welcomeRes.reason || 'smtp_not_configured'})`}`,
        ].join('\n'),
        html: `
<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#801824;font-weight:700;">All Hearts United · New Member Sign-Up</p>
  <h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(safeName)} joined via ${escapeHtml(sourceLabel)}</h2>
  <p style="margin:0 0 6px 0;font-size:13px;"><b>Email:</b> ${escapeHtml(safeEmail)}</p>
  ${safeLocation ? `<p style="margin:0 0 6px 0;font-size:13px;"><b>Location:</b> ${escapeHtml(safeLocation)}</p>` : ''}
  <p style="margin:0 0 6px 0;font-size:13px;"><b>Activities:</b> ${escapeHtml(chosenLabel)}</p>
  <p style="margin:12px 0 0 0;font-size:11px;color:#5E514C;">Welcome email status: ${welcomeRes.emailed ? 'Delivered to inbox' : escapeHtml(welcomeRes.reason || 'queued')}</p>
</div>`,
        replyTo: safeEmail,
      });
      founderNotified = founderRes.emailed;
    } catch (founderErr) {
      console.warn('Founder signup alert skipped:', founderErr);
    }
  }

  return {
    emailed: welcomeRes.emailed,
    reason: welcomeRes.reason,
    recipientEmail: welcomeRes.recipientEmail,
    subject,
    founderNotified,
  };
}

async function maybeAutoEmailMilestoneCertificate(params: {
  recipientEmail: string;
  memberName: string;
  memberUid?: string;
  submissionId: string;
  wasAlreadyVerified: boolean;
}): Promise<{
  triggered: boolean;
  emailed: boolean;
  reason?: string;
  hoursAwarded?: number;
  triggerReason?: 'goal_reached' | 'milestone_reached' | 'goal_and_milestone_reached' | null;
}> {
  const safeEmail = params.recipientEmail.trim().toLowerCase();
  if (params.wasAlreadyVerified || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeEmail)) {
    return { triggered: false, emailed: false };
  }

  const allSubs = getAllSubmissions();
  let prevVerified = 0;
  let nextVerified = 0;
  for (const s of allSubs) {
    const sEmail = (s.memberEmail || s.submitterEmail || '').trim().toLowerCase();
    const matchesMember =
      (sEmail && sEmail === safeEmail) || (params.memberUid && s.uid && s.uid === params.memberUid);
    if (!matchesMember || s.status !== 'verified') continue;
    const hrs = Number(s.hours) || 0;
    nextVerified += hrs;
    if (s.id !== params.submissionId) {
      prevVerified += hrs;
    }
  }
  prevVerified = Math.round(prevVerified * 100) / 100;
  nextVerified = Math.round(nextVerified * 100) / 100;

  const storedUser = findStoredUserByEmail(safeEmail);
  const trigger = detectNewlyReachedGoalOrMilestones({
    prevVerifiedHours: prevVerified,
    nextVerifiedHours: nextVerified,
    goalHours: storedUser?.goalHours,
  });

  if (!trigger.shouldIssueIndividualCertificate || !trigger.reason) {
    return { triggered: false, emailed: false };
  }

  const cert = buildCertificateContent({
    templateId: 'individual_hours',
    volunteerName: params.memberName || storedUser?.displayName || 'Official Volunteer',
    hours: trigger.awardedHoursDisplay,
    dateIssued: formatCertificateDate(),
  });
  const reasonLine =
    trigger.reason === 'goal_and_milestone_reached'
      ? `Congratulations on reaching both your service goal and an official milestone (${cert.resolvedVariables['{{Hours}}']} verified hours)!`
      : trigger.reason === 'milestone_reached'
        ? `Congratulations on reaching the ${cert.resolvedVariables['{{Hours}}']}-hour verified service milestone!`
        : `Congratulations on reaching your personal service goal of ${cert.resolvedVariables['{{Hours}}']} verified hours!`;

  const emailPayload = buildCertificateEmailPayload(cert, { triggerNote: reasonLine });
  let certAttachment: { filename: string; content: string | Buffer; contentType: string } =
    emailPayload.attachment;
  try {
    certAttachment = await buildCertificatePdfAttachment(cert);
  } catch (pdfErr) {
    console.warn('Milestone PDF certificate generation failed; falling back to HTML:', pdfErr);
  }

  const sendRes = await sendWebsiteEmail({
    to: safeEmail,
    subject: emailPayload.subject,
    text: emailPayload.text,
    html: emailPayload.html,
    replyTo: RECIPIENT_EMAIL,
    attachments: [certAttachment],
  });

  return {
    triggered: true,
    emailed: sendRes.emailed,
    reason: sendRes.reason,
    hoursAwarded: trigger.awardedHoursDisplay,
    triggerReason: trigger.reason,
  };
}

function escapeHtml(text: string): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildServerReviewEmailHtml(params: {
  approved: boolean;
  memberName: string;
  opportunityTitle: string;
  category: string;
  hours: number;
  summary: string;
  violatedRules: string[];
  personalizedBody: string;
  statusHeading?: string;
}): string {
  const accent = params.approved ? '#14532D' : '#801824';
  const heading =
    params.statusHeading ||
    (params.approved
      ? `+${params.hours.toFixed(2)} Service Hours Verified`
      : 'Action Needed: Project Submission Not Approved Yet');
  const rulesBlock =
    params.violatedRules.length > 0
      ? `<p style="margin:14px 0 6px 0;font-size:13px;font-weight:700;color:#1D1716;">Guidelines / Revision Checklist:</p>
         <ul style="margin:0 0 14px 18px;padding:0;font-size:13px;line-height:1.5;color:#5E514C;">
           ${params.violatedRules.map((r) => `<li style="margin-bottom:5px;">${escapeHtml(r)}</li>`).join('')}
         </ul>`
      : '';

  return `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${accent};font-weight:700;">All Hearts United for Health · Review Update</p>
  <h2 style="margin:0 0 12px 0;font-size:20px;color:#1D1716;">${escapeHtml(heading)}</h2>
  <p style="margin:0 0 10px 0;font-size:13px;color:#5E514C;">
    Member: <b>${escapeHtml(params.memberName)}</b> · Project: <b>${escapeHtml(params.opportunityTitle)}</b> (${escapeHtml(params.category)})
  </p>
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid ${accent};padding:14px 16px;border-radius:8px;margin-bottom:14px;">
    <p style="margin:0 0 8px 0;font-size:13px;line-height:1.6;color:#1D1716;white-space:pre-line;">${escapeHtml(params.personalizedBody)}</p>
    <p style="margin:0;font-size:12px;color:#5E514C;"><b>Review Summary:</b> ${escapeHtml(params.summary)}</p>
  </div>
  ${rulesBlock}
  <p style="margin:14px 0 0 0;font-size:12px;color:#5E514C;">
    With gratitude,<br/>
    <b>All Hearts United Officer &amp; Research Team</b> · ${escapeHtml(RECIPIENT_EMAIL)}
  </p>
</div>`.trim();
}

function buildOfficerActionEmailHtml(params: {
  submission: HourLog;
  portalUrl: string;
  approveUrl: string;
  denyUrl: string;
  approveLabel: string;
  denyLabel: string;
  routeKind: 'research' | 'volunteer';
}): string {
  const sub = params.submission;
  const merits = sub.meritsVolunteerHours !== false;
  const flags = sub.automatedFlags || [];
  const denialReasons = sub.suggestedDenialReasons || [];
  const badgeColor = merits ? '#14532D' : '#801824';
  const badgeBg = merits ? '#ECFDF5' : '#FFF1F2';

  const submitterEmailSafe = escapeHtml(sub.memberEmail || sub.submitterEmail || '');

  return `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:680px;margin:0 auto;background:#FFF9F6;border:1px solid #EBD8CE;border-radius:12px;padding:24px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">
    All Hearts United · ${params.routeKind === 'research' ? 'Research & Publishing Officer Review' : 'Volunteer Hours Officer Review'}
  </p>
  <h2 style="margin:0 0 10px 0;font-size:21px;color:#1D1716;">${escapeHtml(sub.opportunityTitle)}</h2>
  <p style="margin:0 0 14px 0;font-size:13px;color:#5E514C;">
    Submitted by <b>${escapeHtml(sub.memberName)}</b> (<a href="mailto:${submitterEmailSafe}" style="color:#801824;font-weight:600;">${submitterEmailSafe}</a>) · Category: <b>${escapeHtml(sub.category)}</b> · Requested: <b>${sub.hours.toFixed(2)} hrs</b> (Adjust final awarded hours in the Officer Portal)
    ${sub.competitionTitle ? `<br/>Competition Entry: <b style="color:#801824;">${escapeHtml(sub.competitionTitle)}</b>` : ''}
    ${
      sub.instagramOptIn
        ? `<br/>Official Socials Opt-In (Instagram, YouTube &amp; TikTok): <b style="color:${sub.copyrightTermsAccepted ? '#14532D' : '#801824'};">${sub.copyrightTermsAccepted ? 'Yes · Copyright & Likeness Release Accepted' : 'Opted in (Release missing)'}</b>`
        : ''
    }
  </p>

  <div style="background:${badgeBg};border:1px solid ${badgeColor};border-radius:10px;padding:14px 16px;margin-bottom:14px;">
    <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;text-transform:uppercase;color:${badgeColor};">
      AI Evaluation: ${merits ? 'Meets Guidelines — Merits Volunteer Hours' : 'Flagged — Requirements May Not Be Met'}
    </p>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#1D1716;">${escapeHtml(sub.aiOverview || sub.aiFeedback || 'Pending manual officer inspection.')}</p>
  </div>

  ${
    flags.length > 0
      ? `<div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #801824;border-radius:8px;padding:12px 14px;margin-bottom:14px;">
          <p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:#801824;">Automated Requirement Flags:</p>
          <ul style="margin:0 0 10px 18px;padding:0;font-size:13px;color:#1D1716;">
            ${flags.map((f) => `<li style="margin-bottom:4px;">${escapeHtml(f)}</li>`).join('')}
          </ul>
          ${
            denialReasons.length > 0
              ? `<p style="margin:0 0 6px 0;font-size:12px;font-weight:700;color:#5E514C;">Suggested Denial Reasons (Officer decides final verdict):</p>
                 <ul style="margin:0 0 0 18px;padding:0;font-size:12px;color:#5E514C;">
                   ${denialReasons.map((r) => `<li style="margin-bottom:3px;">${escapeHtml(r)}</li>`).join('')}
                 </ul>`
              : ''
          }
        </div>`
      : ''
  }

  ${
    sub.submissionText
      ? `<div style="background:#FFFFFF;border:1px solid #EBD8CE;border-radius:8px;padding:12px 14px;margin-bottom:14px;">
           <p style="margin:0 0 6px 0;font-size:11px;font-weight:700;text-transform:uppercase;color:#5E514C;">Submitted Excerpt</p>
           <p style="margin:0;font-size:12px;line-height:1.55;color:#1D1716;white-space:pre-line;">${escapeHtml(sub.submissionText.slice(0, 750))}${sub.submissionText.length > 750 ? '…' : ''}</p>
         </div>`
      : ''
  }

  <div style="margin:18px 0 14px 0;">
    <a href="${escapeHtml(params.approveUrl)}" style="display:inline-block;background:#14532D;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:8px;margin-right:10px;margin-bottom:8px;">✓ ${escapeHtml(params.approveLabel)}</a>
    <a href="${escapeHtml(params.denyUrl)}" style="display:inline-block;background:#801824;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:8px;margin-right:10px;margin-bottom:8px;">✕ ${escapeHtml(params.denyLabel)}</a>
    <a href="${escapeHtml(params.portalUrl)}" style="display:inline-block;background:#FFF5F8;color:#801824;border:1px solid #C93262;text-decoration:none;font-weight:700;font-size:13px;padding:10px 16px;border-radius:8px;margin-bottom:8px;">View Full Submission in Officer Portal →</a>
  </div>

  <p style="margin:0;font-size:11px;color:#5E514C;">
    Your officer decision is logged with your name and timestamp. Final decision always rests with you.
  </p>
</div>`.trim();
}

function renderBrandedHtmlOutcome(params: {
  title: string;
  subtitle: string;
  body: string;
  accentHex?: string;
}): string {
  const accent = params.accentHex || '#801824';
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(params.title)} — All Hearts United</title>
</head>
<body style="margin:0;padding:24px;background:#FFF9F6;color:#1D1716;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <div style="max-width:560px;margin:40px auto;background:#FFFFFF;border:1px solid #EBD8CE;border-radius:16px;padding:28px;box-shadow:0 8px 28px rgba(128,24,36,0.08);">
    <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:1.4px;text-transform:uppercase;color:${accent};font-weight:700;">All Hearts United for Health</p>
    <h1 style="margin:0 0 8px 0;font-size:24px;color:#1D1716;">${escapeHtml(params.title)}</h1>
    <p style="margin:0 0 14px 0;font-size:14px;font-weight:600;color:${accent};">${escapeHtml(params.subtitle)}</p>
    <p style="margin:0 0 22px 0;font-size:14px;line-height:1.6;color:#5E514C;">${escapeHtml(params.body)}</p>
    <a href="/" style="display:inline-block;background:#801824;color:#FFFFFF;text-decoration:none;font-weight:600;font-size:14px;padding:11px 18px;border-radius:8px;">Return to All Hearts United</a>
  </div>
</body>
</html>`;
}

async function sendAutomatedSubmissionEmails(params: {
  baseUrl: string;
  submission: HourLog;
}): Promise<{
  memberEmailed: boolean;
  officerEmailed: boolean;
  officerRecipients: string[];
}> {
  const { submission, baseUrl } = params;
  const roster = getOfficerRoster();
  const routing = getNotificationRecipientsForSubmission(submission.category, roster);

  const portalUrl = `${baseUrl}/#officer-portal?submission=${encodeURIComponent(submission.id)}`;
  const targetOfficerEmail = routing.emails[0] || RECIPIENT_EMAIL;

  let officerEmailed = false;
  for (const officerEmail of routing.emails) {
    const approveToken = issueActionToken({
      kind: 'review_decision',
      submissionId: submission.id,
      decision: 'verified',
      recipientEmail: officerEmail,
    });
    const denyToken = issueActionToken({
      kind: 'review_decision',
      submissionId: submission.id,
      decision: 'denied',
      recipientEmail: officerEmail,
    });
    const approveUrl = `${baseUrl}/api/review/email-action?token=${encodeURIComponent(approveToken)}`;
    const denyUrl = `${baseUrl}/api/review/email-action?token=${encodeURIComponent(denyToken)}`;

    const html = buildOfficerActionEmailHtml({
      submission,
      portalUrl,
      approveUrl,
      denyUrl,
      approveLabel: routing.actionApproveLabel,
      denyLabel: routing.actionDenyLabel,
      routeKind: routing.routeKind,
    });

    const text = [
      `All Hearts United — ${routing.routeKind === 'research' ? 'Research Submission' : 'Volunteer Hours'} Review`,
      `Title: ${submission.opportunityTitle}`,
      `Member: ${submission.memberName} (${submission.memberEmail || submission.submitterEmail || ''})`,
      `Category: ${submission.category} | Requested Hours: ${submission.hours.toFixed(2)}`,
      ...(submission.competitionTitle ? [`Competition: ${submission.competitionTitle}`] : []),
      ...(submission.instagramOptIn
        ? [
            `Official Socials Opt-In (IG/YT/TT): Yes (Copyright & Likeness Release Accepted: ${submission.copyrightTermsAccepted ? 'Yes' : 'No'})`,
          ]
        : []),
      '',
      `AI Evaluation (Merits Hours: ${submission.meritsVolunteerHours !== false ? 'Yes' : 'Flagged'}):`,
      submission.aiOverview || submission.aiFeedback || '',
      ...((submission.automatedFlags || []).length > 0
        ? ['', 'Automated Flags:', ...(submission.automatedFlags || []).map((f) => `- ${f}`)]
        : []),
      ...((submission.suggestedDenialReasons || []).length > 0
        ? ['', 'Suggested Denial Reasons:', ...(submission.suggestedDenialReasons || []).map((r) => `- ${r}`)]
        : []),
      '',
      `View in Officer Portal: ${portalUrl}`,
      `${routing.actionApproveLabel}: ${approveUrl}`,
      `${routing.actionDenyLabel}: ${denyUrl}`,
    ].join('\n');

    const submitterAddr = submission.memberEmail || submission.submitterEmail || '';
    try {
      const res = await sendWebsiteEmail({
        to: officerEmail,
        subject: `[Officer Review${submission.meritsVolunteerHours === false ? ' · Flagged' : ''}] ${submission.opportunityTitle} (${submission.memberName})`,
        text,
        html,
        replyTo: submitterAddr || RECIPIENT_EMAIL,
      });
      if (res.emailed) officerEmailed = true;
    } catch (err) {
      console.warn(`Failed emailing officer ${officerEmail}:`, err);
    }
  }

  let memberEmailed = false;
  const memberRecipientEmail = submission.memberEmail || submission.submitterEmail || '';
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberRecipientEmail)) {
    const flags = submission.automatedFlags || [];
    const memberHtml = buildServerReviewEmailHtml({
      approved: submission.meritsVolunteerHours !== false,
      memberName: submission.memberName,
      opportunityTitle: submission.opportunityTitle,
      category: submission.category,
      hours: submission.hours,
      summary: submission.aiOverview || submission.aiFeedback || 'Submitted for officer review.',
      violatedRules: flags,
      personalizedBody: `Hi ${submission.memberName},\n\nThank you for submitting "${submission.opportunityTitle}" (${submission.hours.toFixed(2)} hrs claimed). Your submission has been securely logged and routed to ${routing.targetOfficerNames.join(' & ')} (${targetOfficerEmail}) for final officer review.${flags.length > 0 ? '\n\nOur pre-check noticed a few items listed below that may need attention before approval.' : '\n\nOur initial guideline pre-check looks great! You will receive an email once an officer approves your hours.'}`,
      statusHeading: 'Submission Received · Pending Officer Review',
    });

    try {
      const mRes = await sendWebsiteEmail({
        to: memberRecipientEmail,
        subject: `[Submitted · Pending Officer Review] "${submission.opportunityTitle}" — All Hearts United`,
        text: `Hi ${submission.memberName}, your submission "${submission.opportunityTitle}" has been received and routed to ${routing.targetOfficerNames.join(' & ')} for final review.`,
        html: memberHtml,
        replyTo: RECIPIENT_EMAIL,
      });
      memberEmailed = mRes.emailed;
    } catch (err) {
      console.warn('Member submission receipt email skipped:', err);
    }
  }

  return {
    memberEmailed,
    officerEmailed,
    officerRecipients: routing.emails,
  };
}

async function dispatchBiweeklyReportIfDue(): Promise<void> {
  if (!isBiweeklyReportDue()) return;
  const emailCfg = getEmailTransportConfig();
  if (!emailCfg.configured) return;

  const report = buildBiweeklyExecutiveReport(14);
  if (report.recipients.length === 0) return;

  try {
    const res = await sendWebsiteEmail({
      to: report.recipients,
      subject: report.subject,
      text: report.plainTextBody,
      html: report.htmlBody,
      replyTo: RECIPIENT_EMAIL,
    });
    if (res.emailed) {
      markBiweeklyReportSent();
    }
  } catch (err) {
    console.warn('Scheduled biweekly executive report dispatch skipped:', err);
  }
}

export async function createAppServer(): Promise<express.Express> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '12mb' }));

  const uploadsDir = process.env.VERCEL
    ? '/tmp/ahu-uploads'
    : path.resolve(__dirname, 'public/uploads');
  try {
    if (!fs.existsSync(uploadsDir)) {
      fs.mkdirSync(uploadsDir, { recursive: true });
    }
  } catch (err) {
    console.warn('Unable to create uploads directory:', err);
  }
  app.use('/uploads', express.static(uploadsDir));

  app.get('/api/health', (_req, res) => {
    const emailCfg = getEmailTransportConfig();
    res.json({
      ok: true,
      recipientEmail: RECIPIENT_EMAIL,
      emailConfigured: emailCfg.configured,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  // =========================================================================
  // AUTHENTICATION (Email + Password, 6-Digit Email Code, Unified Google/Server)
  // =========================================================================

  app.post('/api/auth/request-code', async (req, res) => {
    const email = normalizeOfficerEmail(req.body?.email);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      return;
    }
    if (!isNodeTestRuntime() && isSyntheticTestEmail(email)) {
      res.status(400).json({ ok: false, error: TEST_VOLUNTEER_REJECT_MESSAGE });
      return;
    }
    const emailCfg = getEmailTransportConfig();
    if (!emailCfg.configured) {
      res.status(503).json({
        ok: false,
        emailConfigured: false,
        error:
          'Automated 6-digit email codes require SMTP email configuration. Regular & existing pre-registered members can register/sign in directly with Email + Password above.',
      });
      return;
    }

    const code = createEmailVerificationCode(email);
    try {
      await sendWebsiteEmail({
        to: email,
        subject: `[All Hearts United] Your 6-Digit Sign-In Code: ${code}`,
        text: `Your All Hearts United verification code is ${code}. It expires in 15 minutes.`,
        html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;background:#FFF9F6;border:1px solid #EBD8CE;border-radius:12px;padding:24px;color:#1D1716;">
          <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United for Health</p>
          <h2 style="margin:0 0 12px 0;font-size:20px;">Your Verification Code</h2>
          <p style="margin:0 0 14px 0;font-size:13px;color:#5E514C;">Enter this 6-digit code within 15 minutes to sign in or verify your email:</p>
          <div style="font-family:monospace;font-size:28px;font-weight:700;letter-spacing:6px;background:#FFFFFF;border:1px solid #C93262;border-radius:10px;padding:14px 20px;text-align:center;color:#801824;">${escapeHtml(code)}</div>
        </div>`,
        replyTo: RECIPIENT_EMAIL,
      });
      res.json({ ok: true, emailed: true, message: 'A 6-digit verification code has been emailed to you.' });
    } catch (err) {
      console.error('Auth code email error:', err);
      res.status(500).json({ ok: false, error: 'Unable to send verification code email.' });
    }
  });

  app.post('/api/auth/verify-code', (req, res) => {
    const result = loginOrActivateWithEmailCode({
      email: String(req.body?.email || ''),
      code: String(req.body?.code || ''),
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      location: typeof req.body?.location === 'string' ? req.body.location : undefined,
    });
    if (!result.ok) {
      const failResult = result as { ok: false; status: number; error: string };
      res.status(failResult.status).json({ ok: false, error: failResult.error });
      return;
    }
    setSessionCookie(req, res, result.sessionToken);
    res.json({ ok: true, user: result.user, sessionToken: result.sessionToken });
  });

  app.post('/api/auth/register', async (req, res) => {
    const email = normalizeMemberEmail(req.body?.email) || normalizeOfficerEmail(req.body?.email);
    const result = registerEmailPasswordUser({
      email,
      password: String(req.body?.password || ''),
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      verificationCode:
        typeof req.body?.verificationCode === 'string' ? req.body.verificationCode : undefined,
      officerInviteCode:
        typeof req.body?.officerInviteCode === 'string' ? req.body.officerInviteCode : undefined,
      track: typeof req.body?.track === 'string' ? (req.body.track as AppSessionUser['role'] extends never ? never : any) : undefined,
      location: typeof req.body?.location === 'string' ? req.body.location : undefined,
    });
    if (!result.ok) {
      const failResult = result as {
        ok: false;
        status: number;
        error: string;
        requiresOfficerVerification?: boolean;
      };
      res.status(failResult.status).json({
        ok: false,
        error: failResult.error,
        requiresOfficerVerification: Boolean(failResult.requiresOfficerVerification),
      });
      return;
    }
    setSessionCookie(req, res, result.sessionToken);

    let welcomeEmailed = false;
    let welcomeEmailReason: string | undefined;
    if (result.isNewAccount && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result.user.email)) {
      try {
        const welcomeRes = await sendAutomatedWelcomeEmail({
          recipientEmail: result.user.email,
          memberName: result.user.displayName || 'Official Volunteer',
          location: typeof req.body?.location === 'string' ? req.body.location : undefined,
          sourceLabel: 'Email Sign-Up',
          notifyFounder: true,
        });
        welcomeEmailed = welcomeRes.emailed;
        welcomeEmailReason = welcomeRes.reason;
      } catch (welcomeErr) {
        console.warn('Register welcome email dispatch skipped:', welcomeErr);
        welcomeEmailReason = 'send_error';
      }
    }

    res.json({
      ok: true,
      user: result.user,
      sessionToken: result.sessionToken,
      isNewAccount: result.isNewAccount,
      welcomeEmailed,
      welcomeEmailReason,
    });
  });

  app.post('/api/auth/set-password', (req, res) => {
    const email = normalizeMemberEmail(req.body?.email) || normalizeOfficerEmail(req.body?.email);
    const result = setMemberPasswordUser({
      email,
      password: String(req.body?.password || ''),
      displayName: typeof req.body?.displayName === 'string' ? req.body.displayName : undefined,
      verificationCode:
        typeof req.body?.verificationCode === 'string' ? req.body.verificationCode : undefined,
      location: typeof req.body?.location === 'string' ? req.body.location : undefined,
    });
    if (!result.ok) {
      const failResult = result as { ok: false; status: number; error: string };
      res.status(failResult.status).json({ ok: false, error: failResult.error });
      return;
    }
    setSessionCookie(req, res, result.sessionToken);
    res.json({ ok: true, user: result.user, sessionToken: result.sessionToken });
  });

  app.post('/api/auth/login', (req, res) => {
    const result = loginWithEmailPasswordUser({
      email: String(req.body?.email || ''),
      password: String(req.body?.password || ''),
    });
    if (!result.ok) {
      const failResult = result as {
        ok: false;
        status: number;
        error: string;
        needsActivation?: boolean;
      };
      res.status(failResult.status).json({
        ok: false,
        error: failResult.error,
        needsActivation: Boolean(failResult.needsActivation),
      });
      return;
    }
    setSessionCookie(req, res, result.sessionToken);
    res.json({ ok: true, user: result.user, sessionToken: result.sessionToken });
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.json({ ok: true, user: null, bootstrapAdminAvailable: false });
      return;
    }
    // Slide/refresh persistent 365-day session token & cookie so active users stay signed in until explicit Sign Out
    const freshToken =
      user.authProvider !== 'google'
        ? (await import('./server/store.ts')).issueSessionToken({ id: user.uid, email: user.email })
        : undefined;
    if (freshToken) {
      setSessionCookie(req, res, freshToken);
    }
    res.json({ ok: true, user, sessionToken: freshToken });
  });

  app.get('/api/auth/check-roster', (req, res) => {
    const raw = String(req.query.email || '');
    const email = normalizeMemberEmail(raw) || normalizeOfficerEmail(raw);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ ok: false, error: 'Valid email query required.' });
      return;
    }
    const stored = findStoredUserByEmail(email);
    const preReg = findPreRegisteredMember(email);
    const roster = getOfficerRoster();
    const role = resolveOfficerRole(stored?.email || email, roster);
    const officerAccount = resolveOfficerAccount(stored?.email || email, roster);
    res.json({
      ok: true,
      hasPasswordAccount: Boolean(stored?.passwordHash),
      accountExists: Boolean(stored),
      isPreRegisteredMember: Boolean(preReg || stored?.preRegistered),
      preRegisteredName: preReg?.fullName || officerAccount?.name || stored?.displayName || null,
      isOfficerEmail: role !== 'member',
      firstRunAdminClaimOpen:
        role === 'executive_admin' &&
        !String(process.env.OFFICER_BOOTSTRAP_CODE || '').trim() &&
        countActiveExecutiveAdminAccounts() === 0,
    });
  });

  app.get('/api/member/profile', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !user.email) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const profile = getOrUpdateStoredMemberProfile({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
    });
    res.json({ ok: true, profile });
  });

  app.post('/api/member/profile', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !user.email) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const body = (req.body ?? {}) as {
      displayName?: unknown;
      track?: unknown;
      location?: unknown;
      goalHours?: unknown;
    };
    const allowedTracks: MemberTrack[] = [
      'Community Outreach',
      'Cardio Research',
      'CPR & Education',
      'General Member',
    ];
    const parsedTrack =
      typeof body.track === 'string' && allowedTracks.includes(body.track as MemberTrack)
        ? (body.track as MemberTrack)
        : undefined;
    const profile = getOrUpdateStoredMemberProfile({
      uid: user.uid,
      email: user.email,
      displayName: user.displayName,
      updates: {
        displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
        track: parsedTrack,
        location: typeof body.location === 'string' ? body.location : undefined,
        goalHours: typeof body.goalHours === 'number' ? body.goalHours : undefined,
      },
    });
    res.json({ ok: true, profile });
  });

  // =========================================================================
  // MEDIA UPLOAD (Executive Admin)
  // =========================================================================

  app.post('/api/upload-media', async (req, res) => {
    const user = await authenticateRequest(req);
    const reqPrefix = String(req.body?.prefix || 'media').toLowerCase();
    const allowedUpload =
      user && (canAccessExecutiveAdmin(user.role) || (reqPrefix === 'flyer' && canCreateOrManageEvents(user.role)));
    if (!allowedUpload) {
      res.status(403).json({
        ok: false,
        error: 'Officer sign-in required to upload event flyers or website photos.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      base64?: string;
      mimeType?: string;
      prefix?: string;
    };

    const mimeType = String(body.mimeType || '').trim().toLowerCase();
    const ext =
      mimeType === 'image/png'
        ? 'png'
        : mimeType === 'image/webp'
          ? 'webp'
          : mimeType === 'image/jpeg' || mimeType === 'image/jpg'
            ? 'jpg'
            : null;

    if (!ext) {
      res.status(400).json({
        ok: false,
        error: 'Only PNG, JPEG, or WebP images are supported for website photos and event flyers.',
      });
      return;
    }

    const base64Clean = String(body.base64 || '').replace(/^data:image\/[^;]+;base64,/i, '').trim();
    if (base64Clean.length < 20) {
      res.status(400).json({ ok: false, error: 'Image payload is empty or invalid.' });
      return;
    }

    let buffer: Buffer;
    try {
      buffer = Buffer.from(base64Clean, 'base64');
    } catch {
      res.status(400).json({ ok: false, error: 'Malformed base64 image payload.' });
      return;
    }

    if (buffer.byteLength === 0 || buffer.byteLength > 4 * 1024 * 1024) {
      res.status(400).json({
        ok: false,
        error: 'Uploaded image must be under 4 MB after compression.',
      });
      return;
    }

    const safePrefix =
      String(body.prefix || 'media')
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '')
        .slice(0, 24) || 'media';
    const rand = crypto.randomBytes(4).toString('hex');
    const filename = `${safePrefix}_${Date.now()}_${rand}.${ext}`;
    const destPath = path.join(uploadsDir, filename);

    try {
      fs.writeFileSync(destPath, buffer);
      res.json({ ok: true, url: `/uploads/${filename}` });
    } catch (err) {
      console.error('Media upload write error:', err);
      res.status(500).json({ ok: false, error: 'Failed to store uploaded media file.' });
    }
  });

  // =========================================================================
  // NOTIFICATIONS & COMMUNITY SUGGESTIONS
  // =========================================================================

  app.post('/api/notify', async (req, res) => {
    try {
      const { channel, subject, senderName, senderEmail, summary, fields } = req.body ?? {};

      if (
        typeof channel !== 'string' ||
        typeof subject !== 'string' ||
        typeof summary !== 'string' ||
        !channel.trim() ||
        !subject.trim() ||
        !summary.trim()
      ) {
        res.status(400).json({ ok: false, error: 'Invalid notification payload.' });
        return;
      }

      const safeChannel = channel.trim().slice(0, 80);
      const safeSubject = subject.trim().slice(0, 160);
      const safeSenderName =
        typeof senderName === 'string' ? senderName.trim().slice(0, 100) : 'Visitor';
      const safeSenderEmail =
        typeof senderEmail === 'string' ? senderEmail.trim().slice(0, 120) : '';
      const safeSummary = summary.trim().slice(0, 1600);
      const safeFields =
        typeof fields === 'object' && fields !== null ? (fields as Record<string, unknown>) : {};

      if (
        (safeChannel === 'Community Suggestions' ||
          safeChannel === 'Volunteer & Research Sign-ups' ||
          safeChannel === 'Chapter Applications') &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeSenderEmail)
      ) {
        res.status(400).json({
          ok: false,
          error: 'Please enter a valid email address so our team knows who to follow up with.',
        });
        return;
      }

      if (
        !isNodeTestRuntime() &&
        (safeChannel === 'Community Suggestions' ||
          safeChannel === 'Volunteer & Research Sign-ups' ||
          safeChannel === 'Chapter Applications') &&
        (isSyntheticTestEmail(safeSenderEmail) ||
          isSyntheticTestVolunteerRecord({
            senderEmail: safeSenderEmail,
            senderName: safeSenderName,
            chapterName: typeof safeFields.chapterName === 'string' ? safeFields.chapterName : undefined,
          }))
      ) {
        res.status(400).json({
          ok: false,
          error: TEST_VOLUNTEER_REJECT_MESSAGE,
        });
        return;
      }

      const roster = getOfficerRoster();
      let recipientTargets: string[] = [RECIPIENT_EMAIL];

      if (safeChannel === 'Community Suggestions') {
        const reqUser = await authenticateRequest(req);
        if (!reqUser) {
          res.status(401).json({
            ok: false,
            error: 'Please sign in or join as a member to submit a fun fact or suggestion.',
          });
          return;
        }
        const verifiedEmail =
          reqUser.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reqUser.email)
            ? reqUser.email
            : safeSenderEmail;
        const verifiedName = safeSenderName || reqUser.displayName || 'Community Member';
        const sugCategory = String(
          safeFields.category || 'General Suggestion'
        ) as SuggestionCategory;
        const sugTitle = String(safeFields.title || safeSubject).slice(0, 140);
        saveSuggestionRecord({
          authorName: verifiedName,
          authorEmail: verifiedEmail,
          category: sugCategory,
          title: sugTitle,
          details: String(safeFields.details || safeSummary).slice(0, 1600),
        });
        const officerTargets = getNotificationRecipientsForSuggestion(sugCategory, roster);
        if (officerTargets.length > 0) {
          recipientTargets = officerTargets;
        }
      }

      const isPartnership = safeChannel === 'Partnerships';
      const fieldLabelMap: Record<string, string> = {
        organizationName: 'Organization',
        whoTheyAre: 'Who they are',
        whatTheyWantToDo: 'What they want to do',
        howToPartner: 'How to partner',
        emailFolder: 'Inbox Folder',
      };
      const fieldRows = Object.entries(safeFields)
        .filter(([k]) => !isPartnership || (k !== 'partnershipId' && k !== 'emailFolder'))
        .map(
          ([k, v]) =>
            `<tr><td style="padding:8px 12px;border-bottom:1px solid #EBD8CE;font-weight:600;white-space:nowrap;vertical-align:top;">${escapeHtml(fieldLabelMap[k] || k)}</td><td style="padding:8px 12px;border-bottom:1px solid #EBD8CE;white-space:pre-wrap;">${escapeHtml(String(v ?? ''))}</td></tr>`
        )
        .join('');

      const html = `
<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#801824;font-weight:700;">All Hearts United · ${escapeHtml(safeChannel)}</p>
  <h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(safeSubject)}</h2>
  <p style="margin:0 0 12px 0;font-size:13px;color:#5E514C;">From: <b>${escapeHtml(safeSenderName)}</b> ${safeSenderEmail ? `&lt;${escapeHtml(safeSenderEmail)}&gt;` : ''}</p>
  ${isPartnership ? '<p style="margin:0 0 14px 0;font-size:13px;color:#5E514C;">Hit <strong>Reply</strong> to email this partner straight back.</p>' : `<p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;">${escapeHtml(safeSummary)}</p>`}
  ${
    fieldRows
      ? `<table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBD8CE;font-size:13px;">${fieldRows}</table>`
      : ''
  }
  <p style="margin:16px 0 0 0;font-size:11px;color:#5E514C;">Dispatched natively from the All Hearts United website · ${escapeHtml(recipientTargets.join(', '))}</p>
</div>`;

      const text = [
        `Channel: ${safeChannel}`,
        `From: ${safeSenderName} ${safeSenderEmail ? `<${safeSenderEmail}>` : ''}`,
        '',
        safeSummary,
        '',
        ...Object.entries(safeFields).map(([k, v]) => `${k}: ${String(v ?? '')}`),
      ].join('\n');

      const result = await sendWebsiteEmail({
        to: recipientTargets,
        cc: safeChannel === 'Community Suggestions' ? RECIPIENT_EMAIL : undefined,
        subject: safeSubject,
        text,
        html,
        replyTo: safeSenderEmail.includes('@') ? safeSenderEmail : undefined,
      });

      let welcomeEmailed = false;
      let welcomeEmailReason: string | undefined;
      if (
        safeChannel === 'Volunteer & Research Sign-ups' &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeSenderEmail)
      ) {
        ensureMemberAccountFromSignup({
          email: safeSenderEmail,
          fullName: safeSenderName,
          location: typeof safeFields.location === 'string' ? safeFields.location : '',
          source: 'volunteer_signup',
          eventReminderOptIn: safeFields.eventReminderOptIn !== false,
        });

        try {
          const welcomeRes = await sendAutomatedWelcomeEmail({
            recipientEmail: safeSenderEmail,
            memberName: safeSenderName,
            selectedActivities:
              typeof safeFields.selectedActivities === 'string'
                ? safeFields.selectedActivities
                : undefined,
            availability:
              typeof safeFields.availability === 'string' ? safeFields.availability : undefined,
            location: typeof safeFields.location === 'string' ? safeFields.location : undefined,
            biweeklyEmailOptIn: safeFields.biweeklyEmailOptIn !== false,
            eventReminderOptIn: safeFields.eventReminderOptIn !== false,
            sourceLabel: 'Volunteer & Research Sign-Up',
            notifyFounder: false, // founder notification already sent above
          });
          welcomeEmailed = welcomeRes.emailed;
          welcomeEmailReason = welcomeRes.reason;
        } catch (welcomeErr) {
          console.warn('Welcome email dispatch skipped:', welcomeErr);
          welcomeEmailReason = 'send_error';
        }
      }

      // Send automatic confirmation copy back to partner when submitting a Partnership inquiry
      let partnerReplyEmailed = false;
      if (
        safeChannel === 'Partnerships' &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeSenderEmail) &&
        safeSenderEmail.toLowerCase() !== RECIPIENT_EMAIL.toLowerCase()
      ) {
        const orgName = String(safeFields.organizationName || '').trim().slice(0, 120);
        const whoTheyAre = String(safeFields.whoTheyAre || '').trim().slice(0, 600);
        const whatTheyWantToDo = String(safeFields.whatTheyWantToDo || '').trim().slice(0, 600);
        const howToPartner = String(safeFields.howToPartner || '').trim().slice(0, 600);
        const partnerSubject = orgName
          ? `We received your partnership inquiry — ${orgName} | All Hearts United for Health`
          : 'We received your partnership inquiry | All Hearts United for Health';
        const partnerText = [
          `Hi ${safeSenderName},`,
          '',
          'We are so incredibly grateful that you reached out to partner with the All Hearts United for Health family! Your willingness to collaborate and share your mission with us means so much, and we are deeply honored to explore how we can work together to save lives, prevent heart disease, and promote cardiovascular wellness.',
          '',
          'We have received your message and will personally review it and follow up with you soon. Please feel free to reply directly to this email anytime if there is anything else you would like to share.',
          '',
          'Here is a copy of what you sent us:',
          ...(orgName ? [`Organization: ${orgName}`] : []),
          ...(whoTheyAre ? [`Who you are: ${whoTheyAre}`] : []),
          ...(whatTheyWantToDo ? [`What you want to do: ${whatTheyWantToDo}`] : []),
          ...(howToPartner ? [`How to partner: ${howToPartner}`] : []),
          '',
          'With profound gratitude and appreciation,',
          '',
          'Pari Desai',
          'Founder & President, All Hearts United for Health',
          RECIPIENT_EMAIL,
        ].join('\n');
        const partnerHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;">
  <p style="margin:0 0 16px 0;">Hi ${escapeHtml(safeSenderName)},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly grateful that you reached out to partner with the All Hearts United for Health family! Your willingness to collaborate and share your mission with us means so much, and we are deeply honored to explore how we can work together to save lives, prevent heart disease, and promote cardiovascular wellness.</p>
  <p style="margin:0 0 16px 0;">We have received your message and will personally review it and follow up with you soon. Please feel free to reply directly to this email anytime if there is anything else you would like to share.</p>
  <div style="background:#FFF9F6;border:1px solid #EBD8CE;border-radius:8px;padding:12px 14px;font-size:13px;margin:0 0 16px 0;">
    <p style="margin:0 0 8px 0;font-weight:700;color:#801824;">Copy of your message:</p>
    ${orgName ? `<p style="margin:0 0 6px 0;"><b>Organization:</b> ${escapeHtml(orgName)}</p>` : ''}
    ${whoTheyAre ? `<p style="margin:0 0 6px 0;"><b>Who you are:</b> ${escapeHtml(whoTheyAre)}</p>` : ''}
    ${whatTheyWantToDo ? `<p style="margin:0 0 6px 0;"><b>What you want to do:</b> ${escapeHtml(whatTheyWantToDo)}</p>` : ''}
    ${howToPartner ? `<p style="margin:0;"><b>How to partner:</b> ${escapeHtml(howToPartner)}</p>` : ''}
  </div>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation,</p>
  <p style="margin:0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
</div>`.trim();
        try {
          const pRes = await sendWebsiteEmail({
            to: safeSenderEmail,
            subject: partnerSubject,
            text: partnerText,
            html: partnerHtml,
            replyTo: RECIPIENT_EMAIL,
          });
          partnerReplyEmailed = pRes.emailed;
        } catch (partnerErr) {
          console.warn('Partnership confirmation auto-reply skipped:', partnerErr);
        }
      }

      res.json({
        ok: true,
        deliveryStatus: result.emailed ? 'emailed' : 'queued',
        emailed: result.emailed,
        welcomeEmailed,
        welcomeEmailReason,
        partnerReplyEmailed,
        certificateEmailed: welcomeEmailed,
        recipientEmail: result.recipientEmail,
        routedOfficers: recipientTargets,
      });
    } catch (error) {
      console.error('Notification relay error:', error);
      res.status(500).json({ ok: false, error: 'Failed to process website notification.' });
    }
  });

  // =========================================================================
  // RESEARCH & VOLUNTEER SUBMISSION + AI PRE-EVALUATION + OFFICER EMAIL WORKFLOW
  // =========================================================================

  app.post('/api/review-submission', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !user.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email.trim())) {
      res.status(401).json({
        ok: false,
        error: 'Please sign in with a valid email address (Email/Password, Verification Code, or Google) to submit projects.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      opportunityTitle?: string;
      category?: string;
      claimedHours?: number;
      quantityOrDuration?: number;
      projectUrl?: string;
      submissionText?: string;
      notes?: string;
      supervisor?: string;
      instagramOptIn?: boolean;
      publicationConsent?: string;
      copyrightTermsAccepted?: boolean;
      competitionEventId?: string;
      competitionTitle?: string;
      imageBase64?: string;
      imageMimeType?: string;
      images?: Array<{ base64?: string; mimeType?: string }>;
      pdfFiles?: Array<{ name?: string; base64?: string }>;
      attachedFileNames?: string[];
      trackTutorials?: string[];
      trackRules?: string[];
      trackRestrictions?: string[];
      memberName?: string;
      isDryRun?: boolean;
    };

    const isDryRun = Boolean(body.isDryRun);
    if (isDryRun && !isAnyOfficerRole(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Dry-run AI evaluation tests are restricted to signed-in officers.',
      });
      return;
    }

    const opportunityTitle = String(body.opportunityTitle || '').trim().slice(0, 120);
    const category = String(body.category || '').trim().slice(0, 80) as HourCategory;
    const claimedHours = Number(body.claimedHours) || 0;
    const projectUrl = String(body.projectUrl || '').trim().slice(0, 300);
    const submissionText = String(body.submissionText || '').trim().slice(0, 8000);
    const notes = String(body.notes || '').trim().slice(0, 400);
    const supervisor = String(body.supervisor || '').trim().slice(0, 80);
    const memberName = String(body.memberName || user.displayName || 'Heart Member')
      .trim()
      .slice(0, 80);
    if (
      !isNodeTestRuntime() &&
      !isDryRun &&
      (isSyntheticTestEmail(user.email) ||
        isSyntheticTestVolunteerRecord({ email: user.email, memberName }))
    ) {
      res.status(400).json({
        ok: false,
        error: TEST_VOLUNTEER_REJECT_MESSAGE,
      });
      return;
    }
    const competitionEventId = String(body.competitionEventId || '').trim().slice(0, 80) || undefined;
    const competitionTitle = String(body.competitionTitle || '').trim().slice(0, 140) || undefined;

    if (opportunityTitle.length < 2 || !category || claimedHours <= 0 || claimedHours > 2000) {
      res.status(400).json({
        ok: false,
        error: 'Valid title, category, and positive hour request (up to 2,000) are required.',
      });
      return;
    }

    const instagramOptIn = Boolean(body.instagramOptIn);
    const copyrightTermsAccepted = Boolean(body.copyrightTermsAccepted);
    if (instagramOptIn && isVisualSocialCategory(category) && !copyrightTermsAccepted) {
      res.status(400).json({
        ok: false,
        error:
          'Please read and accept the Social Media Copyright & Likeness Release Terms to allow featuring your graphic or video on Instagram, YouTube, and TikTok.',
      });
      return;
    }

    const validImages: Array<{ mimeType: string; data: string }> = [];
    const incomingImages = Array.isArray(body.images) ? body.images.slice(0, 8) : [];
    for (const img of incomingImages) {
      if (
        typeof img?.base64 === 'string' &&
        img.base64.length > 20 &&
        img.base64.length <= 1_800_000 &&
        typeof img?.mimeType === 'string' &&
        /^image\/(png|jpeg|jpg|webp|gif)$/i.test(img.mimeType)
      ) {
        validImages.push({ mimeType: img.mimeType, data: img.base64 });
      }
    }
    if (
      validImages.length === 0 &&
      typeof body.imageBase64 === 'string' &&
      body.imageBase64.length > 20 &&
      body.imageBase64.length <= 1_800_000 &&
      typeof body.imageMimeType === 'string' &&
      /^image\/(png|jpeg|jpg|webp|gif)$/i.test(body.imageMimeType)
    ) {
      validImages.push({ mimeType: body.imageMimeType, data: body.imageBase64 });
    }

    const validPdfs: Array<{ name: string; data: string }> = [];
    const incomingPdfs = Array.isArray(body.pdfFiles) ? body.pdfFiles.slice(0, 4) : [];
    for (const pdf of incomingPdfs) {
      if (typeof pdf?.base64 === 'string' && pdf.base64.length > 20 && pdf.base64.length <= 3_500_000) {
        validPdfs.push({
          name: String(pdf.name || 'submission.pdf').slice(0, 120),
          data: pdf.base64,
        });
      }
    }

    const attachedFileNames = Array.isArray(body.attachedFileNames)
      ? body.attachedFileNames.map((n) => String(n).trim().slice(0, 120)).filter(Boolean).slice(0, 20)
      : [];

    const deterministic = buildDeterministicReviewFallback({
      category,
      opportunityTitle,
      claimedHours,
      submissionText,
      projectUrl,
      attachedImagesCount: validImages.length,
      attachedPdfsCount: validPdfs.length,
      instagramOptIn,
      copyrightTermsAccepted,
    });

    const tutorials = Array.isArray(body.trackTutorials)
      ? body.trackTutorials.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const rules = Array.isArray(body.trackRules)
      ? body.trackRules.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const restrictions = Array.isArray(body.trackRestrictions)
      ? body.trackRestrictions.map((s) => String(s).trim()).filter(Boolean)
      : [];

    let verdict: AiReviewVerdict = {
      approved: deterministic.meritsVolunteerHours,
      meritsVolunteerHours: deterministic.meritsVolunteerHours,
      summary: deterministic.officerOverview,
      officerOverview: deterministic.officerOverview,
      violatedRules: deterministic.automatedFlags,
      automatedFlags: deterministic.automatedFlags,
      suggestedDenialReasons: deterministic.suggestedDenialReasons,
      personalizedEmailSubject: `[Officer Review] "${opportunityTitle}" — All Hearts United`,
      personalizedEmailBody: deterministic.officerOverview,
    };

    let aiUsed = false;
    if (isGeminiConfigured()) {
      try {
        const ai = getGeminiClient();
        const evaluationPrompt = [
          `Evaluate this volunteer/research submission for "All Hearts United for Health" against ALL official Tutorials, Rules, and Restrictions below.`,
          `Provide a clear officer overview evaluating whether the work genuinely merits the requested volunteer hours, plus specific automated flags & suggested denial reasons if requirements are not met. Remember an officer will make the final approval or denial decision.`,
          ``,
          `Submission Metadata:`,
          `- Volunteer Name: ${memberName}`,
          `- Category: ${category}${category === 'PSA / Short Video Content' ? ' (with-face or faceless welcomed; 1–2 hrs typical depending on video length)' : ''}`,
          `- Title / Work Completed: ${opportunityTitle}`,
          `- Claimed Hours: ${claimedHours.toFixed(2)} (Quantity/Duration input: ${Number(body.quantityOrDuration) || 1})`,
          ...(competitionTitle ? [`- Submitting for Competition: ${competitionTitle}`] : []),
          `- Project / Design / Evidence Link: ${projectUrl || '(none provided)'}`,
          `- Verifier / Coordinator: ${supervisor || '(none provided)'}`,
          `- Official Socials Feature Opt-In (Instagram, YouTube & TikTok): ${instagramOptIn ? 'Yes' : 'No'} (Copyright & Likeness Release Accepted: ${copyrightTermsAccepted ? 'Yes' : 'No'})`,
          `- Publication Consent: ${body.publicationConsent || '(not specified)'} (Copyright Terms Accepted: ${copyrightTermsAccepted ? 'Yes' : 'No'})`,
          `- Additional Notes: ${notes || '(none)'}`,
          `- Proof Photos Attached: ${validImages.length}`,
          `- PDF Deliverables Attached: ${validPdfs.length} (${validPdfs.map((p) => p.name).join(', ') || 'none'})`,
          `- Attached File Names: ${attachedFileNames.join(', ') || '(none)'}`,
          ``,
          `Submitted Written Work / Draft / Citations / Details:`,
          submissionText || '(no full text pasted)',
          ``,
          `Official Tutorials / How-To Requirements for "${category}":`,
          ...(tutorials.length > 0 ? tutorials.map((t, i) => `${i + 1}. ${t}`) : ['(none listed)']),
          ``,
          `Official Rules (MUST FOLLOW):`,
          ...(rules.length > 0 ? rules.map((r, i) => `${i + 1}. ${r}`) : ['(none listed)']),
          ``,
          `Official Restrictions (STRICTLY FORBIDDEN):`,
          ...(restrictions.length > 0 ? restrictions.map((r, i) => `${i + 1}. ${r}`) : ['(none listed)']),
        ].join('\n');

        const contents: Array<string | { inlineData: { mimeType: string; data: string } }> = [
          evaluationPrompt,
          ...validImages.map((img) => ({ inlineData: { mimeType: img.mimeType, data: img.data } })),
          ...validPdfs.map((pdf) => ({ inlineData: { mimeType: 'application/pdf', data: pdf.data } })),
        ];

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction:
              'You are the AI pre-review assistant for All Hearts United for Health officers (Pari, Kaushik, Rithvik, Nikhil, Yuvi, Vini). Produce a fair, structured officer overview evaluating whether the submission merits volunteer hours, highlight any missing requirements as automated flags, and suggest clear denial reasons when applicable while respecting that an officer makes the final decision.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                meritsVolunteerHours: { type: Type.BOOLEAN },
                officerOverview: { type: Type.STRING },
                summary: { type: Type.STRING },
                automatedFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
                suggestedDenialReasons: { type: Type.ARRAY, items: { type: Type.STRING } },
                personalizedEmailSubject: { type: Type.STRING },
                personalizedEmailBody: { type: Type.STRING },
              },
              required: [
                'meritsVolunteerHours',
                'officerOverview',
                'summary',
                'automatedFlags',
                'suggestedDenialReasons',
                'personalizedEmailSubject',
                'personalizedEmailBody',
              ],
            },
          },
        });

        const parsed = JSON.parse(response.text || '{}') as Partial<AiReviewVerdict>;
        const aiMerits = Boolean(parsed.meritsVolunteerHours);
        const aiFlags = Array.isArray(parsed.automatedFlags)
          ? parsed.automatedFlags.map((s) => String(s).trim().slice(0, 300)).filter(Boolean)
          : [];
        const mergedFlags = Array.from(new Set([...aiFlags, ...deterministic.automatedFlags])).slice(0, 15);
        const aiDenials = Array.isArray(parsed.suggestedDenialReasons)
          ? parsed.suggestedDenialReasons.map((s) => String(s).trim().slice(0, 300)).filter(Boolean)
          : [];
        const mergedDenials = Array.from(
          new Set([...aiDenials, ...deterministic.suggestedDenialReasons])
        ).slice(0, 12);

        const meritsFinal = aiMerits && deterministic.automatedFlags.length === 0;
        verdict = {
          approved: meritsFinal,
          meritsVolunteerHours: meritsFinal,
          officerOverview:
            String(parsed.officerOverview || parsed.summary || '').trim().slice(0, 1200) ||
            deterministic.officerOverview,
          summary:
            String(parsed.summary || parsed.officerOverview || '').trim().slice(0, 1200) ||
            deterministic.officerOverview,
          violatedRules: mergedFlags,
          automatedFlags: mergedFlags,
          suggestedDenialReasons: mergedDenials,
          personalizedEmailSubject:
            String(parsed.personalizedEmailSubject || '').trim().slice(0, 160) ||
            `[Submission Logged] "${opportunityTitle}" — All Hearts United`,
          personalizedEmailBody:
            String(parsed.personalizedEmailBody || '').trim().slice(0, 2500) ||
            deterministic.officerOverview,
        };
        aiUsed = true;
      } catch (aiErr) {
        console.warn('Gemini pre-review fallback triggered:', aiErr);
        if (isDryRun) {
          res.status(502).json({
            ok: false,
            aiUnavailable: true,
            error: 'Gemini AI reviewer encountered an upstream error during dry-run test.',
          });
          return;
        }
      }
    } else if (isDryRun) {
      res.status(503).json({
        ok: false,
        aiUnavailable: true,
        error: 'Gemini AI review is not configured yet (GEMINI_API_KEY missing on server).',
      });
      return;
    }

    if (isDryRun) {
      res.json({
        ok: true,
        isDryRun: true,
        verdict,
        submitterEmail: user.email,
      });
      return;
    }

    const rawConsent = String(body.publicationConsent || '').trim();
    const normalizedConsent: HourLog['publicationConsent'] =
      rawConsent === 'full_name' || rawConsent === 'publish_with_credit'
        ? 'full_name'
        : rawConsent === 'first_name'
          ? 'first_name'
          : rawConsent === 'anonymous' || rawConsent === 'publish_anonymous'
            ? 'anonymous'
            : rawConsent === 'internal_only' || rawConsent === 'private_hours_only'
              ? 'internal_only'
              : undefined;

    const nowIso = new Date().toISOString();
    const submissionId = `sub_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const storedSubmission: HourLog = {
      id: submissionId,
      uid: user.uid,
      memberId: user.uid,
      memberName,
      submitterEmail: user.email,
      memberEmail: user.email,
      opportunityTitle,
      category,
      hours: claimedHours,
      requestedHours: claimedHours,
      date: nowIso.slice(0, 10),
      loggedAtIso: nowIso,
      supervisor: supervisor || 'Officer Team Review',
      notes: notes || '',
      projectUrl: projectUrl || undefined,
      submissionText: submissionText || undefined,
      status: 'pending',
      aiFeedback: verdict.officerOverview,
      aiViolatedRules: verdict.automatedFlags,
      aiOverview: verdict.officerOverview,
      automatedFlags: verdict.automatedFlags,
      suggestedDenialReasons: verdict.suggestedDenialReasons,
      meritsVolunteerHours: verdict.meritsVolunteerHours,
      aiReviewedAtIso: nowIso,
      instagramOptIn: Boolean(body.instagramOptIn),
      publicationConsent: normalizedConsent,
      copyrightTermsAccepted: Boolean(body.copyrightTermsAccepted),
      attachedFileNames: attachedFileNames.length > 0 ? attachedFileNames : undefined,
      competitionEventId,
      competitionTitle,
    };

    saveOrUpdateSubmission(storedSubmission);

    const baseUrl = getSafePublicBaseUrl(req);
    const emailOutcome = await sendAutomatedSubmissionEmails({
      baseUrl,
      submission: storedSubmission,
    });

    res.json({
      ok: true,
      finalDecision: 'pending',
      submission: storedSubmission,
      verdict,
      aiUsed,
      emailDelivery: {
        emailed: emailOutcome.memberEmailed || emailOutcome.officerEmailed,
        memberEmailed: emailOutcome.memberEmailed,
        officerEmailed: emailOutcome.officerEmailed,
        officerRecipients: emailOutcome.officerRecipients,
        recipientEmail: user.email,
      },
      submitterEmail: user.email,
    });
  });

  // One-click signed officer decision from email ([Grant Hours] / [Deny Hours] / [Approve Hours] / [Deny Request])
  app.get('/api/review/email-action', async (req, res) => {
    const token = String(req.query.token || '').trim();
    const payload = verifyActionToken(token);
    if (!payload || payload.kind !== 'review_decision') {
      res.status(400).send(
        renderBrandedHtmlOutcome({
          title: 'Link Expired or Invalid',
          subtitle: 'One-Click Officer Action',
          body: 'This email review link is invalid or has expired. Please open the Officer Portal directly on the website to complete the review.',
        })
      );
      return;
    }

    const roster = getOfficerRoster();
    const officerAccount = resolveOfficerAccount(payload.recipientEmail, roster);
    const officerRole: OfficerRole = officerAccount?.accessRole || 'member';
    const submission = getSubmissionById(payload.submissionId);

    if (!submission) {
      res.status(404).send(
        renderBrandedHtmlOutcome({
          title: 'Submission Not Found',
          subtitle: 'Officer Review Action',
          body: 'The referenced submission could not be located. Please check the Officer Portal for current queue items.',
        })
      );
      return;
    }

    if (!isAnyOfficerRole(officerRole) || !canReviewSubmissionCategory(officerRole, submission.category)) {
      res.status(403).send(
        renderBrandedHtmlOutcome({
          title: 'Role Permission Required',
          subtitle: 'Access Restricted',
          body: 'Only an authorized officer assigned to this submission category may approve or deny these volunteer hours.',
        })
      );
      return;
    }

    const officerName = officerAccount?.name || payload.recipientEmail;
    const reason =
      payload.decision === 'verified'
        ? `Approved via one-click officer email action by ${officerName}.`
        : submission.suggestedDenialReasons?.[0] ||
          `Denied via one-click officer email action by ${officerName}.`;

    const wasAlreadyVerified = submission.status === 'verified';
    const updated = applySubmissionOfficerDecision({
      submissionId: submission.id,
      decision: payload.decision,
      officerName,
      officerEmail: payload.recipientEmail,
      officerRole,
      reason,
      source: 'email_one_click',
    });

    const emailTarget = updated?.submission.memberEmail || updated?.submission.submitterEmail || '';
    if (updated && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTarget)) {
      const sub = updated.submission;
      const approved = sub.status === 'verified';
      const notifyHtml = buildServerReviewEmailHtml({
        approved,
        memberName: sub.memberName,
        opportunityTitle: sub.opportunityTitle,
        category: sub.category,
        hours: sub.hours,
        summary: reason,
        violatedRules: approved ? [] : sub.suggestedDenialReasons || sub.automatedFlags || [],
        personalizedBody: approved
          ? `Hi ${sub.memberName},\n\nGreat news! ${officerName} reviewed and approved +${sub.hours.toFixed(2)} volunteer hours for "${sub.opportunityTitle}".`
          : `Hi ${sub.memberName},\n\n${officerName} reviewed "${sub.opportunityTitle}" and could not approve hours yet. Please review the notes below and resubmit after updating.`,
      });
      sendWebsiteEmail({
        to: emailTarget,
        subject: approved
          ? `[Hours Approved · +${sub.hours.toFixed(2)} hrs] "${sub.opportunityTitle}"`
          : `[Hours Not Approved] "${sub.opportunityTitle}"`,
        text: reason,
        html: notifyHtml,
        replyTo: RECIPIENT_EMAIL,
      }).catch((err) => console.warn('Outcome member email error:', err));

      if (approved) {
        void maybeAutoEmailMilestoneCertificate({
          recipientEmail: emailTarget,
          memberName: sub.memberName,
          memberUid: sub.uid,
          submissionId: sub.id,
          wasAlreadyVerified,
        }).catch((err) => console.warn('Milestone certificate email skipped:', err));
      }
    }

    const isApprove = payload.decision === 'verified';
    res.send(
      renderBrandedHtmlOutcome({
        title: isApprove ? 'Volunteer Hours Approved' : 'Submission Denied',
        subtitle: `${submission.opportunityTitle} (${submission.memberName})`,
        body: isApprove
          ? `Recorded +${submission.hours.toFixed(2)} verified hours by ${officerName} (${getOfficerRoleDisplayLabel(officerRole)}) and logged to the executive audit trail.`
          : `Submission marked denied by ${officerName} (${getOfficerRoleDisplayLabel(officerRole)}), member notified, and action logged to the executive audit trail.`,
        accentHex: isApprove ? '#14532D' : '#801824',
      })
    );
  });

  app.get('/api/member/submissions', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const items = getAllSubmissions({ memberEmail: user.email });
    res.json({ ok: true, submissions: items });
  });

  // =========================================================================
  // OFFICER PORTAL API ROUTES (STRICT SERVER-SIDE RBAC)
  // =========================================================================

  app.get('/api/officer/dashboard-data', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !isAnyOfficerRole(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Officer sign-in required to access the Officer Portal.',
      });
      return;
    }

    const canResearch = canAccessResearchPublishingPortal(user.role);
    const canFunFacts = canAccessFunFactPortal(user.role);
    const canVolunteer = canReviewVolunteerHours(user.role);
    const canEvents = canManageEventAttendance(user.role);
    const canCreateEvents = canCreateOrManageEvents(user.role);
    const canSeeDirectory = canViewMemberDirectory(user.role);
    const isExecutive = canAccessExecutiveAdmin(user.role);

    let submissions: HourLog[] = [];
    if (isExecutive) {
      submissions = getAllSubmissions();
    } else if (canResearch) {
      submissions = getAllSubmissions({ researchOnly: true });
    } else if (canVolunteer) {
      submissions = getAllSubmissions({ nonResearchOnly: true });
    }

    const allSuggestions = getSuggestions();
    const suggestions =
      user.role === 'research_publisher'
        ? allSuggestions.filter((s) => s.category === 'Research-Backed Fun Fact')
        : user.role === 'vice_president'
          ? allSuggestions.filter((s) => s.category !== 'Research-Backed Fun Fact')
          : allSuggestions;
    const eventIdeas = allSuggestions.filter((s) => s.category === 'Community Event Idea');
    const googleFormDash = isExecutive ? getGoogleFormDashboardData() : null;

    res.json({
      ok: true,
      officer: user,
      capabilities: {
        canAccessResearchPublishing: canResearch,
        canAccessFunFactPortal: canFunFacts,
        canReviewVolunteerHours: canVolunteer,
        canReviewSuggestions: canReviewSuggestions(user.role),
        canManageEventAttendance: canEvents,
        canCreateOrManageEvents: canCreateEvents,
        canViewMemberDirectory: canSeeDirectory,
        canAccessExecutiveAdmin: isExecutive,
      },
      submissions,
      suggestions,
      eventIdeas,
      publishedWorks: canResearch ? getPublishedWorks() : [],
      funFacts: canFunFacts ? getFunFacts() : [],
      events: canCreateEvents ? getServerEvents() : [],
      eventRsvps: canEvents ? getEventRsvps() : [],
      auditLogs: getAuditLogs(150),
      roster: isExecutive ? getOfficerRoster() : [],
      analytics: isExecutive ? computeRetentionAnalytics() : null,
      newMembersJoined: isExecutive ? getNewMembersJoinedList(200) : [],
      joinOverrides: isExecutive ? getJoinOverridesMap() : {},
      memberContacts: canSeeDirectory ? getAllOfficerReachableContacts() : [],
      googleFormStatus: googleFormDash?.status || null,
      googleFormResponses: googleFormDash?.responses || [],
    });
  });

  app.get('/api/officer/analytics-live', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin authentication required.',
      });
      return;
    }
    res.json({
      ok: true,
      analytics: computeRetentionAnalytics(),
      updatedAtIso: new Date().toISOString(),
    });
  });

  app.post('/api/officer/review-decision', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !isAnyOfficerRole(user.role)) {
      res.status(403).json({ ok: false, error: 'Officer authentication required.' });
      return;
    }

    const submissionId = String(req.body?.submissionId || '').trim();
    const decision = req.body?.decision === 'verified' ? 'verified' : req.body?.decision === 'denied' ? 'denied' : null;
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (!submissionId || !decision) {
      res.status(400).json({ ok: false, error: 'Valid submissionId and decision (verified/denied) required.' });
      return;
    }

    const submission = getSubmissionById(submissionId);
    if (!submission) {
      res.status(404).json({ ok: false, error: 'Submission not found.' });
      return;
    }

    if (!canReviewSubmissionCategory(user.role, submission.category)) {
      res.status(403).json({
        ok: false,
        error: `Your role (${getOfficerRoleDisplayLabel(user.role)}) cannot approve or deny "${submission.category}".`,
      });
      return;
    }

    const rawAwardedHours = req.body?.awardedHours;
    let parsedAwardedHours: number | undefined;
    if (rawAwardedHours !== undefined && rawAwardedHours !== null && rawAwardedHours !== '') {
      const n = Number(rawAwardedHours);
      if (!Number.isFinite(n) || n < 0 || n > 2000) {
        res.status(400).json({
          ok: false,
          error: 'Awarded hours must be between 0 and 2,000.',
        });
        return;
      }
      parsedAwardedHours = Math.round(n * 100) / 100;
    }

    const wasAlreadyVerified = submission.status === 'verified';
    const updated = applySubmissionOfficerDecision({
      submissionId,
      decision,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      awardedHours: decision === 'verified' ? parsedAwardedHours : undefined,
      reason:
        reason ||
        (decision === 'verified'
          ? `Verified by ${user.displayName}`
          : submission.suggestedDenialReasons?.[0] || `Denied by ${user.displayName}`),
      source: 'officer_portal',
    });

    const outcomeEmailTarget = updated?.submission.memberEmail || updated?.submission.submitterEmail || '';
    let certificateTriggered: {
      triggered: boolean;
      emailed: boolean;
      reason?: string;
      hoursAwarded?: number;
      triggerReason?: 'goal_reached' | 'milestone_reached' | 'goal_and_milestone_reached' | null;
    } | null = null;
    if (updated && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(outcomeEmailTarget)) {
      const sub = updated.submission;
      const approved = sub.status === 'verified';
      const requestedDiffNote =
        typeof sub.requestedHours === 'number' && Math.abs(sub.requestedHours - sub.hours) > 0.001
          ? ` (requested ${sub.requestedHours.toFixed(2)} hrs; final awarded amount set by officer review)`
          : '';
      const notifyHtml = buildServerReviewEmailHtml({
        approved,
        memberName: sub.memberName,
        opportunityTitle: sub.opportunityTitle,
        category: sub.category,
        hours: sub.hours,
        summary: reason || sub.aiOverview || 'Officer decision recorded.',
        violatedRules: approved ? [] : sub.suggestedDenialReasons || sub.automatedFlags || [],
        personalizedBody: approved
          ? `Hi ${sub.memberName},\n\n${user.displayName} verified +${sub.hours.toFixed(2)} volunteer hours${requestedDiffNote} for "${sub.opportunityTitle}".`
          : `Hi ${sub.memberName},\n\n${user.displayName} reviewed "${sub.opportunityTitle}" and marked it for revision.${reason ? `\n\nOfficer note: ${reason}` : ''}`,
      });
      sendWebsiteEmail({
        to: outcomeEmailTarget,
        subject: approved
          ? `[Hours Verified · +${sub.hours.toFixed(2)} hrs] "${sub.opportunityTitle}"`
          : `[Revision Needed] "${sub.opportunityTitle}"`,
        text: reason || (approved ? `Verified +${sub.hours.toFixed(2)} hrs${requestedDiffNote}.` : 'Please revise and resubmit.'),
        html: notifyHtml,
        replyTo: RECIPIENT_EMAIL,
      }).catch((err) => console.warn('Member outcome email skipped:', err));

      if (approved) {
        try {
          certificateTriggered = await maybeAutoEmailMilestoneCertificate({
            recipientEmail: outcomeEmailTarget,
            memberName: sub.memberName,
            memberUid: sub.uid,
            submissionId: sub.id,
            wasAlreadyVerified,
          });
        } catch (err) {
          console.warn('Milestone certificate email skipped:', err);
        }
      }
    }

    res.json({
      ok: true,
      submission: updated?.submission,
      audit: updated?.audit,
      certificateTriggered: certificateTriggered?.triggered ? certificateTriggered : null,
    });
  });

  app.post('/api/officer/publish-work', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessResearchPublishingPortal(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Research & Publishing access (Nikhil or Executive Admin) required.',
      });
      return;
    }
    const work = publishWorkFromSubmission({
      submissionId: typeof req.body?.submissionId === 'string' ? req.body.submissionId : undefined,
      workInput: req.body?.workInput,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
    });
    res.json({ ok: true, work, publishedWorks: getPublishedWorks() });
  });

  app.post('/api/officer/unpublish-work', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessResearchPublishingPortal(user.role)) {
      res.status(403).json({ ok: false, error: 'Research & Publishing access required.' });
      return;
    }
    const workId = String(req.body?.workId || '').trim();
    if (!workId) {
      res.status(400).json({ ok: false, error: 'workId required.' });
      return;
    }
    deletePublishedWork({
      workId,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
    });
    res.json({ ok: true, publishedWorks: getPublishedWorks() });
  });

  app.post('/api/officer/fun-facts/promote', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessFunFactPortal(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Fun Fact Suggestion Portal access (Nikhil or Executive Admin) required.',
      });
      return;
    }
    const factText = String(req.body?.fact || '').trim();
    const sourceCitation = String(req.body?.sourceCitation || 'AHA / CDC Verified').trim();
    const category = String(req.body?.category || 'Cardiovascular Science').trim();
    const scheduleMode: 'today' | 'next' | 'queue' =
      req.body?.scheduleMode === 'today'
        ? 'today'
        : req.body?.scheduleMode === 'queue'
          ? 'queue'
          : 'next';
    const suggestionId =
      typeof req.body?.suggestionId === 'string' ? req.body.suggestionId : undefined;
    const suggestedByName =
      typeof req.body?.suggestedByName === 'string'
        ? req.body.suggestedByName.trim().slice(0, 100)
        : undefined;
    const suggestedByEmail =
      typeof req.body?.suggestedByEmail === 'string'
        ? req.body.suggestedByEmail.trim().slice(0, 120)
        : undefined;

    if (factText.length < 15) {
      res.status(400).json({ ok: false, error: 'Fun fact statement must be at least 15 characters.' });
      return;
    }

    const linkedSuggestion = suggestionId
      ? getSuggestions().find((s) => s.id === suggestionId)
      : undefined;
    const recipientEmail = suggestedByEmail || linkedSuggestion?.authorEmail || '';
    const creditName = suggestedByName || linkedSuggestion?.authorName || 'Heart Advocate';

    const created = promoteFunFact({
      fact: factText,
      sourceCitation,
      category,
      suggestionId,
      suggestedByName: suggestedByName || linkedSuggestion?.authorName,
      suggestedByEmail: recipientEmail || undefined,
      scheduleMode,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
    });

    let creditEmailSent = false;
    let creditEmailReason: string | undefined;
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      const whenLabel =
        scheduleMode === 'today'
          ? `today (${created.activeDate})`
          : `on ${created.activeDate}`;
      const creditSubject =
        "We're featuring your Heart Fun Fact! — All Hearts United for Health";
      const creditText = [
        `Hi ${creditName},`,
        '',
        `We are so incredibly happy to let you know that we chose your research-backed fun fact to be featured in our Daily Heart Fact spotlight ${whenLabel}! Your willingness to share thoughtful, evidence-based heart health knowledge is a beautiful gift to our community, and we are deeply honored to spotlight your contribution.`,
        '',
        `"${created.fact}"`,
        `Source & Credit: ${created.sourceCitation}`,
        '',
        `We have proudly credited you on our website as: Suggested by ${creditName}. We cannot wait for our community to learn from you and watch your impact grow!`,
        '',
        'With profound gratitude and appreciation for your dedicated service,',
        '',
        'Pari Desai',
        'Founder & President, All Hearts United for Health',
      ].join('\n');
      const creditHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;">
  <p style="margin:0 0 16px 0;">Hi ${escapeHtml(creditName)},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly happy to let you know that we chose your research-backed fun fact to be featured in our Daily Heart Fact spotlight <strong>${escapeHtml(whenLabel)}</strong>! Your willingness to share thoughtful, evidence-based heart health knowledge is a beautiful gift to our community, and we are deeply honored to spotlight your contribution.</p>
  <blockquote style="margin:0 0 16px 0;padding:14px 16px;background:#FFF9F6;border-left:4px solid #801824;border-radius:6px;font-family:Georgia,serif;font-size:15px;color:#1D1716;">
    &ldquo;${escapeHtml(created.fact)}&rdquo;
    <footer style="margin-top:8px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#5E514C;">${escapeHtml(created.sourceCitation)}</footer>
  </blockquote>
  <p style="margin:0 0 16px 0;">We have proudly credited you on our website as <strong>Suggested by ${escapeHtml(creditName)}</strong>. We cannot wait for our community to learn from you and watch your impact grow!</p>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation for your dedicated service,</p>
  <p style="margin:0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
</div>`.trim();
      try {
        const emailRes = await sendWebsiteEmail({
          to: recipientEmail,
          subject: creditSubject,
          text: creditText,
          html: creditHtml,
          replyTo: RECIPIENT_EMAIL,
        });
        creditEmailSent = emailRes.emailed;
        creditEmailReason = emailRes.reason;
      } catch (err) {
        console.warn('Fun fact credit email send skipped:', err);
        creditEmailReason = 'send_error';
      }
    }

    res.json({
      ok: true,
      funFact: created,
      funFacts: getFunFacts(),
      creditEmailSent,
      creditEmailReason,
    });
  });

  app.post('/api/officer/suggestions/decide', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !isAnyOfficerRole(user.role)) {
      res.status(403).json({ ok: false, error: 'Officer authentication required.' });
      return;
    }
    const suggestionId = String(req.body?.suggestionId || '').trim();
    const status =
      req.body?.status === 'adopted'
        ? 'adopted'
        : req.body?.status === 'archived'
          ? 'archived'
          : 'reviewed';
    const suggestion = getSuggestions().find((s) => s.id === suggestionId);
    if (!suggestion) {
      res.status(404).json({ ok: false, error: 'Suggestion not found.' });
      return;
    }
    if (!canReviewSuggestionCategory(user.role, suggestion.category)) {
      res.status(403).json({
        ok: false,
        error: 'Your officer role does not have review access for this suggestion category.',
      });
      return;
    }
    const updated = updateSuggestionDecision({
      suggestionId,
      status,
      note: typeof req.body?.note === 'string' ? req.body.note : undefined,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
    });
    res.json({ ok: true, suggestion: updated });
  });

  app.post('/api/officer/roster-config', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Only Executive Admins (Pari & Kaushik) can update officer directory emails.',
      });
      return;
    }
    const updates = Array.isArray(req.body?.updates) ? req.body.updates : [];
    const roster = updateOfficerRosterConfig(updates);
    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: 'updated_roster_config',
      targetType: 'roster_config',
      targetId: 'officer_roster',
      targetTitle: 'Updated officer notification emails',
      source: 'officer_portal',
    });
    res.json({ ok: true, roster });
  });

  app.post('/api/officer/create-invite', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Only Executive Admins can issue one-time officer setup invite codes.',
      });
      return;
    }
    const targetEmail = normalizeOfficerEmail(req.body?.targetEmail);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      res.status(400).json({ ok: false, error: 'Valid target officer email required.' });
      return;
    }
    const invite = createOfficerInviteCode({
      targetEmail,
      createdByEmail: user.email,
    });
    res.json({ ok: true, ...invite, targetEmail });
  });

  // =========================================================================
  // PUBLIC CATALOGS: PUBLISHED WORKS & FUN FACTS
  // =========================================================================

  app.get('/api/published-works', (_req, res) => {
    res.json({ ok: true, works: getPublishedWorks() });
  });

  app.get('/api/fun-facts', (_req, res) => {
    res.json({ ok: true, facts: getFunFacts() });
  });

  // =========================================================================
  // EVENTS, COMPETITIONS & ONE-CLICK SOCIAL EVENT RSVP CONFIRMATION
  // =========================================================================

  async function sendVolunteerEventOpportunityEmails(params: {
    baseUrl: string;
    event: UpcomingEvent;
    officerName: string;
    customMessage?: string;
  }): Promise<{
    attempted: boolean;
    emailedCount: number;
    totalRecipients: number;
    reason?: string;
    previewSubject: string;
    previewText: string;
    recipientEmails: string[];
  }> {
    const recipients = getVolunteerEventNotificationRecipients();
    const evt = params.event;
    const isComp = evt.eventType === 'Competition';
    const scheduleText =
      evt.status === 'scheduled' && evt.eventDateTime
        ? new Date(evt.eventDateTime).toLocaleString('en-US', {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            year: 'numeric',
            hour: 'numeric',
            minute: '2-digit',
          })
        : 'Date & time coming soon';
    const eventsPortalUrl = `${params.baseUrl}/#events`;
    const previewSubject = `[New Opportunity · ${evt.eventType || 'Social Event'}] ${evt.title} — All Hearts United`.slice(0, 160);
    const customLine = params.customMessage?.trim()
      ? `\nNote from ${params.officerName}: ${params.customMessage.trim().slice(0, 400)}\n`
      : '';

    const previewText = [
      'Hi All Hearts United Volunteer,',
      '',
      `A new ${isComp ? 'Competition' : 'Community Event'} opportunity just went live — we would love for you to participate!`,
      customLine.trim(),
      `Event: ${evt.title}`,
      `Format / Category: ${evt.eventType || 'Social Event'}`,
      `When: ${scheduleText}`,
      `Where: ${evt.location || 'Virtual / Local Chapters'}`,
      '',
      evt.description,
      '',
      isComp
        ? `Submit your competition project & earn verified volunteer hours here: ${eventsPortalUrl}`
        : `Sign up to attend and receive your confirmation email here: ${eventsPortalUrl}`,
      ...(evt.rsvpUrl ? [`Direct Event Link: ${evt.rsvpUrl}`] : []),
      ...(evt.flyerLink ? [`Flyer Link: ${evt.flyerLink}`] : []),
      '',
      `Posted by ${params.officerName} · All Hearts United for Health`,
    ]
      .filter(Boolean)
      .join('\n');

    const html = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:660px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:14px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United for Health · New Volunteer Opportunity</p>
  <h2 style="margin:0 0 10px 0;font-size:22px;color:#1D1716;">${escapeHtml(evt.title)}</h2>
  <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#5E514C;">
    Hi Volunteer! A new <strong>${escapeHtml(evt.eventType || 'Social Event')}</strong> opportunity is now open—come participate, connect with members, and earn service hours!
  </p>
  ${
    params.customMessage?.trim()
      ? `<div style="background:#FFF0E7;border:1px solid #F7B99B;border-radius:10px;padding:12px 14px;margin-bottom:14px;font-size:13px;color:#1D1716;"><strong>Message from ${escapeHtml(params.officerName)}:</strong> ${escapeHtml(params.customMessage.trim().slice(0, 400))}</div>`
      : ''
  }
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;border-left:4px solid #801824;border-radius:10px;padding:14px 16px;margin-bottom:16px;font-size:13px;line-height:1.6;">
    <p style="margin:0 0 6px 0;"><strong>When:</strong> ${escapeHtml(scheduleText)}</p>
    <p style="margin:0 0 6px 0;"><strong>Where:</strong> ${escapeHtml(evt.location || 'Virtual / Local Chapters')}</p>
    <p style="margin:0;white-space:pre-line;">${escapeHtml(evt.description)}</p>
  </div>
  <div style="margin:16px 0;">
    <a href="${escapeHtml(eventsPortalUrl)}" style="display:inline-block;background:#801824;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:13px;padding:11px 18px;border-radius:8px;margin-right:10px;">
      ${isComp ? 'Participate in Competition →' : 'Sign Up & Participate →'}
    </a>
    ${
      evt.rsvpUrl
        ? `<a href="${escapeHtml(evt.rsvpUrl)}" style="display:inline-block;background:#FFFFFF;color:#801824;border:1px solid #801824;text-decoration:none;font-weight:700;font-size:13px;padding:10px 16px;border-radius:8px;">Open Meeting Link →</a>`
        : ''
    }
  </div>
  <p style="margin:0;font-size:11px;color:#5E514C;">Shared with All Hearts United volunteers &amp; members · Reply to ${escapeHtml(RECIPIENT_EMAIL)} with any questions.</p>
</div>`.trim();

    const recipientEmails = recipients.map((r) => r.email);
    if (recipientEmails.length === 0) {
      return {
        attempted: false,
        emailedCount: 0,
        totalRecipients: 0,
        reason: 'no_recipients',
        previewSubject,
        previewText,
        recipientEmails: [],
      };
    }

    let emailedCount = 0;
    let lastReason: string | undefined;
    const batchSize = 45;
    for (let i = 0; i < recipientEmails.length; i += batchSize) {
      const batch = recipientEmails.slice(i, i + batchSize);
      try {
        const res = await sendWebsiteEmail({
          to: RECIPIENT_EMAIL,
          bcc: batch,
          subject: previewSubject,
          text: previewText,
          html,
          replyTo: RECIPIENT_EMAIL,
        });
        if (res.emailed) {
          emailedCount += batch.length;
        } else {
          lastReason = res.reason || 'smtp_not_configured';
          break;
        }
      } catch (err) {
        console.warn('Volunteer event blast batch error:', err);
        lastReason = 'send_failed';
      }
    }

    return {
      attempted: true,
      emailedCount,
      totalRecipients: recipientEmails.length,
      reason: emailedCount === recipientEmails.length ? undefined : lastReason,
      previewSubject,
      previewText,
      recipientEmails,
    };
  }

  app.get('/api/events', (_req, res) => {
    res.json({ ok: true, events: getServerEvents() });
  });

  app.post('/api/events', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canCreateOrManageEvents(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Signed-in officer account required to add or update events.',
      });
      return;
    }
    const b = req.body ?? {};
    const title = String(b.title || '').trim().slice(0, 140);
    if (!title) {
      res.status(400).json({ ok: false, error: 'Event title is required.' });
      return;
    }
    const eventId = String(b.id || `evt_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`);
    const isExisting = Boolean(getEventById(eventId));
    const eventType: EventTypeTag = b.eventType === 'Competition' ? 'Competition' : 'Social Event';
    const eventObj: UpcomingEvent = {
      id: eventId,
      title,
      description: String(b.description || '').trim().slice(0, 800),
      location: String(b.location || 'Virtual / TBD').trim().slice(0, 160),
      eventDateTime: String(b.eventDateTime || new Date().toISOString()),
      status:
        b.status === 'scheduled' || b.status === 'coming_soon'
          ? b.status
          : 'coming_soon',
      eventType,
      flyerUrl: sanitizeSafeHttpOrUploadUrl(b.flyerUrl, true),
      flyerLink: sanitizeSafeHttpOrUploadUrl(b.flyerLink, false),
      rsvpUrl: sanitizeSafeHttpOrUploadUrl(b.rsvpUrl, false),
      sponsors: normalizeSponsorsList(b.sponsors),
    };
    const saved = saveServerEvent(eventObj);

    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: isExisting ? 'updated_event' : 'created_event',
      targetType: 'event',
      targetId: saved.id,
      targetTitle: saved.title,
      summary: `${saved.eventType} · ${saved.location}`,
      source: 'officer_portal',
    });

    const adoptedSuggestionId =
      typeof b.adoptedSuggestionId === 'string' ? b.adoptedSuggestionId.trim() : '';
    const adoptedSuggestion = adoptedSuggestionId
      ? markEventIdeaAsAdopted({
          suggestionId: adoptedSuggestionId,
          eventTitle: saved.title,
          officerName: user.displayName,
          officerEmail: user.email,
          officerRole: user.role,
        })
      : null;

    const shouldNotify =
      typeof b.notifyVolunteers === 'boolean' ? b.notifyVolunteers : !isExisting;
    const emailNotification = shouldNotify
      ? await sendVolunteerEventOpportunityEmails({
          baseUrl: getSafePublicBaseUrl(req),
          event: saved,
          officerName: user.displayName,
          customMessage: typeof b.customEmailNote === 'string' ? b.customEmailNote : undefined,
        })
      : null;

    if (emailNotification?.attempted) {
      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'sent_event_blast',
        targetType: 'event',
        targetId: saved.id,
        targetTitle: saved.title,
        summary: `Emailed ${emailNotification.emailedCount}/${emailNotification.totalRecipients} volunteers`,
        source: 'automated',
      });
    }

    res.json({
      ok: true,
      event: saved,
      events: getServerEvents(),
      adoptedSuggestion,
      emailNotification,
    });
  });

  app.post('/api/events/notify-volunteers', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canCreateOrManageEvents(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Signed-in officer account required to email volunteers about events.',
      });
      return;
    }
    const eventId = String(req.body?.eventId || '').trim();
    const targetEvent = eventId ? getEventById(eventId) : null;
    if (!targetEvent) {
      res.status(404).json({ ok: false, error: 'Event not found.' });
      return;
    }
    const emailNotification = await sendVolunteerEventOpportunityEmails({
      baseUrl: getSafePublicBaseUrl(req),
      event: targetEvent,
      officerName: user.displayName,
      customMessage:
        typeof req.body?.customMessage === 'string' ? req.body.customMessage : undefined,
    });
    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: 'sent_event_blast',
      targetType: 'event',
      targetId: targetEvent.id,
      targetTitle: targetEvent.title,
      summary: `Manual volunteer invite blast (${emailNotification.emailedCount}/${emailNotification.totalRecipients})`,
      source: 'officer_portal',
    });
    res.json({ ok: true, event: targetEvent, emailNotification });
  });

  app.delete('/api/events/:id', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canCreateOrManageEvents(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Signed-in officer account required to delete events.',
      });
      return;
    }
    const existing = getEventById(req.params.id);
    const ok = deleteServerEvent(req.params.id);
    if (ok && existing) {
      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'deleted_event',
        targetType: 'event',
        targetId: existing.id,
        targetTitle: existing.title,
        source: 'officer_portal',
      });
    }
    res.json({ ok, events: getServerEvents() });
  });

  app.get('/api/sponsors', (_req, res) => {
    res.json({ ok: true, sponsors: getServerSponsors({ includeOfficerEmail: false }) });
  });

  app.post('/api/sponsors', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canCreateOrManageEvents(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Signed-in officer account required to add or update sponsors.',
      });
      return;
    }
    const b = req.body ?? {};
    const sponsorName = String(b.sponsorName || '').trim().slice(0, 140);
    const eventName = String(b.eventName || 'General / All Events').trim().slice(0, 160);
    const contribution = String(b.contribution || '').trim().slice(0, 800);
    if (sponsorName.length < 2) {
      res.status(400).json({ ok: false, error: 'Sponsor name is required (at least 2 characters).' });
      return;
    }
    if (contribution.length < 3) {
      res.status(400).json({
        ok: false,
        error: 'Please describe how this sponsor helped.',
      });
      return;
    }
    const rawId = String(b.id || `spn_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`)
      .trim()
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 128);
    const sponsorId = rawId || `spn_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
    const existing = getSponsorById(sponsorId);
    const sponsorObj: SponsorRecord = {
      id: sponsorId,
      sponsorName,
      eventId: String(b.eventId || '').trim().slice(0, 128),
      eventName: eventName || 'General / All Events',
      contribution,
      createdByOfficerName: existing?.createdByOfficerName || user.displayName,
      createdByOfficerEmail: existing?.createdByOfficerEmail || user.email,
      createdAtIso:
        existing?.createdAtIso ||
        (typeof b.createdAtIso === 'string' && b.createdAtIso.trim()
          ? b.createdAtIso.trim().slice(0, 40)
          : new Date().toISOString()),
    };
    const saved = saveServerSponsor(sponsorObj);
    const { createdByOfficerEmail: _omitted, ...publicSaved } = saved;

    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: existing ? 'updated_sponsor' : 'created_sponsor',
      targetType: 'sponsor',
      targetId: saved.id,
      targetTitle: saved.sponsorName,
      summary: `${saved.eventName} · ${saved.contribution.slice(0, 120)}`,
      source: 'officer_portal',
    });

    res.json({
      ok: true,
      sponsor: publicSaved,
      sponsors: getServerSponsors({ includeOfficerEmail: false }),
    });
  });

  app.delete('/api/sponsors/:id', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canCreateOrManageEvents(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Signed-in officer account required to delete sponsors.',
      });
      return;
    }
    const existing = getSponsorById(req.params.id);
    const ok = deleteServerSponsor(req.params.id);
    if (ok && existing) {
      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'deleted_sponsor',
        targetType: 'sponsor',
        targetId: existing.id,
        targetTitle: existing.sponsorName,
        summary: existing.eventName,
        source: 'officer_portal',
      });
    }
    res.json({ ok, sponsors: getServerSponsors({ includeOfficerEmail: false }) });
  });

  app.post('/api/events/rsvp', async (req, res) => {
    const body = (req.body ?? {}) as {
      eventId?: string;
      eventTitle?: string;
      eventType?: EventTypeTag;
      memberName?: string;
      memberEmail?: string;
      notes?: string;
    };

    const eventId = String(body.eventId || '').trim();
    const serverEvent = getServerEvents().find((e) => e.id === eventId);
    const eventTitle = String(serverEvent?.title || body.eventTitle || '').trim().slice(0, 140);
    const eventType: EventTypeTag =
      serverEvent?.eventType || (body.eventType === 'Competition' ? 'Competition' : 'Social Event');
    const memberName = String(body.memberName || '').trim().slice(0, 80);
    const memberEmail = normalizeOfficerEmail(body.memberEmail);

    if (!eventId || !eventTitle || memberName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(memberEmail)) {
      res.status(400).json({
        ok: false,
        error: 'Valid event, full name, and email address are required to RSVP.',
      });
      return;
    }
    if (
      !isNodeTestRuntime() &&
      (isSyntheticTestEmail(memberEmail) ||
        isSyntheticTestVolunteerRecord({ email: memberEmail, memberName }))
    ) {
      res.status(400).json({
        ok: false,
        error: TEST_VOLUNTEER_REJECT_MESSAGE,
      });
      return;
    }

    const rsvp = upsertEventRsvp({
      eventId,
      eventTitle,
      eventType,
      memberName,
      memberEmail,
      notes: body.notes,
    });

    ensureMemberAccountFromSignup({
      email: memberEmail,
      fullName: memberName,
      source: 'event_rsvp',
    });

    let emailSent = false;
    const baseUrl = getSafePublicBaseUrl(req);
    const confirmToken = issueActionToken({
      kind: 'rsvp_confirm',
      eventId,
      rsvpId: rsvp.id,
      email: memberEmail,
    });
    const confirmUrl = `${baseUrl}/api/events/confirm-rsvp?token=${encodeURIComponent(confirmToken)}`;

    if (eventType === 'Social Event') {
      const html = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:600px;margin:0 auto;background:#FFF9F6;border:1px solid #EBD8CE;border-radius:12px;padding:24px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United · Social Event RSVP</p>
  <h2 style="margin:0 0 10px 0;font-size:21px;">You are signed up for ${escapeHtml(eventTitle)}!</h2>
  <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#5E514C;">
    Hi <b>${escapeHtml(memberName)}</b>, please click the button below to confirm your attendance with one click so our event coordinators (Yuvi &amp; Vini) can prepare seats &amp; supplies.
  </p>
  <div style="margin:18px 0;">
    <a href="${escapeHtml(confirmUrl)}" style="display:inline-block;background:#C93262;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">✓ Confirm Attendance</a>
  </div>
  <p style="margin:0;font-size:12px;color:#5E514C;">Event Time: ${escapeHtml(serverEvent?.eventDateTime || 'See website calendar')} · Location: ${escapeHtml(serverEvent?.location || 'See website details')}</p>
</div>`.trim();

      try {
        const resMail = await sendWebsiteEmail({
          to: memberEmail,
          subject: `[Confirm Attendance] RSVP for ${eventTitle} — All Hearts United`,
          text: `Hi ${memberName}, thanks for RSVPing to ${eventTitle}! Confirm your attendance in one click here: ${confirmUrl}`,
          html,
          replyTo: RECIPIENT_EMAIL,
        });
        emailSent = resMail.emailed;
      } catch (err) {
        console.warn('RSVP confirmation email failed:', err);
      }
    }

    res.json({
      ok: true,
      rsvp,
      confirmationEmailSent: emailSent,
      confirmUrlPreview: !emailSent && process.env.NODE_ENV !== 'production' ? undefined : undefined,
    });
  });

  app.get('/api/events/confirm-rsvp', (req, res) => {
    const token = String(req.query.token || '').trim();
    const payload = verifyActionToken(token);
    if (!payload || payload.kind !== 'rsvp_confirm') {
      res.status(400).send(
        renderBrandedHtmlOutcome({
          title: 'RSVP Link Expired or Invalid',
          subtitle: 'Social Event Attendance',
          body: 'This attendance confirmation link is invalid or expired. Please re-enter your RSVP on the Events section of our website.',
        })
      );
      return;
    }

    const updated = confirmEventRsvpById(payload.rsvpId);
    if (!updated) {
      res.status(404).send(
        renderBrandedHtmlOutcome({
          title: 'RSVP Record Not Found',
          subtitle: 'Social Event Attendance',
          body: 'We could not locate that RSVP registration. Please submit your RSVP again on the Events page.',
        })
      );
      return;
    }

    res.send(
      renderBrandedHtmlOutcome({
        title: 'Attendance Confirmed!',
        subtitle: updated.eventTitle,
        body: `Thank you, ${updated.memberName}! Your attendance status is now Confirmed (${updated.memberEmail}). We look forward to seeing you there!`,
        accentHex: '#14532D',
      })
    );
  });

  app.post('/api/events/attendance', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canManageEventAttendance(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Volunteer Coordinator or Executive Admin access required to update attendance.',
      });
      return;
    }
    const rsvpId = String(req.body?.rsvpId || '').trim();
    const status =
      req.body?.status === 'attended'
        ? 'attended'
        : req.body?.status === 'cancelled'
          ? 'cancelled'
          : 'confirmed';
    const updated = updateEventRsvpStatusByOfficer({
      rsvpId,
      status,
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
    });
    if (!updated) {
      res.status(404).json({ ok: false, error: 'RSVP not found.' });
      return;
    }
    res.json({ ok: true, rsvp: updated });
  });

  // =========================================================================
  // GAMES LEADERBOARD API
  // =========================================================================

  app.get('/api/games/scores', (req, res) => {
    const rawGameId = req.query.gameId as string | undefined;
    const gameId = (rawGameId === 'pink_snake' ? 'pink_sudoku' : rawGameId) as ArcadeGameId | undefined;
    const validGames: ArcadeGameId[] = ['heart_catcher', 'pink_sudoku', 'block_stacker', 'bubble_pop'];
    const filteredGame = gameId && validGames.includes(gameId) ? gameId : undefined;
    res.json({
      ok: true,
      scores: getArcadeLeaderboard(filteredGame, 20),
    });
  });

  app.post('/api/games/scores', (req, res) => {
    const playerName = String(req.body?.playerName || '').trim();
    const rawGameId = String(req.body?.gameId || '');
    const gameId = (rawGameId === 'pink_snake' ? 'pink_sudoku' : rawGameId) as ArcadeGameId;
    const score = Number(req.body?.score);
    const validGames: ArcadeGameId[] = ['heart_catcher', 'pink_sudoku', 'block_stacker', 'bubble_pop'];
    if (playerName.length < 1 || !validGames.includes(gameId) || !Number.isFinite(score) || score < 0) {
      res.status(400).json({ ok: false, error: 'Player name, valid gameId, and non-negative score required.' });
      return;
    }
    const result = submitArcadeScore({ playerName, gameId, score });
    res.json({ ok: true, ...result });
  });

  // =========================================================================
  // RETENTION ANALYTICS & BIWEEKLY EXECUTIVE REPORT (PARI & EXEC BOARD DIRECTOR)
  // =========================================================================

  app.post('/api/analytics/visit', (req, res) => {
    const visitorId = String(req.body?.visitorId || '').trim();
    const signedIn = Boolean(req.body?.signedIn);
    if (!visitorId) {
      res.status(400).json({ ok: false, error: 'visitorId required.' });
      return;
    }
    const summary = recordAnalyticsVisit({ visitorId, signedIn });
    // Trigger automatic biweekly report check lazily on visit
    dispatchBiweeklyReportIfDue().catch(() => {});
    res.json({
      ok: true,
      recorded: true,
      totalPageViews: summary.totalPageViews,
    });
  });

  app.get('/api/analytics/summary', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required for retention & site analytics.',
      });
      return;
    }
    res.json({ ok: true, analytics: computeRetentionAnalytics() });
  });

  app.get('/api/admin/member-accounts', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to view member account diagnostics.',
      });
      return;
    }
    const q = String(req.query.q || '').trim();
    const data = getAdminMemberAccountsSummary(q);
    res.json({ ok: true, ...data });
  });

  app.post('/api/admin/check-signin', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to run sign-in diagnostics.',
      });
      return;
    }
    const action =
      req.body?.action === 'ensure_account' ||
      req.body?.action === 'reset_password_access' ||
      req.body?.action === 'run_self_test'
        ? req.body.action
        : 'inspect';
    const result = runAdminSignInDiagnostic({
      email: typeof req.body?.email === 'string' ? req.body.email : '',
      action,
    });
    res.json({ ok: true, result });
  });

  app.post('/api/admin/sync-member-join', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to sync member join records.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      email?: unknown;
      displayName?: unknown;
      location?: unknown;
      joinedDate?: unknown;
      joinedAtIso?: unknown;
      signupSource?: unknown;
      explicitOverride?: unknown;
      members?: Array<{
        email?: unknown;
        displayName?: unknown;
        location?: unknown;
        joinedDate?: unknown;
        joinedAtIso?: unknown;
        signupSource?: unknown;
      }>;
    };

    const allowedSources = new Set([
      'volunteer_signup',
      'chapter_application',
      'event_rsvp',
      'self_registered',
      'google',
    ]);

    if (Array.isArray(body.members)) {
      const synced = [];
      for (const item of body.members.slice(0, 200)) {
        if (!item || typeof item.email !== 'string') continue;
        const src =
          typeof item.signupSource === 'string' && allowedSources.has(item.signupSource)
            ? (item.signupSource as 'volunteer_signup' | 'chapter_application' | 'event_rsvp' | 'self_registered' | 'google')
            : 'self_registered';
        const outcome = syncMemberJoinToServerStore({
          email: item.email,
          displayName: typeof item.displayName === 'string' ? item.displayName : undefined,
          location: typeof item.location === 'string' ? item.location : undefined,
          joinedDate: typeof item.joinedDate === 'string' ? item.joinedDate : undefined,
          joinedAtIso: typeof item.joinedAtIso === 'string' ? item.joinedAtIso : undefined,
          signupSource: src,
          explicitOverride: false,
        });
        if (outcome.ok && outcome.entry) {
          synced.push(outcome.entry);
        }
      }
      res.json({ ok: true, syncedCount: synced.length, members: synced });
      return;
    }

    const email = typeof body.email === 'string' ? body.email : '';
    const src =
      typeof body.signupSource === 'string' && allowedSources.has(body.signupSource)
        ? (body.signupSource as 'volunteer_signup' | 'chapter_application' | 'event_rsvp' | 'self_registered' | 'google')
        : 'self_registered';
    const result = syncMemberJoinToServerStore({
      email,
      displayName: typeof body.displayName === 'string' ? body.displayName : undefined,
      location: typeof body.location === 'string' ? body.location : undefined,
      joinedDate: typeof body.joinedDate === 'string' ? body.joinedDate : undefined,
      joinedAtIso: typeof body.joinedAtIso === 'string' ? body.joinedAtIso : undefined,
      signupSource: src,
      explicitOverride: Boolean(body.explicitOverride ?? true),
    });

    if (!result.ok) {
      res.status(400).json({ ok: false, error: result.error || 'Could not sync member join.' });
      return;
    }

    res.json({ ok: true, member: result.entry });
  });

  app.post('/api/admin/update-user', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to edit user records.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      id?: unknown;
      originalEmail?: unknown;
      email?: unknown;
      displayName?: unknown;
      location?: unknown;
      joinedDate?: unknown;
      track?: unknown;
      goalHours?: unknown;
    };

    const result = adminUpdateUserRecord({
      id: typeof body.id === 'string' ? body.id : undefined,
      originalEmail: typeof body.originalEmail === 'string' ? body.originalEmail : undefined,
      email: typeof body.email === 'string' ? body.email : undefined,
      displayName: typeof body.displayName === 'string' ? body.displayName : '',
      location: typeof body.location === 'string' ? body.location : undefined,
      joinedDate: typeof body.joinedDate === 'string' ? body.joinedDate : undefined,
      track: typeof body.track === 'string' ? (body.track as MemberTrack) : undefined,
      goalHours:
        typeof body.goalHours === 'number'
          ? body.goalHours
          : typeof body.goalHours === 'string' && body.goalHours.trim()
            ? Number(body.goalHours)
            : undefined,
    });

    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }

    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: 'updated_user_record',
      targetType: 'member_account',
      targetId: result.entry.id,
      targetTitle: `Updated user: ${result.entry.displayName}`,
      memberName: result.entry.displayName,
      memberEmail: result.entry.email,
      reason: [
        result.entry.email || 'no email',
        result.entry.location || 'no location',
        result.entry.createdAtIso ? `joined ${result.entry.createdAtIso.slice(0, 10)}` : '',
      ]
        .filter(Boolean)
        .join(' · '),
      source: 'officer_portal',
    });

    res.json({ ok: true, member: result.entry });
  });

  // =========================================================================
  // GOOGLE FORM PAST & LIVE RESPONSE SYNC (EXECUTIVE ADMIN + WEBHOOK)
  // =========================================================================

  app.get('/api/admin/google-form/responses', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to review Google Form responses.',
      });
      return;
    }
    res.json({ ok: true, ...getGoogleFormDashboardData() });
  });

  app.post('/api/admin/google-form/sync', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to sync Google Form responses.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      formId?: unknown;
      formUrl?: unknown;
      csvText?: unknown;
    };

    const rawFormRef =
      typeof body.formId === 'string' && body.formId.trim()
        ? body.formId.trim()
        : typeof body.formUrl === 'string' && body.formUrl.trim()
          ? body.formUrl.trim()
          : DEFAULT_GOOGLE_FORM_ID;

    const formId = extractGoogleFormId(rawFormRef);
    if (!formId) {
      res.status(400).json({
        ok: false,
        error: 'Please enter a valid Google Form URL or Form ID.',
      });
      return;
    }

    if (typeof body.csvText === 'string' && body.csvText.trim().length > 0) {
      const parsedRecords = parseGoogleFormsCsv(body.csvText, formId);
      const filteredRecords = isNodeTestRuntime()
        ? parsedRecords
        : parsedRecords.filter((r) => !isSyntheticTestVolunteerRecord(r));
      if (filteredRecords.length === 0) {
        res.status(400).json({
          ok: false,
          error:
            parsedRecords.length > 0
              ? TEST_VOLUNTEER_REJECT_MESSAGE
              : 'No valid rows with email addresses were detected in the uploaded CSV. Ensure the CSV has an Email column.',
        });
        return;
      }
      const outcome = upsertGoogleFormResponses({
        formId,
        records: filteredRecords,
      });
      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'synced_google_form',
        targetType: 'google_form',
        targetId: formId,
        targetTitle: `Imported ${parsedRecords.length} Google Form response(s) via CSV`,
        reason: `${outcome.addedCount} added · ${outcome.updatedCount} updated · ${outcome.accountsCreatedCount} new accounts created`,
        source: 'officer_portal',
      });
      res.json({ ok: true, mode: 'csv_import', ...outcome });
      return;
    }

    const googleAccessToken = String(req.header('X-Google-Access-Token') || '').trim();
    if (!googleAccessToken) {
      res.status(400).json({
        ok: false,
        error:
          'Google Workspace permission token is required for live Google Forms API sync. Click "Connect Google & Sync Form Responses" above, or import a Google Forms CSV.',
      });
      return;
    }

    try {
      const formRes = await fetch(
        `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}`,
        {
          headers: { Authorization: `Bearer ${googleAccessToken}` },
        }
      );
      if (!formRes.ok) {
        const errBody = await formRes.json().catch(() => ({})) as {
          error?: { message?: string };
        };
        const statusMsg =
          formRes.status === 401
            ? 'Google access token expired—please reconnect Google Workspace.'
            : formRes.status === 403 || formRes.status === 404
              ? 'This Google account cannot read the form yet. Make sure the Google Form is owned by or shared (Editor/Viewer) with your signed-in Google account.'
              : errBody.error?.message || `Google Forms API returned HTTP ${formRes.status}.`;
        res.status(formRes.status === 401 ? 401 : 400).json({
          ok: false,
          error: statusMsg,
        });
        return;
      }

      const schema = (await formRes.json()) as RawGoogleFormSchema;
      const allResponses: RawGoogleFormResponsePayload[] = [];
      let pageToken = '';
      for (let page = 0; page < 20; page += 1) {
        const url = new URL(
          `https://forms.googleapis.com/v1/forms/${encodeURIComponent(formId)}/responses`
        );
        url.searchParams.set('pageSize', '200');
        if (pageToken) {
          url.searchParams.set('pageToken', pageToken);
        }
        const respRes = await fetch(url.toString(), {
          headers: { Authorization: `Bearer ${googleAccessToken}` },
        });
        if (!respRes.ok) {
          const errBody = await respRes.json().catch(() => ({})) as {
            error?: { message?: string };
          };
          res.status(respRes.status === 401 ? 401 : 400).json({
            ok: false,
            error:
              errBody.error?.message ||
              `Failed to fetch responses from Google Forms API (HTTP ${respRes.status}).`,
          });
          return;
        }
        const pageJson = (await respRes.json()) as {
          responses?: RawGoogleFormResponsePayload[];
          nextPageToken?: string;
        };
        if (Array.isArray(pageJson.responses)) {
          allResponses.push(...pageJson.responses);
        }
        if (!pageJson.nextPageToken) break;
        pageToken = pageJson.nextPageToken;
      }

      const { formTitle, records } = parseGoogleFormApiResponses({
        formId,
        schema,
        responses: allResponses,
      });
      const filteredRecords = isNodeTestRuntime()
        ? records
        : records.filter((r) => !isSyntheticTestVolunteerRecord(r));
      const outcome = upsertGoogleFormResponses({
        formId,
        formTitle,
        records: filteredRecords,
      });

      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'synced_google_form',
        targetType: 'google_form',
        targetId: formId,
        targetTitle: `Synced "${formTitle}" (${records.length} response(s))`,
        reason: `${outcome.addedCount} added · ${outcome.updatedCount} updated · ${outcome.accountsCreatedCount} new website accounts created`,
        source: 'officer_portal',
      });

      res.json({ ok: true, mode: 'google_forms_api', ...outcome });
    } catch (syncErr) {
      console.error('Google Form sync error:', syncErr);
      res.status(502).json({
        ok: false,
        error: 'Unable to reach Google Forms API right now. Please try again shortly.',
      });
    }
  });

  app.post('/api/webhooks/google-form', async (req, res) => {
    const configuredSecret = String(process.env.GOOGLE_FORM_WEBHOOK_SECRET || '').trim();
    const providedSecret = String(
      req.header('X-Webhook-Secret') ||
        (typeof req.body?.secret === 'string' ? req.body.secret : '')
    ).trim();

    let authorized = false;
    if (configuredSecret && providedSecret) {
      const a = Buffer.from(configuredSecret);
      const b = Buffer.from(providedSecret);
      if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
        authorized = true;
      }
    }
    if (!authorized) {
      const sessionUser = await authenticateRequest(req);
      if (sessionUser && canAccessExecutiveAdmin(sessionUser.role)) {
        authorized = true;
      }
    }

    if (!authorized) {
      res.status(403).json({
        ok: false,
        error:
          'Unauthorized Google Form webhook push. Provide a matching X-Webhook-Secret header or Executive Admin session.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      formId?: unknown;
      formTitle?: unknown;
      responses?: Array<Record<string, unknown>>;
      answersByTitle?: Record<string, unknown>;
      responseId?: unknown;
      respondentEmail?: unknown;
      submittedAtIso?: unknown;
      fullName?: unknown;
      email?: unknown;
      city?: unknown;
      state?: unknown;
      country?: unknown;
      locationScope?: unknown;
      location?: unknown;
      selectedActivities?: unknown;
      availability?: unknown;
      notes?: unknown;
    };

    const formId = extractGoogleFormId(typeof body.formId === 'string' ? body.formId : DEFAULT_GOOGLE_FORM_ID) || DEFAULT_GOOGLE_FORM_ID;
    const rawItems = Array.isArray(body.responses)
      ? body.responses
      : [body as unknown as Record<string, unknown>];

    const records = [];
    for (const item of rawItems.slice(0, 200)) {
      if (!item || typeof item !== 'object') continue;
      const answersObj: Record<string, string> = {};
      const answersSource =
        item.answersByTitle && typeof item.answersByTitle === 'object'
          ? (item.answersByTitle as Record<string, unknown>)
          : item.answers && typeof item.answers === 'object'
            ? (item.answers as Record<string, unknown>)
            : null;
      if (answersSource) {
        for (const [k, v] of Object.entries(answersSource)) {
          if (v !== undefined && v !== null) {
            answersObj[k] = Array.isArray(v) ? v.map((x) => String(x)).join(', ') : String(v);
          }
        }
      } else {
        if (item.fullName) answersObj['Full Name'] = String(item.fullName);
        if (item.email) answersObj['Email'] = String(item.email);
        if (item.locationScope) {
          answersObj['Are you located in the United States or outside?'] =
            String(item.locationScope) === 'us' ? 'United States' : 'Outside the U.S.';
        }
        if (item.city) answersObj['City'] = String(item.city);
        if (item.state) answersObj['State / Province'] = String(item.state);
        if (item.country) answersObj['Country'] = String(item.country);
        if (item.location) answersObj['Location'] = String(item.location);
        if (Array.isArray(item.selectedActivities)) {
          answersObj['Activities'] = item.selectedActivities.map((s) => String(s)).join(', ');
        } else if (typeof item.selectedActivities === 'string') {
          answersObj['Activities'] = item.selectedActivities;
        }
        if (item.availability) answersObj['Availability'] = String(item.availability);
        if (item.notes) answersObj['Notes'] = String(item.notes);
      }

      const normalized = normalizeMappedFormFields({
        formId,
        responseId: typeof item.responseId === 'string' ? item.responseId : undefined,
        respondentEmail:
          typeof item.respondentEmail === 'string'
            ? item.respondentEmail
            : typeof item.email === 'string'
              ? item.email
              : undefined,
        submittedAtIso: typeof item.submittedAtIso === 'string' ? item.submittedAtIso : undefined,
        answersByTitle: answersObj,
        sourceMethod: 'apps_script_webhook',
      });
      if (normalized) records.push(normalized);
    }

    const filteredRecords = isNodeTestRuntime()
      ? records
      : records.filter((r) => !isSyntheticTestVolunteerRecord(r));
    if (filteredRecords.length === 0) {
      res.status(400).json({
        ok: false,
        error:
          records.length > 0
            ? TEST_VOLUNTEER_REJECT_MESSAGE
            : 'No valid Google Form response with an email address was provided.',
      });
      return;
    }

    const outcome = upsertGoogleFormResponses({
      formId,
      formTitle: typeof body.formTitle === 'string' ? body.formTitle : undefined,
      records: filteredRecords,
    });
    let welcomeEmailsSent = 0;
    for (const acc of outcome.newAccounts) {
      try {
        const resWelcome = await sendAutomatedWelcomeEmail({
          recipientEmail: acc.email,
          memberName: acc.fullName,
          selectedActivities: acc.selectedActivities,
          availability: acc.availability,
          location: acc.location,
          sourceLabel: 'Google Form Sign-Up',
          notifyFounder: true,
        });
        if (resWelcome.emailed) welcomeEmailsSent += 1;
      } catch (welcomeErr) {
        console.warn('Google Form welcome email dispatch skipped:', welcomeErr);
      }
    }
    res.json({ ok: true, mode: 'apps_script_webhook', welcomeEmailsSent, ...outcome });
  });

  app.get('/api/reports/biweekly', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({ ok: false, error: 'Executive Admin sign-in required.' });
      return;
    }
    res.json({ ok: true, report: buildBiweeklyExecutiveReport(14) });
  });

  app.post('/api/reports/biweekly/send', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({ ok: false, error: 'Executive Admin sign-in required.' });
      return;
    }
    const report = buildBiweeklyExecutiveReport(14);
    try {
      const mailRes = await sendWebsiteEmail({
        to: report.recipients.length > 0 ? report.recipients : [RECIPIENT_EMAIL],
        subject: report.subject,
        text: report.plainTextBody,
        html: report.htmlBody,
        replyTo: RECIPIENT_EMAIL,
      });
      if (mailRes.emailed) {
        markBiweeklyReportSent();
      }
      appendAuditLog({
        officerName: user.displayName,
        officerEmail: user.email,
        officerRole: user.role,
        action: 'dispatched_biweekly_report',
        targetType: 'report',
        targetId: report.periodEndIso,
        targetTitle: `Biweekly Executive Report -> ${report.recipients.join(', ')}`,
        source: 'officer_portal',
      });
      res.json({
        ok: true,
        emailed: mailRes.emailed,
        reason: mailRes.reason,
        recipients: report.recipients,
        report,
      });
    } catch (err) {
      console.error('Biweekly report dispatch error:', err);
      res.status(500).json({ ok: false, error: 'Unable to send biweekly executive report email.' });
    }
  });

  // =========================================================================
  // EXISTING ADMIN & CERTIFICATE ROUTES (Updated to Unified Officer Auth)
  // =========================================================================

  app.post('/api/monthly-report', async (req, res) => {
    try {
      const user = await authenticateRequest(req);
      if (!user || !canAccessExecutiveAdmin(user.role)) {
        res.status(403).json({ ok: false, error: 'Executive Admin sign-in required to dispatch monthly reports.' });
        return;
      }

      const { monthLabel, subject, htmlBody, plainTextBody } = req.body ?? {};
      if (typeof subject !== 'string' || typeof htmlBody !== 'string' || typeof plainTextBody !== 'string' || !subject.trim()) {
        res.status(400).json({ ok: false, error: 'Invalid monthly report payload.' });
        return;
      }

      const result = await sendWebsiteEmail({
        to: RECIPIENT_EMAIL,
        subject: subject.trim().slice(0, 160),
        text: plainTextBody,
        html: htmlBody,
      });

      res.json({
        ok: true,
        emailed: result.emailed,
        reason: result.reason,
        recipientEmail: RECIPIENT_EMAIL,
        monthLabel: typeof monthLabel === 'string' ? monthLabel : '',
      });
    } catch (error) {
      console.error('Monthly report email error:', error);
      res.status(500).json({ ok: false, error: 'Failed to send monthly member report email.' });
    }
  });

  app.post('/api/test-email', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !isAnyOfficerRole(user.role)) {
      res.status(403).json({ ok: false, error: 'Signed-in officer account required to run email tests.' });
      return;
    }

    const body = (req.body ?? {}) as {
      to?: string;
      templateType?:
        | 'full_test_run'
        | 'welcome_certificate_preview'
        | 'event_opportunity_preview'
        | 'denial_preview'
        | 'approval_preview'
        | 'signup_preview'
        | 'biweekly_preview'
        | 'event_blast_preview'
        | 'custom';
      customSubject?: string;
      customBody?: string;
      sampleMemberName?: string;
      sampleCategory?: string;
    };

    const recipient = String(body.to || user.email || RECIPIENT_EMAIL).trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ ok: false, error: 'Please provide a valid recipient email.' });
      return;
    }

    const sampleName = String(body.sampleMemberName || user.displayName || 'Jane Doe').trim().slice(0, 80);
    const sampleCat = String(body.sampleCategory || 'Digital Graphic Design').trim().slice(0, 80);
    const template = body.templateType || 'full_test_run';
    const volunteerRecipientCount = getVolunteerEventNotificationRecipients().length;
    const emailCfg = getEmailTransportConfig();

    let subject = '[TEST EMAIL] All Hearts United Email Delivery Verification';
    let summary = 'Personalized test email preview from All Hearts United Officer Portal.';
    let bodyText = 'This is a live test email dispatched from All Hearts United for Health.';
    let violatedRules: string[] = [];
    let approved = true;
    let customHtml: string | null = null;
    let testAttachments: Array<{ filename: string; content: string | Buffer; contentType?: string }> | undefined;
    let attachedPdfFilename: string | undefined;
    let attachedPdfBase64: string | undefined;

    if (template === 'welcome_certificate_preview') {
      subject = '[TEST] Welcome to the All Hearts United Family!';
      summary = 'Official volunteer welcome letter signed by Pari Desai with PDF certificate attached.';
      bodyText = [
        `Hi ${sampleName},`,
        '',
        'We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.',
        '',
        'Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.',
        '',
        'With profound gratitude and appreciation for your dedicated service,',
        '',
        'Pari Desai',
        'Founder & President, All Hearts United for Health',
      ].join('\n');
      customHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:0 auto;color:#1D1716;background:#FFFFFF;padding:24px 20px;line-height:1.65;font-size:14px;">
  <p style="margin:0 0 16px 0;">Hi ${escapeHtml(sampleName)},</p>
  <p style="margin:0 0 16px 0;">We are so incredibly happy to officially welcome you to the All Hearts United for Health family! Your decision to offer your valuable time and talents is a beautiful gift, and we are deeply honored that you have chosen to dedicate your unique spirit to our shared mission. By joining our ranks, you are becoming an integral part of a passionate, nationwide network dedicated to saving lives, preventing heart disease, and promoting cardiovascular wellness. We cannot wait to see how you make your mark and watch your impact grow within our community.</p>
  <p style="margin:0 0 16px 0;">Attached to this email you will find your Official Welcome Certificate to mark the beginning of your journey with us.</p>
  <p style="margin:0 0 16px 0;">With profound gratitude and appreciation for your dedicated service,</p>
  <p style="margin:0;"><strong>Pari Desai</strong><br/>Founder &amp; President, All Hearts United for Health</p>
</div>`.trim();

      const welcomeCert = buildCertificateContent({
        templateId: 'volunteer_welcome',
        volunteerName: sampleName,
        dateIssued: formatCertificateDate(),
      });
      try {
        const pdfAtt = await buildCertificatePdfAttachment(welcomeCert);
        testAttachments = [pdfAtt];
        attachedPdfFilename = pdfAtt.filename;
        attachedPdfBase64 = pdfAtt.content.toString('base64');
      } catch (pdfErr) {
        console.warn('Test welcome PDF generation failed:', pdfErr);
      }
      approved = true;
    } else if (template === 'full_test_run') {
      subject = `[SELF TEST RUN · ${user.displayName}] All Automated Emails Verified — All Hearts United`.slice(0, 160);
      summary = `Officer self-test run triggered by ${user.displayName} (${getOfficerRoleDisplayLabel(user.role)}).`;
      bodyText = [
        `Hi ${user.displayName},`,
        '',
        'This is your end-to-end automated email test run from All Hearts United for Health!',
        '',
        'Verified Automated Channels:',
        `• New Event & Competition Volunteer Blasts (${volunteerRecipientCount} volunteer recipients enrolled)`,
        '• Officer Hours Approval & AI Denial Feedback Emails',
        '• Volunteer & Research Welcome Certificate Emails',
        '• Biweekly Personalized Opportunity Digests & Monday/Thursday Event Countdowns',
        '• Community Suggestions & Chapter Application Alerts',
        '• Executive Biweekly Retention & New Member Reports',
        '',
        `SMTP Mail Server Status: ${emailCfg.configured ? 'Connected & Active' : 'Pending SMTP Secrets (configure SMTP_USER + SMTP_PASS or send directly with Gmail Dispatcher)'}`,
      ].join('\n');
      approved = true;
    } else if (template === 'event_opportunity_preview') {
      subject = `[TEST RUN · New Opportunity] Spring Community Heart Health Workshop — All Hearts United`.slice(0, 160);
      summary = `New event volunteer opportunity blast preview (${volunteerRecipientCount} volunteer recipients).`;
      bodyText = [
        `Hi ${sampleName},`,
        '',
        'A new Community Event opportunity just went live — come participate and earn volunteer hours!',
        'When: Upcoming Saturday · 2:00 PM | Where: Zoom & Local Chapters',
        'RSVP and submit hours directly inside the All Hearts United website.',
      ].join('\n');
      approved = true;
    } else if (template === 'denial_preview') {
      subject = `[TEST EMAIL · Revision Needed] "${sampleCat}" — All Hearts United`;
      summary = 'Missing AHA/CDC statistic citation at the bottom of the graphic.';
      violatedRules = [
        'Cite authoritative cardiovascular statistics (AHA, CDC, or NIH) clearly at the bottom of the graphic.',
      ];
      bodyText = `Hi ${sampleName},\n\nOur officer review noticed your "${sampleCat}" submission is missing an AHA/CDC source citation at the bottom.`;
      approved = false;
    } else if (template === 'approval_preview') {
      subject = `[TEST EMAIL · Hours Verified] +1.00 hr — ${sampleCat} — All Hearts United`;
      summary = 'Passed all visual branding and AHA source citation guidelines.';
      bodyText = `Hi ${sampleName},\n\nGreat work! Your "${sampleCat}" submission was approved for +1.00 verified volunteer hour.`;
      approved = true;
    } else if (template === 'signup_preview') {
      subject = `[TEST EMAIL · Sign-Up] ${sampleName} joined Volunteer & Research — All Hearts United`;
      summary = `Free unified Volunteer & Research sign-up alert (${sampleCat}).`;
      bodyText = `Automated sign-up routing verified for ${sampleName} (${sampleCat}).`;
      approved = true;
    } else if (template === 'biweekly_preview') {
      subject = `[TEST EMAIL · Biweekly Reminder] New Opportunities in ${sampleCat} — All Hearts United`;
      summary = 'Biweekly opportunity digest.';
      bodyText = `Hi ${sampleName},\n\nHere is your biweekly reminder based on your saved activity preference (${sampleCat}).`;
      approved = true;
    } else if (template === 'event_blast_preview') {
      subject = `[TEST EMAIL · Monday Event Reminder] Community CPR & Blood Pressure Workshop — All Hearts United`;
      summary = 'Twice-weekly community countdown blast.';
      bodyText = `Hi ${sampleName},\n\nJoin us for our upcoming Community CPR & Heart Health Workshop!`;
      approved = true;
    } else {
      subject = `[TEST EMAIL] ${String(body.customSubject || 'All Hearts United Test').trim().slice(0, 140)}`;
      bodyText = String(body.customBody || 'Custom test email dispatched from Officer Portal.').trim().slice(0, 2000);
      summary = 'Officer custom test email dispatch.';
      approved = true;
    }

    const html =
      customHtml ||
      buildServerReviewEmailHtml({
        approved,
        memberName: sampleName,
        opportunityTitle:
          template === 'full_test_run'
            ? 'Automated Email System Test Run'
            : template === 'event_opportunity_preview'
              ? 'New Event Volunteer Invitation'
              : template === 'custom'
                ? 'Officer Test Dispatch'
                : `Sample ${sampleCat} Preview`,
        category: sampleCat,
        hours: 1,
        summary,
        violatedRules,
        personalizedBody: bodyText,
        statusHeading:
          template === 'full_test_run'
            ? 'Officer Automated Email Test Run'
            : template === 'event_opportunity_preview'
              ? 'New Volunteer Opportunity Invitation'
              : undefined,
      });

    let result: { emailed: boolean; reason?: string; recipientEmail: string } = {
      emailed: false,
      reason: 'smtp_not_configured',
      recipientEmail: recipient,
    };
    try {
      result = await sendWebsiteEmail({
        to: recipient,
        subject,
        text: bodyText,
        html,
        replyTo: RECIPIENT_EMAIL,
        attachments: testAttachments,
      });
    } catch (err) {
      console.error('Test email send error:', err);
      result = {
        emailed: false,
        reason: err instanceof Error ? `SMTP error: ${err.message}` : 'Unable to send test email via SMTP.',
        recipientEmail: recipient,
      };
    }

    appendAuditLog({
      officerName: user.displayName,
      officerEmail: user.email,
      officerRole: user.role,
      action: 'tested_email_delivery',
      targetType: 'system',
      targetId: template,
      targetTitle: `Self-test email (${template}) -> ${recipient}`,
      summary: result.emailed ? 'Dispatched via SMTP' : `Preview compiled (${result.reason || 'smtp_not_configured'})`,
      source: 'officer_portal',
    });

    res.json({
      ok: true,
      emailed: result.emailed,
      reason: result.reason,
      smtpConfigured: emailCfg.configured,
      volunteerRecipientCount,
      recipientEmail: recipient,
      previewSubject: subject,
      previewText: bodyText,
      previewHtml: html,
      attachedPdfFilename,
      attachedPdfBase64,
    });
  });

  app.post('/api/cadence-emails', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !isAnyOfficerRole(user.role)) {
      res.status(403).json({ ok: false, error: 'Signed-in officer account required to dispatch cadence emails.' });
      return;
    }

    const body = (req.body ?? {}) as {
      mode?: 'biweekly' | 'event_mon_thu';
      recipients?: Array<{
        name?: string;
        email?: string;
        selectedActivities?: string[];
        noPreference?: boolean;
      }>;
      customOpportunityHighlight?: string;
      eventTitle?: string;
      eventDateTime?: string;
      eventLocation?: string;
      eventDescription?: string;
      blastDay?: 'Monday' | 'Thursday';
      flyerLink?: string;
      rsvpUrl?: string;
    };

    const mode = body.mode === 'event_mon_thu' ? 'event_mon_thu' : 'biweekly';
    const rawRecipients =
      Array.isArray(body.recipients) && body.recipients.length > 0
        ? body.recipients
        : getVolunteerEventNotificationRecipients().map((r) => ({
            name: r.displayName,
            email: r.email,
            selectedActivities: [] as string[],
            noPreference: true,
          }));
    const seenEmails = new Set<string>();
    const cleanRecipients: Array<{
      name: string;
      email: string;
      selectedActivities: string[];
      noPreference: boolean;
    }> = [];

    for (const r of rawRecipients.slice(0, 500)) {
      const email = String(r?.email || '').trim().slice(0, 120);
      const key = email.toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || seenEmails.has(key)) continue;
      seenEmails.add(key);
      cleanRecipients.push({
        name: String(r?.name || 'Heart Member').trim().slice(0, 80) || 'Heart Member',
        email,
        selectedActivities: Array.isArray(r?.selectedActivities)
          ? r.selectedActivities.map((s) => String(s).trim()).filter(Boolean).slice(0, 10)
          : [],
        noPreference: Boolean(r?.noPreference),
      });
    }

    if (cleanRecipients.length === 0) {
      res.status(400).json({ ok: false, error: 'No valid recipient emails provided.' });
      return;
    }

    const blastDay = body.blastDay === 'Thursday' ? 'Thursday' : 'Monday';
    const eventTitle = String(body.eventTitle || 'Community Heart Health Workshop').trim().slice(0, 140);
    const eventLocation = String(body.eventLocation || 'See website details').trim().slice(0, 160);
    const eventDescription = String(
      body.eventDescription || 'Join us for interactive cardiovascular literacy and community volunteer hours.'
    )
      .trim()
      .slice(0, 800);
    const customHighlight = String(body.customOpportunityHighlight || '').trim().slice(0, 400);

    let emailedCount = 0;
    let skippedNoSmtpCount = 0;

    for (const rec of cleanRecipients) {
      const isNoPref = rec.noPreference || rec.selectedActivities.length === 0;
      const focusLabel = isNoPref
        ? 'No Preference (All Remote & Event Opportunities)'
        : rec.selectedActivities.join(', ');

      const subject =
        mode === 'biweekly'
          ? `[Biweekly Reminder] New Opportunities in ${isNoPref ? 'Remote Heart Advocacy' : rec.selectedActivities.slice(0, 2).join(' & ')} — All Hearts United`.slice(0, 160)
          : `[${blastDay} Event Reminder] ${eventTitle} — All Hearts United`.slice(0, 160);

      const text =
        mode === 'biweekly'
          ? [
              `Hi ${rec.name},`,
              '',
              `Here is your biweekly reminder based on your saved activity preference: ${focusLabel}.`,
              ...(customHighlight ? ['', `Highlight: ${customHighlight}`] : []),
              '',
              `Upload completed work anytime in the Research & Volunteer Portal.`,
              `Pari Desai — All Hearts United for Health (${RECIPIENT_EMAIL})`,
            ].join('\n')
          : [
              `Hi ${rec.name},`,
              '',
              `Twice-weekly ${blastDay} Event Reminder: ${eventTitle}`,
              `When: ${body.eventDateTime || 'Upcoming'} | Where: ${eventLocation}`,
              '',
              eventDescription,
              ...(body.rsvpUrl ? [`RSVP: ${body.rsvpUrl}`] : []),
              ...(body.flyerLink ? [`Flyer: ${body.flyerLink}`] : []),
            ].join('\n');

      const html = `<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;"><p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United for Health · ${mode === 'biweekly' ? 'Biweekly Digest' : `${blastDay} Event Countdown`}</p><h2 style="margin:0 0 10px 0;font-size:20px;">${escapeHtml(subject)}</h2><p style="font-size:13px;line-height:1.6;white-space:pre-line;">${escapeHtml(text)}</p></div>`;

      try {
        const sendRes = await sendWebsiteEmail({
          to: rec.email,
          subject,
          text,
          html,
          replyTo: RECIPIENT_EMAIL,
        });
        if (sendRes.emailed) emailedCount += 1;
        else {
          skippedNoSmtpCount += 1;
          break;
        }
      } catch (err) {
        console.warn(`Cadence email send failed for ${rec.email}:`, err);
        skippedNoSmtpCount += 1;
      }
    }

    if (skippedNoSmtpCount > 0 && emailedCount === 0) {
      skippedNoSmtpCount = cleanRecipients.length;
    }

    res.json({
      ok: true,
      mode,
      emailedCount,
      skippedNoSmtpCount,
      totalRecipients: cleanRecipients.length,
    });
  });

  app.post('/api/send-certificate', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to email official certificates.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      recipientEmail?: string;
      templateId?: CertificateTemplateId;
      volunteerName?: string;
      chapterName?: string;
      leaderName?: string;
      hours?: number | string;
      dateIssued?: string;
    };

    const recipientEmail = String(body.recipientEmail || '').trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ ok: false, error: 'Please provide a valid recipient email address.' });
      return;
    }

    const allowedTemplates: CertificateTemplateId[] = [
      'volunteer_welcome',
      'individual_hours',
      'chapter_welcome',
      'chapter_milestone',
    ];
    const templateId: CertificateTemplateId = allowedTemplates.includes(body.templateId as CertificateTemplateId)
      ? (body.templateId as CertificateTemplateId)
      : 'volunteer_welcome';

    const cert = buildCertificateContent({
      templateId,
      volunteerName: String(body.volunteerName || '').trim().slice(0, 100),
      chapterName: String(body.chapterName || '').trim().slice(0, 120),
      leaderName: String(body.leaderName || '').trim().slice(0, 100),
      hours: body.hours,
      dateIssued: String(body.dateIssued || '').trim().slice(0, 60),
    });
    const emailPayload = buildCertificateEmailPayload(cert);
    let certAttachment: { filename: string; content: string | Buffer; contentType: string } =
      emailPayload.attachment;
    try {
      certAttachment = await buildCertificatePdfAttachment(cert);
    } catch (pdfErr) {
      console.warn('PDF certificate generation failed; falling back to printable HTML:', pdfErr);
    }

    try {
      if (templateId === 'volunteer_welcome') {
        const welcomeRes = await sendAutomatedWelcomeEmail({
          recipientEmail,
          memberName: String(body.volunteerName || 'Official Volunteer').trim().slice(0, 100),
          sourceLabel: 'Official Welcome Certificate',
          notifyFounder: false,
        });
        res.json({
          ok: true,
          emailed: welcomeRes.emailed,
          reason: welcomeRes.reason,
          recipientEmail,
          subject: welcomeRes.subject,
        });
        return;
      }

      const result = await sendWebsiteEmail({
        to: recipientEmail,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        replyTo: RECIPIENT_EMAIL,
        attachments: [certAttachment],
      });

      res.json({
        ok: true,
        emailed: result.emailed,
        reason: result.reason,
        recipientEmail,
        subject: emailPayload.subject,
      });
    } catch (err) {
      console.error('Certificate email send error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? `SMTP error: ${err.message}` : 'Unable to send certificate email via SMTP.',
      });
    }
  });

  app.post('/api/admin/send-preview-email', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user) {
      res.status(401).json({
        ok: false,
        error:
          'Your admin session expired—please sign out and sign back in with allheartsunited.official@gmail.com to send practice or preview emails.',
      });
      return;
    }
    if (!canAccessExecutiveAdmin(user.role)) {
      res.status(403).json({
        ok: false,
        error: 'Executive Admin sign-in required to send practice or preview emails.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      toEmail?: string;
      subject?: string;
      text?: string;
      html?: string;
      templateId?: string;
      isPractice?: boolean;
      volunteerName?: string;
      chapterName?: string;
      leaderName?: string;
      hours?: number | string;
    };

    const recipientEmail = String(body.toEmail || RECIPIENT_EMAIL).trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
      res.status(400).json({ ok: false, error: 'Please enter a valid recipient email address.' });
      return;
    }

    const rawSubject = String(body.subject || 'All Hearts United for Health — Email Preview')
      .trim()
      .slice(0, 200);
    const subject = body.isPractice
      ? rawSubject.startsWith('[TEST]')
        ? rawSubject
        : `[TEST] ${rawSubject}`.slice(0, 210)
      : rawSubject;
    const text = String(body.text || '').slice(0, 40_000);
    const html = String(body.html || '').slice(0, 80_000);

    if (!text && !html) {
      res.status(400).json({ ok: false, error: 'Email content cannot be empty.' });
      return;
    }

    let attachments: Array<{ filename: string; content: string | Buffer; contentType?: string }> | undefined;
    let attachedPdfFilename: string | undefined;
    let attachedPdfBase64: string | undefined;

    const certMap: Record<string, CertificateTemplateId> = {
      signup_member_welcome: 'volunteer_welcome',
      cert_volunteer_welcome: 'volunteer_welcome',
      cert_individual_hours: 'individual_hours',
      cert_chapter_recognition: Number(body.hours) > 0 ? 'chapter_milestone' : 'chapter_welcome',
    };
    const mappedCertTemplate = body.templateId ? certMap[body.templateId] : undefined;
    if (mappedCertTemplate) {
      const cert = buildCertificateContent({
        templateId: mappedCertTemplate,
        volunteerName: String(body.volunteerName || 'Official Volunteer').trim().slice(0, 100),
        chapterName: String(body.chapterName || '').trim().slice(0, 120),
        leaderName: String(body.leaderName || '').trim().slice(0, 100),
        hours: body.hours,
        dateIssued: formatCertificateDate(),
      });
      try {
        const pdfAtt = await buildCertificatePdfAttachment(cert);
        attachments = [pdfAtt];
        attachedPdfFilename = pdfAtt.filename;
        attachedPdfBase64 = pdfAtt.content.toString('base64');
      } catch (pdfErr) {
        console.warn('Preview PDF generation failed; falling back to HTML attachment:', pdfErr);
        const fallbackPayload = buildCertificateEmailPayload(cert);
        attachments = [fallbackPayload.attachment];
      }
    }

    let result: { emailed: boolean; reason?: string; recipientEmail: string } = {
      emailed: false,
      reason: 'smtp_not_configured',
      recipientEmail,
    };
    try {
      result = await sendWebsiteEmail({
        to: recipientEmail,
        subject,
        text,
        html: html || undefined,
        replyTo: RECIPIENT_EMAIL,
        attachments,
      });
    } catch (err) {
      console.error('Preview email send error:', err);
      result = {
        emailed: false,
        reason: err instanceof Error ? `SMTP error: ${err.message}` : 'Unable to send email via SMTP.',
        recipientEmail,
      };
    }

    res.json({
      ok: true,
      emailed: result.emailed,
      reason: result.reason,
      recipientEmail,
      subject,
      previewText: text,
      previewHtml: html,
      attachedPdfFilename,
      attachedPdfBase64,
    });
  });

  app.post('/api/auto-certificate', async (req, res) => {
    const user = await authenticateRequest(req);
    if (!user || !user.email) {
      res.status(401).json({
        ok: false,
        error: 'Verified sign-in required for automated member certificates.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      templateId?: string;
      volunteerName?: string;
      hours?: number | string;
      dateIssued?: string;
      triggerReason?: string;
    };

    const templateId =
      body.templateId === 'individual_hours'
        ? 'individual_hours'
        : body.templateId === 'volunteer_welcome'
          ? 'volunteer_welcome'
          : null;

    if (!templateId) {
      res.status(400).json({
        ok: false,
        error: 'Automated member certificates only support volunteer_welcome or individual_hours.',
      });
      return;
    }

    const numericHours = Number(body.hours);
    if (
      templateId === 'individual_hours' &&
      (!Number.isFinite(numericHours) || numericHours <= 0 || numericHours > 10000)
    ) {
      res.status(400).json({
        ok: false,
        error: 'Valid positive verified hours are required for an individual hours certificate.',
      });
      return;
    }

    const volunteerName = String(body.volunteerName || user.displayName || 'Official Volunteer')
      .trim()
      .slice(0, 100);
    const cert = buildCertificateContent({
      templateId,
      volunteerName,
      hours: templateId === 'individual_hours' ? numericHours : 0,
      dateIssued: String(body.dateIssued || '').trim().slice(0, 60) || formatCertificateDate(),
    });

    let triggerNote =
      'Welcome to All Hearts United for Health! Here is your Official Volunteer Welcome certificate.';
    if (templateId === 'individual_hours') {
      const reason = String(body.triggerReason || '').trim();
      triggerNote =
        reason === 'goal_and_milestone_reached'
          ? `Congratulations on reaching both your service goal and milestone (${cert.resolvedVariables['{{Hours}}']} verified hours)! Here is your Individual Volunteer Certificate.`
          : reason === 'milestone_reached'
            ? `Congratulations on reaching the ${cert.resolvedVariables['{{Hours}}']}-hour verified milestone! Here is your Individual Volunteer Certificate.`
            : `Congratulations on reaching your service goal (${cert.resolvedVariables['{{Hours}}']} verified hours)! Here is your Individual Volunteer Certificate.`;
    }

    const emailPayload = buildCertificateEmailPayload(cert, { triggerNote });

    try {
      if (templateId === 'volunteer_welcome') {
        const welcomeRes = await sendAutomatedWelcomeEmail({
          recipientEmail: user.email,
          memberName: volunteerName,
          sourceLabel: user.authProvider === 'google' ? 'Google Sign-In' : 'Website Sign-Up',
          notifyFounder: body.triggerReason === 'new_member_join',
        });
        res.json({
          ok: true,
          emailed: welcomeRes.emailed,
          reason: welcomeRes.reason,
          recipientEmail: user.email,
          subject: welcomeRes.subject,
        });
        return;
      }

      let certAttachment: { filename: string; content: string | Buffer; contentType: string } =
        emailPayload.attachment;
      try {
        certAttachment = await buildCertificatePdfAttachment(cert);
      } catch (pdfErr) {
        console.warn('PDF certificate generation failed; falling back to printable HTML:', pdfErr);
      }

      const result = await sendWebsiteEmail({
        to: user.email,
        cc: templateId === 'individual_hours' ? RECIPIENT_EMAIL : undefined,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        replyTo: RECIPIENT_EMAIL,
        attachments: [certAttachment],
      });

      res.json({
        ok: true,
        emailed: result.emailed,
        reason: result.reason,
        recipientEmail: user.email,
        subject: emailPayload.subject,
      });
    } catch (err) {
      console.error('Auto certificate email send error:', err);
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? `SMTP error: ${err.message}` : 'Unable to send automatic certificate email via SMTP.',
      });
    }
  });

  // Periodic biweekly executive report scheduler (every 6 hours)
  const reportTimer = setInterval(() => {
    dispatchBiweeklyReportIfDue().catch(() => {});
  }, 6 * 3600 * 1000);
  reportTimer.unref();

  return app;
}

async function startServer() {
  const app = await createAppServer();
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`All Hearts United server listening on http://localhost:${PORT}`);
  });
}

const isDirectEntry =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectEntry) {
  startServer();
}
