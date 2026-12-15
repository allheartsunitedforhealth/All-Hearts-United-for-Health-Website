import type {
  HourCategory,
  OfficerAccountConfig,
  OfficerRole,
  SuggestionCategory,
} from '../types.ts';

export const RESEARCH_SUBMISSION_CATEGORIES: readonly HourCategory[] = [
  'Short Research Article',
  'Long Research Essay',
  'Personal Story Essay',
  'Cardiovascular Disease Impact Statement',
] as const;

export const DEFAULT_OFFICER_ROSTER: OfficerAccountConfig[] = [
  {
    id: 'officer_pari',
    name: 'Pari Desai',
    roleTitle: 'Founder & Executive Admin',
    accessRole: 'executive_admin',
    emails: [
      'pari.desaii18@gmail.com',
      'allheartsunited.official@gmail.com',
      'allheartsunited_official@gmail.com',
    ],
  },
  {
    id: 'officer_nick',
    name: 'Kaushik Desai',
    roleTitle: 'Main Executive Board Director & Legal Spokesman',
    accessRole: 'executive_admin',
    emails: ['nickdesail@gmail.com'],
  },
  {
    id: 'officer_rithvik',
    name: 'Rithvik Shabari',
    roleTitle: 'Vice President',
    accessRole: 'vice_president',
    emails: ['rithvik.shabari09@gmail.com'],
  },
  {
    id: 'officer_nikhil',
    name: 'Nikhil Vallurupalli',
    roleTitle: 'Research & Publishing Lead',
    accessRole: 'research_publisher',
    emails: ['nikhilvallurupalli@gmail.com'],
  },
  {
    id: 'officer_vini',
    name: 'Vini Sutariya',
    roleTitle: 'Volunteer & Community Coordinator',
    accessRole: 'volunteer_coordinator',
    emails: ['viniha1.sutariya@gmail.com', 'vini.sutariya@student.allenisd.org'],
  },
  {
    id: 'officer_yuvi',
    name: 'Yuvraj Kharadi (Yuvi)',
    roleTitle: 'Volunteer & Community Coordinator',
    accessRole: 'volunteer_coordinator',
    emails: ['yuvrajkharadi10@gmail.com'],
  },
];

export function normalizeOfficerEmail(email?: string | null): string {
  return String(email || '').trim().toLowerCase();
}

export function isResearchReviewCategory(category: HourCategory | string): boolean {
  return (RESEARCH_SUBMISSION_CATEGORIES as readonly string[]).includes(category);
}

export const isWritingOrResearchCategory = isResearchReviewCategory;

export function resolveOfficerAccount(
  email?: string | null,
  roster: OfficerAccountConfig[] = DEFAULT_OFFICER_ROSTER
): OfficerAccountConfig | null {
  const norm = normalizeOfficerEmail(email);
  if (!norm) return null;
  for (const officer of roster) {
    if (officer.emails.some((e) => normalizeOfficerEmail(e) === norm)) {
      return officer;
    }
  }
  return null;
}

export function resolveOfficerRole(
  email?: string | null,
  roster: OfficerAccountConfig[] = DEFAULT_OFFICER_ROSTER
): OfficerRole {
  return resolveOfficerAccount(email, roster)?.accessRole || 'member';
}

export function isAnyOfficerRole(role?: OfficerRole | null): boolean {
  return (
    role === 'executive_admin' ||
    role === 'vice_president' ||
    role === 'research_publisher' ||
    role === 'volunteer_coordinator'
  );
}

export function canAccessExecutiveAdmin(role: OfficerRole): boolean {
  return role === 'executive_admin';
}

export function canAccessResearchPublishingPortal(role: OfficerRole): boolean {
  return role === 'executive_admin' || role === 'research_publisher';
}

export function canAccessFunFactPortal(role: OfficerRole): boolean {
  return role === 'executive_admin' || role === 'research_publisher';
}

export function canReviewVolunteerHours(role: OfficerRole): boolean {
  return (
    role === 'executive_admin' ||
    role === 'vice_president' ||
    role === 'volunteer_coordinator'
  );
}

