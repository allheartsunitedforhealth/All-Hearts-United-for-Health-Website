export type MemberTrack =
  | 'Community Outreach'
  | 'Cardio Research'
  | 'CPR & Education'
  | 'General Member';

export type HourCategory =
  | 'Digital Graphic Design'
  | 'Social Media Post / Short Video'
  | 'Short Research Article'
  | 'Long Research Essay'
  | 'Personal Story Essay'
  | 'Cardiovascular Disease Impact Statement'
  | 'Physical Get-Well Card Creation'
  | 'Digital Get-Well Card Creation'
  | 'Social Event Attendance'
  | 'Cardiac Crusades AED Mapping';

export interface ActivityAllotment {
  category: HourCategory;
  allotmentLabel: string;
  description: string;
  mode: 'fixed' | 'per_unit' | 'duration';
  fixedHours?: number;
  unitLabel?: string;
  unitsPerHour?: number;
}

export interface SiteStats {
  memberCount: number;
  totalHoursLogged: number;
  updatedAt?: unknown;
}

export interface MemberProfile {
  uid: string;
  displayName: string;
  email: string;
  track: MemberTrack;
  location?: string;
  state?: string;
  country?: string;
  totalHours: number;
  goalHours: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type HourLogStatus = 'pending' | 'verified' | 'denied';
export type AiVerdictStatus = 'approved' | 'denied' | 'manual_pending';

export interface HourLog {
  id: string;
  uid: string;
  memberName: string;
  submitterEmail?: string;
  opportunityTitle: string;
  category: HourCategory;
  hours: number;
  date: string;
  supervisor: string;
  notes: string;
  projectUrl?: string;
  submissionText?: string;
  instagramOptIn?: boolean;
  publicationConsent?: '' | 'anonymous' | 'first_name' | 'full_name' | 'internal_only';
  copyrightTermsAccepted?: boolean;
  aiVerdict?: AiVerdictStatus;
  aiFeedback?: string;
  violatedRules?: string[];
  attachedFileNames?: string[];
  attachmentCount?: number;
  status: HourLogStatus;
  createdAt?: unknown;
}

export interface PublishedWork {
  id: string;
  sourceHourLogId: string;
  title: string;
  category: HourCategory;
  authorDisplay: string;
  content: string;
  projectUrl: string;
  publicationConsent: 'anonymous' | 'first_name' | 'full_name';
  copyrightTermsAccepted: boolean;
  publishedAtIso: string;
  createdAt?: unknown;
}

export interface CourseItem {
  id: string;
  title: string;
  description: string;
  level: string;
  duration: string;
  externalUrl: string;
  status: 'coming_soon' | 'published';
  order: number;
  updatedAt?: unknown;
}

export interface VolunteerTrack {
  id: string;
  title: string;
  category: 'Volunteer' | 'Research';
  summary: string;
  commitment: string;
  tutorials: string[];
  templates: string[];
  rules: string[];
  restrictions: string[];
  isActive: boolean;
  order: number;
  updatedAt?: unknown;
}

export interface FunFact {
  id: string;
  fact: string;
  sourceCitation: string;
  category: string;
  activeDate: string;
  isFeatured: boolean;
  createdAt?: unknown;
}

export interface VolunteerSignup {
  id: string;
  uid: string;
  fullName: string;
  email: string;
  location: string;
  state: string;
  country: string;
  signupType: 'Volunteer' | 'Research' | 'Volunteer & Research';
  trackId: string;
  trackTitle: string;
  selectedActivities?: HourCategory[];
  noPreference?: boolean;
  biweeklyEmailOptIn?: boolean;
  eventReminderOptIn?: boolean;
  availability: string;
  experienceNotes: string;
  agreedToRules: boolean;
  emailRoutedTo: string;
  notificationStatus: 'queued' | 'dispatched' | 'reviewed';
  createdAt?: unknown;
}

export type ChapterStatus = 'pending' | 'approved' | 'declined';

export interface ChapterApplication {
  id: string;
  applicantName: string;
  applicantEmail: string;
  chapterName: string;
  location: string;
  city: string;
  state: string;
  country: string;
  hasSponsor: boolean;
  sponsorName: string;
  sponsorAffiliation: string;
  sponsorEmail: string;
  ideasAndOfferings: string;
  status: ChapterStatus;
  createdAt?: unknown;
}

export interface ChapterDirectoryEntry {
  id: string;
  chapterName: string;
  founderName?: string;
  location: string;
  city: string;
  state: string;
  country: string;
  sponsorSummary: string;
  ideasAndOfferings: string;
  status: ChapterStatus;
  createdAt?: unknown;
}

export interface GeographicReachEntry {
  id: string;
  state: string;
  country: string;
  sourceType: 'member' | 'volunteer' | 'chapter';
  createdAt?: unknown;
}

export interface GeographicReachSummary {
  countries: string[];
  states: string[];
  countryCount: number;
  stateCount: number;
}

export interface PartnershipRequest {
  id: string;
  contactName: string;
  organizationName: string;
  email: string;
  whoTheyAre: string;
  whatTheyWantToDo: string;
  howToPartner: string;
  emailFolder: 'Partnerships';
  status: 'new' | 'contacted' | 'active';
  createdAt?: unknown;
}

export type SuggestionCategory =
  | 'Research-Backed Fun Fact'
  | 'Community Event Idea'
  | 'Volunteer Catalog Addition';

export interface CommunitySuggestion {
  id: string;
  uid: string;
  authorName: string;
  authorEmail: string;
  category: SuggestionCategory;
  title: string;
  details: string;
  researchCitation: string;
  status: 'submitted' | 'approved' | 'archived';
  createdAt?: unknown;
}

export type NotificationChannel =
  | 'Partnerships'
  | 'Volunteer & Research Sign-ups'
  | 'Biweekly Opportunities'
  | 'Event Reminders (Mon/Thu)'
  | 'Community Suggestions'
  | 'Chapter Applications'
  | 'Monthly Member Reports'
  | 'Project Review Feedback'
  | 'Certificates'
  | 'Test Emails'
  | 'System Test Runs';

export interface EmailNotification {
  id: string;
  channel: NotificationChannel;
  subject: string;
  recipientEmail: string;
  senderName: string;
  senderEmail: string;
  summary: string;
  deliveryStatus: 'queued' | 'emailed' | 'sent_via_webhook' | 'logged';
  createdAt?: unknown;
}

export interface AiReviewVerdict {
  approved: boolean;
  summary: string;
  violatedRules: string[];
  personalizedEmailSubject: string;
  personalizedEmailBody: string;
}

export interface MemberLocationRow {
  key: string;
  fullName: string;
  email: string;
  location: string;
  state: string;
  country: string;
  trackOrRole: string;
  source:
    | 'Registered Member'
    | 'Volunteer Sign-Up'
    | 'Member & Volunteer'
    | 'Pre-Registered Member';
  verifiedHours: number;
  pendingHours: number;
  deniedEntries: number;
  latestActivity: string;
}

export interface MonthlyReportMemberRow {
  uid: string;
  displayName: string;
  email: string;
  location: string;
  track: MemberTrack;
  monthHours: number;
  monthVerifiedHours: number;
  lifetimeVerifiedHours: number;
  milestoneTier: number;
}

export interface MonthlyMemberReport {
  monthKey: string; // YYYY-MM
  monthLabel: string;
  generatedAtIso: string;
  totalMembers: number;
  newMembersThisMonth: number;
  monthTotalHours: number;
  monthVerifiedHours: number;
  monthPendingHours: number;
  lifetimeVerifiedHours: number;
  signupsThisMonth: number;
  partnershipsThisMonth: number;
  suggestionsThisMonth: number;
  countriesReached: string[];
  statesReached: string[];
  chaptersPending: number;
  chaptersApproved: number;
  categoryHours: Record<HourCategory, number>;
  memberRows: MonthlyReportMemberRow[];
  htmlBody: string;
  plainTextBody: string;
}

export interface SystemTestCheckResult {
  name: string;
  passed: boolean;
  detail: string;
}

export interface IntegrationSettings {
  appsScriptWebhookUrl: string;
  googleSheetUrl: string;
  partnershipsLabel: string;
  signupsLabel: string;
  updatedAt?: unknown;
}

export type UpcomingEventStatus = 'coming_soon' | 'scheduled';

export interface UpcomingEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  eventDateTime: string;
  status: UpcomingEventStatus;
  flyerUrl: string;
  flyerLink: string;
  rsvpUrl: string;
  updatedAt?: unknown;
}

export interface SiteMediaItem {
  id: string;
  label: string;
  imageUrl: string;
  altText: string;
  updatedAt?: unknown;
}

export interface PreRegisteredMember {
  id: string;
  fullName: string;
  email: string;
  altEmails?: string[];
  location: string;
  state: string;
  country: string;
  roleOrTrack: string;
  createdAt?: unknown;
}

