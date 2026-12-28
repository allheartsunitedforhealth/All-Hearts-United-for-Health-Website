const SYNTHETIC_TEST_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.edu',
  'example.co.uk',
  'example.uk',
  'example.ca',
  'example.jp',
  'test.com',
  'test.org',
  'test.net',
  'test.edu',
  'fake.com',
  'fake.org',
  'placeholder.com',
  'mailinator.com',
  'dummy.com',
  'sample.com',
  'tempmail.com',
  'metroheart.org',
]);

const SYNTHETIC_DOMAIN_SUFFIXES = [
  '.example',
  '.test',
  '.invalid',
  '.localhost',
  '.local',
];

export const TEST_VOLUNTEER_REJECT_MESSAGE =
  'Please use a real email address — synthetic test emails (such as @example.com) are not saved.';

export function isNodeTestRuntime(): boolean {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.env?.NODE_TEST_CONTEXT)
  );
}

export function isSyntheticTestEmail(rawEmail?: string | null): boolean {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email) return false;
  const atIdx = email.lastIndexOf('@');
  if (atIdx < 0) return false;
  const local = email.slice(0, atIdx).trim();
  const domain = email.slice(atIdx + 1).trim();
  if (!domain) return false;

  if (SYNTHETIC_TEST_DOMAINS.has(domain)) {
    return true;
  }
  if (SYNTHETIC_DOMAIN_SUFFIXES.some((suffix) => domain === suffix.slice(1) || domain.endsWith(suffix))) {
    return true;
  }
  if (/^example\./i.test(domain)) {
    return true;
  }
  if (local === 'diag.test' || local === 'test.volunteer' || local === 'synthetic.test') {
    return true;
  }
  return false;
}

export function isSyntheticTestName(rawName?: string | null): boolean {
  const name = String(rawName || '').trim().toLowerCase();
  if (!name) return false;
  return /^(?:test|demo|sample|dummy|fake)\s+(?:volunteer|member|user|account|student|applicant)(?:\s+\d+)?$/.test(
    name
  );
}

export function isSyntheticTestVolunteerRecord(record: {
  email?: string | null;
  altEmails?: Array<string | null | undefined>;
  memberEmail?: string | null;
  submitterEmail?: string | null;
  senderEmail?: string | null;
  applicantEmail?: string | null;
  authorEmail?: string | null;
  respondentEmail?: string | null;
  sponsorEmail?: string | null;
  recipientEmails?: Array<string | null | undefined>;
  displayName?: string | null;
  fullName?: string | null;
  memberName?: string | null;
  applicantName?: string | null;
  senderName?: string | null;
  authorName?: string | null;
  chapterName?: string | null;
  preRegistered?: boolean;
}): boolean {
  if (!record || record.preRegistered) return false;

  const emailsToCheck: Array<string | null | undefined> = [
    record.email,
    record.memberEmail,
    record.submitterEmail,
    record.senderEmail,
    record.applicantEmail,
    record.authorEmail,
    record.respondentEmail,
    record.sponsorEmail,
    ...(record.altEmails || []),
    ...(record.recipientEmails || []),
  ];

  if (emailsToCheck.some((em) => isSyntheticTestEmail(em))) {
    return true;
  }

  const chapterLower = String(record.chapterName || '').trim().toLowerCase();
  if (chapterLower === 'oakridge heart chapter') {
    return true;
  }
  const orgLower = String((record as { organizationName?: string | null }).organizationName || '')
    .trim()
    .toLowerCase();
  const contactLower = String((record as { contactName?: string | null }).contactName || '')
    .trim()
    .toLowerCase();
  if (orgLower === 'metro heart clinic' || contactLower === 'dr. elena ortiz') {
    return true;
  }

  const namesToCheck = [
    record.displayName,
    record.fullName,
    record.memberName,
    record.applicantName,
    record.senderName,
    record.authorName,
  ];
  if (namesToCheck.some((n) => isSyntheticTestName(n))) {
    return true;
  }

  return false;
}