export function canReviewSuggestions(role: OfficerRole): boolean {
  return (
    role === 'executive_admin' ||
    role === 'vice_president' ||
    role === 'volunteer_coordinator' ||
    role === 'research_publisher'
  );
}

export function canManageEventAttendance(role: OfficerRole): boolean {
  return (
    role === 'executive_admin' ||
    role === 'vice_president' ||
    role === 'volunteer_coordinator'
  );
}

export function canCreateOrManageEvents(role: OfficerRole): boolean {
  return isAnyOfficerRole(role);
}

export function canViewMemberDirectory(role: OfficerRole): boolean {
  return (
    role === 'executive_admin' ||
    role === 'research_publisher' ||
    role === 'volunteer_coordinator'
  );
}

export function canReviewSubmissionCategory(
  role: OfficerRole,
  category: HourCategory | string
): boolean {
  if (role === 'executive_admin') return true;
  if (isResearchReviewCategory(category)) {
    return role === 'research_publisher';
  }
  return role === 'volunteer_coordinator' || role === 'vice_president';
}

export function canReviewSuggestionCategory(
  role: OfficerRole,
  category: SuggestionCategory | string
): boolean {
  if (role === 'executive_admin') return true;
  if (role === 'research_publisher') {
    return category === 'Research-Backed Fun Fact';
  }
  if (role === 'vice_president') {
    return category !== 'Research-Backed Fun Fact';
  }
  if (role === 'volunteer_coordinator') {
    return true;
  }
  return false;
}

export function getOfficerRoleDisplayLabel(role: OfficerRole): string {
  switch (role) {
    case 'executive_admin':
      return 'Executive Admin';
    case 'vice_president':
      return 'Vice President';
    case 'research_publisher':
      return 'Publishing & Research Lead';
    case 'volunteer_coordinator':
      return 'Volunteer & Event Coordinator';
    default:
      return 'Community Member';
  }
}

export function getNotificationRecipientsForSubmission(
  category: HourCategory | string,
  roster: OfficerAccountConfig[] = DEFAULT_OFFICER_ROSTER
): {
  emails: string[];
  targetOfficerNames: string[];
  actionApproveLabel: string;
  actionDenyLabel: string;
  routeKind: 'research' | 'volunteer';
} {
  const isResearch = isResearchReviewCategory(category);
  const targetRole: OfficerRole = isResearch
    ? 'research_publisher'
    : 'volunteer_coordinator';

  const matches = roster.filter((o) => o.accessRole === targetRole);
  const emails: string[] = [];
  const names: string[] = [];
  for (const officer of matches) {
    names.push(officer.name);
    for (const em of officer.emails) {
      const clean = normalizeOfficerEmail(em);
      if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && !emails.includes(clean)) {
        emails.push(clean);
      }
    }
  }

  return {
    emails,
    targetOfficerNames: names,
    actionApproveLabel: isResearch ? 'Grant Hours' : 'Approve Hours',
    actionDenyLabel: isResearch ? 'Deny Hours' : 'Deny Request',
    routeKind: isResearch ? 'research' : 'volunteer',
  };
}

export function getNotificationRecipientsForSuggestion(
  category: SuggestionCategory | string,
  roster: OfficerAccountConfig[] = DEFAULT_OFFICER_ROSTER
): string[] {
  const emails: string[] = [];
  for (const officer of roster) {
    if (
      officer.accessRole === 'volunteer_coordinator' ||
      (category === 'Research-Backed Fun Fact' &&
        officer.accessRole === 'research_publisher')
    ) {
      for (const em of officer.emails) {
        const clean = normalizeOfficerEmail(em);
        if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && !emails.includes(clean)) {
          emails.push(clean);
        }
      }
    }
  }
  return emails;
}

export function getExecutiveAdminEmails(
  roster: OfficerAccountConfig[] = DEFAULT_OFFICER_ROSTER
): string[] {
  const emails: string[] = [];
  for (const officer of roster) {
    if (officer.accessRole === 'executive_admin') {
      for (const em of officer.emails) {
        const clean = normalizeOfficerEmail(em);
        if (clean && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean) && !emails.includes(clean)) {
          emails.push(clean);
        }
      }
    }
  }
  return emails;
}
