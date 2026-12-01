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
  formatCertificateDate,
  type CertificateTemplateId,
} from './src/utils/certificates.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const RECIPIENT_EMAIL =
  process.env.NOTIFICATION_RECIPIENT_EMAIL || 'allheartsunited.official@gmail.com';
const FOUNDER_ADMIN_EMAILS = new Set([
  'pari.desaii18@gmail.com',
  'allheartsunited_official@gmail.com',
  'allheartsunited.official@gmail.com',
]);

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

function isFounderEmail(email?: string | null): boolean {
  return Boolean(email && FOUNDER_ADMIN_EMAILS.has(email.trim().toLowerCase()));
}

function getEmailTransportConfig() {
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = process.env.SMTP_USER || '';
  const pass = process.env.SMTP_PASS || process.env.GMAIL_APP_PASSWORD || '';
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

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

function decodeBase64Url(segment: string): Buffer {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
  return Buffer.from(padded, 'base64');
}

async function verifyFirebaseAuthHeader(
  authHeader?: string
): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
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

    return {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: Boolean(payload.email_verified),
      name: payload.name || 'Heart Member',
    };
  } catch {
    return null;
  }
}

async function sendWebsiteEmail(params: {
  to?: string;
  cc?: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  attachments?: Array<{ filename: string; content: string; contentType?: string }>;
}): Promise<{ emailed: boolean; reason?: string; recipientEmail: string }> {
  const targetEmail = (params.to || RECIPIENT_EMAIL).trim();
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
    cc: params.cc && params.cc.toLowerCase() !== targetEmail.toLowerCase() ? params.cc : undefined,
    replyTo: params.replyTo || undefined,
    subject: params.subject,
    text: params.text,
    html: params.html || undefined,
    attachments: params.attachments || undefined,
  });

  return { emailed: true, recipientEmail: targetEmail };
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
}): string {
  const accent = params.approved ? '#14532D' : '#801824';
  const heading = params.approved
    ? `+${params.hours.toFixed(2)} Service Hours Verified`
    : 'Action Needed: Project Submission Not Approved Yet';
  const rulesBlock =
    !params.approved && params.violatedRules.length > 0
      ? `<p style="margin:14px 0 6px 0;font-size:13px;font-weight:700;color:#1D1716;">Rules / Guidelines Requiring Revision:</p>
         <ul style="margin:0 0 14px 18px;padding:0;font-size:13px;line-height:1.5;color:#5E514C;">
           ${params.violatedRules.map((r) => `<li style="margin-bottom:5px;">${escapeHtml(r)}</li>`).join('')}
         </ul>`
      : '';

  return `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:640px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:${accent};font-weight:700;">All Hearts United for Health · Automated Project Review</p>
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
    <b>Pari Desai</b> &amp; the All Hearts United Team · ${escapeHtml(RECIPIENT_EMAIL)}
  </p>
</div>`.trim();
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  const uploadsDir = path.resolve(__dirname, 'public/uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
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

  // Founder-only website image & event flyer upload endpoint (stores files on disk and returns short URL for Firestore)
  app.post('/api/upload-media', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !isFounderEmail(verifiedUser.email)) {
      res.status(403).json({
        ok: false,
        error: 'Founder Google sign-in required to upload or edit website photos and flyers.',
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

    const safePrefix = String(body.prefix || 'media')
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

  app.post('/api/notify', async (req, res) => {
    try {
      const { channel, subject, senderName, senderEmail, summary, fields } =
        req.body ?? {};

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
      const safeSummary = summary.trim().slice(0, 600);
      const safeFields =
        typeof fields === 'object' && fields !== null
          ? (fields as Record<string, unknown>)
          : {};

      const fieldRows = Object.entries(safeFields)
        .map(
          ([k, v]) =>
            `<tr><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;font-weight:600;">${escapeHtml(k)}</td><td style="padding:6px 10px;border-bottom:1px solid #EBD8CE;">${escapeHtml(String(v ?? ''))}</td></tr>`
        )
        .join('');

      const html = `
<div style="font-family:Arial,sans-serif;max-width:620px;margin:0 auto;background:#FFF9F6;padding:20px;border:1px solid #EBD8CE;border-radius:10px;color:#1D1716;">
  <p style="margin:0 0 6px 0;font-size:11px;text-transform:uppercase;letter-spacing:1.2px;color:#801824;font-weight:700;">All Hearts United · ${escapeHtml(safeChannel)}</p>
  <h2 style="margin:0 0 12px 0;font-size:18px;">${escapeHtml(safeSubject)}</h2>
  <p style="margin:0 0 12px 0;font-size:13px;color:#5E514C;">From: <b>${escapeHtml(safeSenderName)}</b> ${safeSenderEmail ? `&lt;${escapeHtml(safeSenderEmail)}&gt;` : ''}</p>
  <p style="margin:0 0 16px 0;font-size:14px;line-height:1.5;">${escapeHtml(safeSummary)}</p>
  ${
    fieldRows
      ? `<table style="width:100%;border-collapse:collapse;background:#FFFFFF;border:1px solid #EBD8CE;font-size:12px;">${fieldRows}</table>`
      : ''
  }
  <p style="margin:16px 0 0 0;font-size:11px;color:#5E514C;">Dispatched natively from the All Hearts United website · Founded by Pari Desai</p>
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
        to: RECIPIENT_EMAIL,
        subject: safeSubject,
        text,
        html,
        replyTo: safeSenderEmail.includes('@') ? safeSenderEmail : undefined,
      });

      let welcomeEmailed = false;
      if (
        safeChannel === 'Volunteer & Research Sign-ups' &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(safeSenderEmail)
      ) {
        const chosenLabel = String(
          safeFields.selectedActivities || 'No Preference (All Volunteer & Research Opportunities)'
        ).slice(0, 350);
        const availLabel = String(
          safeFields.availability || 'Remote / Anytime (No Time Constraints)'
        ).slice(0, 160);
        const biweeklyOn = safeFields.biweeklyEmailOptIn !== false;
        const eventOn = safeFields.eventReminderOptIn !== false;

        const welcomeCert = buildCertificateContent({
          templateId: 'volunteer_welcome',
          volunteerName: safeSenderName,
          dateIssued: formatCertificateDate(),
        });
        const welcomeCertPayload = buildCertificateEmailPayload(welcomeCert);

        const welcomeHtml = `
<div style="font-family:'Plus Jakarta Sans',Arial,sans-serif;max-width:660px;margin:0 auto;color:#1D1716;background:#FFF9F6;padding:24px;border:1px solid #EBD8CE;border-radius:12px;">
  <p style="margin:0 0 6px 0;font-size:11px;letter-spacing:1.3px;text-transform:uppercase;color:#801824;font-weight:700;">All Hearts United for Health · Free Member &amp; Volunteer Welcome</p>
  <h2 style="margin:0 0 10px 0;font-size:20px;color:#1D1716;">Welcome, ${escapeHtml(safeSenderName)}!</h2>
  <p style="margin:0 0 12px 0;font-size:14px;line-height:1.6;">Your free Volunteer &amp; Research sign-up is confirmed—and your official <strong>Official Volunteer Welcome</strong> certificate is enclosed below and attached as a printable sheet.</p>
  <div style="background:#FFFFFF;border:1px solid #EBD8CE;padding:14px 16px;border-radius:8px;margin-bottom:14px;font-size:13px;line-height:1.6;">
    <p style="margin:0 0 6px 0;"><b>Selected Activities:</b> ${escapeHtml(chosenLabel)}</p>
    <p style="margin:0 0 6px 0;"><b>Remote &amp; Flexibility:</b> 9 of 10 activities (everything besides scheduled social events) work 100% remotely with zero time constraints (${escapeHtml(availLabel)}).</p>
    <p style="margin:0;"><b>Automated Reminders:</b> Biweekly Activity Digest (${biweeklyOn ? 'Enabled — every 2 weeks' : 'Paused'}) · Event Countdowns (${eventOn ? 'Enabled — Mon & Thu before events' : 'Paused'})</p>
  </div>
  <div style="background:#F6EBDC;border:4px solid #4E2E1D;border-radius:10px;padding:6px;margin-bottom:14px;">
    <div style="background:#FBF4E8;border:1.5px solid #9E734B;border-radius:6px;padding:18px;text-align:center;">
      <p style="margin:0 0 4px 0;font-size:11px;letter-spacing:1.2px;text-transform:uppercase;color:#6E4427;font-weight:700;">${escapeHtml(welcomeCert.badgeTitle)}</p>
      <p style="margin:0 0 6px 0;font-size:12px;text-transform:uppercase;letter-spacing:1.1px;color:#6D4C37;font-weight:600;">${escapeHtml(welcomeCert.leadIn)}</p>
      <p style="margin:0 0 10px 0;font-family:Georgia,serif;font-size:26px;font-weight:700;color:#4A2816;border-bottom:2px solid #8B5E3C;display:inline-block;padding-bottom:4px;">${escapeHtml(welcomeCert.primaryRecipient)}</p>
      <p style="margin:6px 0 6px 0;font-size:13px;line-height:1.6;color:#382216;">${escapeHtml(welcomeCert.bodyText)}</p>
      ${welcomeCert.secondaryText ? `<p style="margin:0 0 10px 0;font-size:12px;line-height:1.5;color:#5E4231;">${escapeHtml(welcomeCert.secondaryText)}</p>` : ''}
      <p style="margin:10px 0 0 0;font-size:12px;color:#6D4C37;"><strong>${escapeHtml(welcomeCert.dateLabel)}:</strong> ${escapeHtml(welcomeCert.dateIssued)} · <strong>${escapeHtml(welcomeCert.signatureLine)}</strong></p>
    </div>
  </div>
  <p style="margin:0;font-size:12px;color:#5E514C;">Open the attached printable certificate (${escapeHtml(welcomeCertPayload.attachment.filename)}) in any browser to print or save as PDF. · Pari Desai &amp; the All Hearts United Team (${escapeHtml(RECIPIENT_EMAIL)})</p>
</div>`.trim();
        const welcomeText = [
          `Hi ${safeSenderName},`,
          '',
          'Welcome to All Hearts United for Health! Your free Volunteer & Research sign-up is confirmed.',
          `Selected Activities: ${chosenLabel}`,
          `Flexibility: 9 of 10 activities work 100% remotely with zero time constraints (${availLabel}).`,
          `Email Cadence: Biweekly Digest=${biweeklyOn ? 'Yes' : 'No'} | Mon/Thu Event Reminders=${eventOn ? 'Yes' : 'No'}`,
          '',
          '--- OFFICIAL VOLUNTEER WELCOME CERTIFICATE ---',
          welcomeCert.renderedPlainText,
          '--------------------------------------------',
          'Open the attached printable certificate file in any browser to print or save as PDF.',
          '',
          `Pari Desai — All Hearts United (${RECIPIENT_EMAIL})`,
        ].join('\n');
        try {
          const welcomeRes = await sendWebsiteEmail({
            to: safeSenderEmail,
            subject: 'Welcome to All Hearts United for Health! Your Official Welcome Certificate & Preferences',
            text: welcomeText,
            html: welcomeHtml,
            replyTo: RECIPIENT_EMAIL,
            attachments: [welcomeCertPayload.attachment],
          });
          welcomeEmailed = welcomeRes.emailed;
        } catch (welcomeErr) {
          console.warn('Welcome email dispatch skipped:', welcomeErr);
        }
      }

      res.json({
        ok: true,
        deliveryStatus: result.emailed ? 'emailed' : 'queued',
        emailed: result.emailed,
        welcomeEmailed,
        certificateEmailed: welcomeEmailed,
        recipientEmail: RECIPIENT_EMAIL,
      });
    } catch (error) {
      console.error('Notification relay error:', error);
      res.status(500).json({
        ok: false,
        error: 'Failed to process website notification.',
      });
    }
  });

  app.post('/api/monthly-report', async (req, res) => {
    try {
      const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
      if (!verifiedUser || !verifiedUser.emailVerified || !isFounderEmail(verifiedUser.email)) {
        res.status(403).json({
          ok: false,
          error: 'Founder Google sign-in required to dispatch monthly reports.',
        });
        return;
      }

      const { monthLabel, subject, htmlBody, plainTextBody } = req.body ?? {};
      if (
        typeof subject !== 'string' ||
        typeof htmlBody !== 'string' ||
        typeof plainTextBody !== 'string' ||
        !subject.trim()
      ) {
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
      res.status(500).json({
        ok: false,
        error: 'Failed to send monthly member report email.',
      });
    }
  });

  // Server-side Gemini AI Reviewer for volunteer projects & hours
  app.post('/api/review-submission', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !verifiedUser.email) {
      res.status(401).json({
        ok: false,
        error: 'Please sign in with a verified Google account to submit projects for AI review.',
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
    if (isDryRun && !isFounderEmail(verifiedUser.email)) {
      res.status(403).json({
        ok: false,
        error: 'Dry-run AI evaluation tests are restricted to verified founder accounts.',
      });
      return;
    }

    const opportunityTitle = String(body.opportunityTitle || '').trim().slice(0, 120);
    const category = String(body.category || '').trim().slice(0, 80);
    const claimedHours = Number(body.claimedHours) || 0;
    const projectUrl = String(body.projectUrl || '').trim().slice(0, 300);
    const submissionText = String(body.submissionText || '').trim().slice(0, 8000);
    const notes = String(body.notes || '').trim().slice(0, 400);
    const supervisor = String(body.supervisor || '').trim().slice(0, 80);
    const memberName = String(body.memberName || verifiedUser.name || 'Heart Member')
      .trim()
      .slice(0, 80);

    if (opportunityTitle.length < 2 || !category || claimedHours <= 0 || claimedHours > 24) {
      res.status(400).json({
        ok: false,
        error: 'Valid title, category, and positive hour allotment (<= 24) are required.',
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
      if (
        typeof pdf?.base64 === 'string' &&
        pdf.base64.length > 20 &&
        pdf.base64.length <= 3_500_000
      ) {
        validPdfs.push({
          name: String(pdf.name || 'submission.pdf').slice(0, 120),
          data: pdf.base64,
        });
      }
    }

    const attachedFileNames = Array.isArray(body.attachedFileNames)
      ? body.attachedFileNames.map((n) => String(n).trim().slice(0, 120)).filter(Boolean).slice(0, 20)
      : [];

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(503).json({
        ok: false,
        aiUnavailable: true,
        error:
          err instanceof Error
            ? err.message
            : 'Gemini AI reviewer is not configured yet.',
      });
      return;
    }

    const tutorials = Array.isArray(body.trackTutorials)
      ? body.trackTutorials.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const rules = Array.isArray(body.trackRules)
      ? body.trackRules.map((s) => String(s).trim()).filter(Boolean)
      : [];
    const restrictions = Array.isArray(body.trackRestrictions)
      ? body.trackRestrictions.map((s) => String(s).trim()).filter(Boolean)
      : [];

    const evaluationPrompt = [
      `Evaluate this volunteer/research submission for "All Hearts United for Health" against ALL official Tutorials, Rules, and Restrictions below.`,
      ``,
      `Submission Metadata:`,
      `- Volunteer Name: ${memberName}`,
      `- Category: ${category}`,
      `- Title / Work Completed: ${opportunityTitle}`,
      `- Claimed Hours: ${claimedHours.toFixed(2)} (Quantity/Duration input: ${Number(body.quantityOrDuration) || 1})`,
      `- Project / Design / Evidence Link: ${projectUrl || '(none provided)'}`,
      `- Verifier / Coordinator: ${supervisor || '(none provided)'}`,
      `- Instagram Feature Opt-In: ${body.instagramOptIn ? 'Yes' : 'No'}`,
      `- Publication Consent: ${body.publicationConsent || '(not specified)'} (Copyright Terms Accepted: ${body.copyrightTermsAccepted ? 'Yes' : 'No'})`,
      `- Additional Notes: ${notes || '(none)'}`,
      `- Proof Photos Attached: ${validImages.length > 0 ? `${validImages.length} photo(s) attached` : 'No'}`,
      `- PDF Deliverables Attached: ${validPdfs.length > 0 ? `${validPdfs.length} PDF(s) (${validPdfs.map((p) => p.name).join(', ')})` : 'None'}`,
      `- Attached File Names: ${attachedFileNames.length > 0 ? attachedFileNames.join(', ') : '(none)'}`,
      ``,
      `Submitted Written Work / Draft / Citations / Details:`,
      submissionText || '(no full text pasted)',
      ``,
      `Official Tutorials / How-To Requirements for "${category}":`,
      ...(tutorials.length > 0 ? tutorials.map((t, i) => `${i + 1}. ${t}`) : ['(none listed)']),
      ``,
      `Official Rules (MUST FOLLOW — includes any custom founder rules):`,
      ...(rules.length > 0 ? rules.map((r, i) => `${i + 1}. ${r}`) : ['(none listed)']),
      ``,
      `Official Restrictions (STRICTLY FORBIDDEN — ANY violation requires denial):`,
      ...(restrictions.length > 0
        ? restrictions.map((r, i) => `${i + 1}. ${r}`)
        : ['(none listed)']),
      ``,
      `Evaluation Instructions:`,
      `1. Check if the volunteer actually submitted real deliverable content (meaningful project link, uploaded proof photo(s), attached file/PDF, or written text/citations/details matching the category—empty, vague one-word, or missing evidence must be DENIED).`,
      `2. Verify that Claimed Hours (${claimedHours.toFixed(2)}) reasonably matches the category's official rate and submitted quantity/duration (e.g., 1 hr per graphic/video/AED, 1 hr per 3 physical cards, 1 hr per 4 digital cards, 2 hrs per short article/personal story/impact statement, 3 hrs per long essay, or actual event duration); if requested hours are significantly inflated beyond the submitted work, deny and explain the correct allotment.`,
      `3. For "Social Event Attendance": one or more verification photos of the event MUST be attached showing the event space, presentation slide, sign-in table, activity, or virtual meeting screen. The volunteer does NOT need to appear in the photo—never deny because no face or selfie is shown; deny only if no event photo is attached or the photos are unrelated to any event.`,
      `4. For "Physical Get-Well Card Creation": a clear photo (or multiple photos) showing the handmade physical cards MUST be attached so card count and hospital compliance (no glitter, confetti, dried flowers, or personal contact info) can be checked; deny if no card photo is attached or count does not support claimed hours.`,
      `5. Check word count, APA citations (if Research Article/Essay), safety/hospital restrictions (NO glitter/confetti/personal contact info for cards; NO unverified medical claims/cures; NO non-credible sources like Wikipedia/Quora; NO restricted staff-only areas for AEDs; NO missing hashtags/captions/citations where required; NO violating any custom rule above).`,
      `6. Be fair, constructive, and accurate: if the deliverable genuinely meets the category's tutorials & rules, matches the requested hours, and violates zero restrictions, set approved=true. If it violates ANY rule or restriction or lacks required evidence/citations/word-count, set approved=false, list every specific violated rule in violatedRules, and write a warm, specific personalizedEmailBody addressed directly to ${memberName} explaining exactly why their hours were denied and how to fix it.`,
    ].join('\n');

    try {
      const contents: Array<string | { inlineData: { mimeType: string; data: string } }> = [
        evaluationPrompt,
      ];

      for (const img of validImages) {
        contents.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data,
          },
        });
      }

      for (const pdf of validPdfs) {
        contents.push({
          inlineData: {
            mimeType: 'application/pdf',
            data: pdf.data,
          },
        });
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          systemInstruction:
            'You are the fair, thorough Volunteer & Research Submission Reviewer for All Hearts United for Health (a youth cardiovascular health nonprofit founded by Pari Desai). Evaluate submissions strictly against the organization rules, tutorial requirements, and safety/medical restrictions provided. Always return valid JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              approved: {
                type: Type.BOOLEAN,
                description:
                  'true if the submission follows all category rules, tutorials, and restrictions; false if any rule or restriction is violated or deliverables are missing.',
              },
              summary: {
                type: Type.STRING,
                description:
                  'Concise 1-3 sentence personalized feedback explaining the approval or exact denial reasons.',
              },
              violatedRules: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description:
                  'Specific list of violated rules/restrictions if approved is false; empty array if approved.',
              },
              personalizedEmailSubject: {
                type: Type.STRING,
                description: 'Clear, polite email subject line referencing the submission title.',
              },
              personalizedEmailBody: {
                type: Type.STRING,
                description:
                  'Personalized email paragraph(s) addressed to the volunteer explaining specifically why hours were denied and how to revise (or congratulating them if approved).',
              },
            },
            required: [
              'approved',
              'summary',
              'violatedRules',
              'personalizedEmailSubject',
              'personalizedEmailBody',
            ],
          },
        },
      });

      const rawJson = response.text || '{}';
      const parsed = JSON.parse(rawJson) as {
        approved?: boolean;
        summary?: string;
        violatedRules?: string[];
        personalizedEmailSubject?: string;
        personalizedEmailBody?: string;
      };

      const verdict = {
        approved: Boolean(parsed.approved),
        summary: String(parsed.summary || '').trim().slice(0, 1200) ||
          (parsed.approved
            ? 'Submission met all category requirements and restrictions.'
            : 'Submission requires revisions before volunteer hours can be credited.'),
        violatedRules: Array.isArray(parsed.violatedRules)
          ? parsed.violatedRules.map((r) => String(r).trim().slice(0, 300)).filter(Boolean).slice(0, 15)
          : [],
        personalizedEmailSubject:
          String(parsed.personalizedEmailSubject || '').trim().slice(0, 160) ||
          (parsed.approved
            ? `[Hours Verified] "${opportunityTitle}" — All Hearts United`
            : `[Revision Needed] "${opportunityTitle}" — All Hearts United`),
        personalizedEmailBody:
          String(parsed.personalizedEmailBody || '').trim().slice(0, 2500) ||
          String(parsed.summary || ''),
      };

      let emailDelivery: { emailed: boolean; reason?: string; recipientEmail: string } = {
        emailed: false,
        reason: isDryRun ? 'dry_run_skipped' : 'not_sent',
        recipientEmail: verifiedUser.email,
      };

      if (!isDryRun) {
        const htmlEmail = buildServerReviewEmailHtml({
          approved: verdict.approved,
          memberName,
          opportunityTitle,
          category,
          hours: claimedHours,
          summary: verdict.summary,
          violatedRules: verdict.violatedRules,
          personalizedBody: verdict.personalizedEmailBody,
        });

        try {
          emailDelivery = await sendWebsiteEmail({
            to: verifiedUser.email,
            cc: RECIPIENT_EMAIL,
            subject: verdict.personalizedEmailSubject,
            text: `${verdict.personalizedEmailBody}\n\nSummary: ${verdict.summary}${
              verdict.violatedRules.length > 0
                ? `\n\nViolated Rules:\n- ${verdict.violatedRules.join('\n- ')}`
                : ''
            }`,
            html: htmlEmail,
            replyTo: RECIPIENT_EMAIL,
          });
        } catch (mailErr) {
          console.error('Submission email send error:', mailErr);
          emailDelivery = {
            emailed: false,
            reason: 'smtp_send_failed',
            recipientEmail: verifiedUser.email,
          };
        }
      }

      res.json({
        ok: true,
        verdict,
        emailDelivery,
        submitterEmail: verifiedUser.email,
      });
    } catch (err) {
      console.error('Gemini review error:', err);
      res.status(502).json({
        ok: false,
        aiUnavailable: true,
        error:
          'Gemini AI reviewer encountered an upstream error. Please try again or submit for manual founder review.',
      });
    }
  });

  // Founder-only interactive Test Send Email endpoint
  app.post('/api/test-email', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !isFounderEmail(verifiedUser.email)) {
      res.status(403).json({
        ok: false,
        error: 'Founder Google sign-in required to test-send emails.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      to?: string;
      templateType?:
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

    const recipient = String(body.to || RECIPIENT_EMAIL).trim().slice(0, 120);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      res.status(400).json({ ok: false, error: 'Please provide a valid recipient email.' });
      return;
    }

    const sampleName = String(body.sampleMemberName || 'Jane Doe').trim().slice(0, 80);
    const sampleCat = String(body.sampleCategory || 'Digital Graphic Design').trim().slice(0, 80);
    const template = body.templateType || 'denial_preview';

    let subject = '[TEST EMAIL] All Hearts United Email Delivery Verification';
    let summary = 'Personalized test email preview from All Hearts United Founder Hub.';
    let bodyText = 'This is a live test email dispatched from All Hearts United for Health.';
    let violatedRules: string[] = [];
    let approved = false;

    if (template === 'denial_preview') {
      subject = `[TEST EMAIL · Revision Needed] "${sampleCat}" — All Hearts United`;
      summary = 'Missing AHA/CDC statistic citation at the bottom of the graphic and included unverified dietary cure wording.';
      violatedRules = [
        'Cite authoritative cardiovascular statistics (AHA, CDC, or NIH) clearly at the bottom of the graphic.',
        'No unverified medical claims (do not write statements like "Eating X cures heart disease").',
      ];
      bodyText = `Hi ${sampleName},\n\nThank you for submitting your "${sampleCat}" project with All Hearts United for Health! Our AI guideline check could not verify hours yet because the graphic was missing a medical source citation (AHA/CDC/NIH) at the bottom and contained unverified health claim wording.\n\nPlease adjust those two items and resubmit in the Member Hours & Project Portal for instant re-review!`;
      approved = false;
    } else if (template === 'approval_preview') {
      subject = `[TEST EMAIL · Hours Verified] +1.00 hr — ${sampleCat} — All Hearts United`;
      summary = 'Passed all visual branding, word-count, and AHA source citation guidelines.';
      bodyText = `Hi ${sampleName},\n\nGreat work! Your "${sampleCat}" submission passed all official guidelines and +1.00 verified volunteer hour has been added to your member record.`;
      approved = true;
    } else if (template === 'signup_preview') {
      subject = `[TEST EMAIL · Sign-Up] ${sampleName} joined Volunteer & Research — All Hearts United`;
      summary = `Free unified Volunteer & Research sign-up alert (${sampleCat}).`;
      bodyText = `Hi Pari,\n\nThis is a test confirmation verifying automated sign-up routing for ${sampleName} (${sampleCat}) to ${recipient}.`;
      approved = true;
    } else if (template === 'biweekly_preview') {
      subject = `[TEST EMAIL · Biweekly Reminder] New Opportunities in ${sampleCat} — All Hearts United`;
      summary = 'Personalized biweekly opportunity digest emphasizing 9 of 10 tasks are 100% remote with zero time constraints.';
      bodyText = `Hi ${sampleName},\n\nHere is your biweekly reminder based on your saved activity preference (${sampleCat}). Almost all activities (9 out of 10—everything besides scheduled social events) work 100% remotely with no time constraints, so you can make get-well cards, design graphics, write research, or map AEDs on your own schedule!`;
      approved = true;
    } else if (template === 'event_blast_preview') {
      subject = `[TEST EMAIL · Monday Event Reminder] Community CPR & Blood Pressure Workshop — All Hearts United`;
      summary = 'Twice-weekly (Monday & Thursday) community countdown blast sent to everyone until the scheduled event date.';
      bodyText = `Hi ${sampleName},\n\nEveryone receives our Monday & Thursday countdown reminders leading up to official events! Join us for the Community CPR Workshop (or earn remote hours anytime with 9 of our 10 no-deadline remote tracks).`;
      approved = true;
    } else {
      subject = `[TEST EMAIL] ${String(body.customSubject || 'All Hearts United Test').trim().slice(0, 140)}`;
      bodyText = String(body.customBody || 'Custom test email dispatched from Founder Hub.').trim().slice(0, 2000);
      summary = 'Founder custom test email dispatch.';
      approved = true;
    }

    const html = buildServerReviewEmailHtml({
      approved,
      memberName: sampleName,
      opportunityTitle: template === 'custom' ? 'Founder Test Dispatch' : `Sample ${sampleCat} Preview`,
      category: sampleCat,
      hours: 1,
      summary,
      violatedRules,
      personalizedBody: bodyText,
    });

    try {
      const result = await sendWebsiteEmail({
        to: recipient,
        subject,
        text: bodyText,
        html,
        replyTo: RECIPIENT_EMAIL,
      });

      res.json({
        ok: true,
        emailed: result.emailed,
        reason: result.reason,
        recipientEmail: recipient,
        previewSubject: subject,
        previewText: bodyText,
        previewHtml: html,
      });
    } catch (err) {
      console.error('Test email send error:', err);
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? `SMTP error: ${err.message}`
            : 'Unable to send test email via SMTP.',
      });
    }
  });

  // Founder-only Cadence Batch Email endpoint (Biweekly Opportunity Digest & Mon/Thu Event Countdown Blasts)
  app.post('/api/cadence-emails', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !isFounderEmail(verifiedUser.email)) {
      res.status(403).json({
        ok: false,
        error: 'Founder Google sign-in required to dispatch biweekly or Mon/Thu event blast emails.',
      });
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
    const rawRecipients = Array.isArray(body.recipients) ? body.recipients : [];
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
    const eventDescription = String(body.eventDescription || 'Join us for interactive cardiovascular literacy and community volunteer hours.').trim().slice(0, 800);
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
              '9 of 10 activities (everything besides scheduled social events) work 100% remotely with no time constraints!',
              ...(customHighlight ? ['', `Highlight: ${customHighlight}`] : []),
              '',
              `Upload completed cards, graphics, research, or AED maps anytime in the Member Project Portal.`,
              `Pari Desai — All Hearts United for Health (${RECIPIENT_EMAIL})`,
            ].join('\n')
          : [
              `Hi ${rec.name},`,
              '',
              `Twice-weekly ${blastDay} Event Reminder (sent Mon & Thu until event date): ${eventTitle}`,
              `When: ${body.eventDateTime || 'Upcoming'} | Where: ${eventLocation}`,
              '',
              eventDescription,
              ...(body.rsvpUrl ? [`RSVP: ${body.rsvpUrl}`] : []),
              ...(body.flyerLink ? [`Flyer: ${body.flyerLink}`] : []),
              '',
              `Can't attend this date? Remember 9 of 10 volunteer & research activities work remotely anytime with zero deadlines!`,
              `Pari Desai — All Hearts United for Health (${RECIPIENT_EMAIL})`,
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
        if (sendRes.emailed) {
          emailedCount += 1;
        } else {
          skippedNoSmtpCount += 1;
          break; // Avoid looping unconfigured SMTP checks unnecessarily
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

  // Founder-only Official Certificate Email endpoint (attaches printable certificate sheet)
  app.post('/api/send-certificate', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !isFounderEmail(verifiedUser.email)) {
      res.status(403).json({
        ok: false,
        error: 'Founder Google sign-in required to email official certificates.',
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
    const templateId: CertificateTemplateId = allowedTemplates.includes(
      body.templateId as CertificateTemplateId
    )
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

    try {
      const result = await sendWebsiteEmail({
        to: recipientEmail,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        replyTo: RECIPIENT_EMAIL,
        attachments: [emailPayload.attachment],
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
        error:
          err instanceof Error
            ? `SMTP error: ${err.message}`
            : 'Unable to send certificate email via SMTP.',
      });
    }
  });

  // Member self-service automated certificate email endpoint (welcome on join, hours certificate on goal/milestone)
  app.post('/api/auto-certificate', async (req, res) => {
    const verifiedUser = await verifyFirebaseAuthHeader(req.headers.authorization);
    if (!verifiedUser || !verifiedUser.emailVerified || !verifiedUser.email) {
      res.status(401).json({
        ok: false,
        error: 'Verified Google sign-in required for automated member certificates.',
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

    const volunteerName = String(body.volunteerName || verifiedUser.name || 'Official Volunteer')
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
      const result = await sendWebsiteEmail({
        to: verifiedUser.email,
        cc: templateId === 'individual_hours' ? RECIPIENT_EMAIL : undefined,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        replyTo: RECIPIENT_EMAIL,
        attachments: [emailPayload.attachment],
      });

      res.json({
        ok: true,
        emailed: result.emailed,
        reason: result.reason,
        recipientEmail: verifiedUser.email,
        subject: emailPayload.subject,
      });
    } catch (err) {
      console.error('Auto certificate email send error:', err);
      res.status(500).json({
        ok: false,
        error:
          err instanceof Error
            ? `SMTP error: ${err.message}`
            : 'Unable to send automatic certificate email via SMTP.',
      });
    }
  });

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

startServer();
