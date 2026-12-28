export type MemberTrack =
  | 'Community Outreach'
  | 'Cardio Research'
  | 'CPR & Education'
  | 'General Member';

export type HourCategory =
  | 'Digital Graphic Design'
  | 'Social Media Post / Short Video'
  | 'PSA / Short Video Content'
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
  memberId?: string;
  memberName: string;
  submitterEmail?: string;
  memberEmail?: string;
  opportunityTitle: string;
  category: HourCategory;
  hours: number;
  requestedHours?: number;
  date: string;
  loggedAtIso?: string;
  supervisor: string;
  notes: string;
  projectUrl?: string;
  submissionText?: string;
  instagramOptIn?: boolean;
  publicationConsent?: '' | 'anonymous' | 'first_name' | 'full_name' | 'internal_only';
  copyrightTermsAccepted?: boolean;
  competitionEventId?: string;
  competitionTitle?: string;
  aiVerdict?: AiVerdictStatus;
  aiFeedback?: string;
  violatedRules?: string[];
  aiViolatedRules?: string[];
  aiFlags?: string[];
  automatedFlags?: string[];
  suggestedDenialReasons?: string[];
  aiOverview?: string;
  aiReviewedAtIso?: string;
  meritsVolunteerHours?: boolean;
  attachedFileNames?: string[];
  attachmentCount?: number;
  status: HourLogStatus;
  reviewedByOfficerName?: string;
  reviewedByOfficerEmail?: string;
  reviewedByOfficerRole?: OfficerRole;
  reviewedAtIso?: string;
  officerDecisionNote?: string;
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
  promotedByOfficerName?: string;
  suggestedByName?: string;
  suggestedByEmail?: string;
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
  uid?: string;
  authorName: string;
  authorEmail: string;
  category: SuggestionCategory;
  title: string;
  details: string;
  researchCitation?: string;
  status: 'new' | 'submitted' | 'reviewed' | 'adopted' | 'approved' | 'archived';
  submittedAtIso?: string;
  officerNote?: string;
  reviewedByOfficerName?: string;
  reviewedByOfficerEmail?: string;
  reviewedAtIso?: string;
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
  | 'Biweekly Executive Reports'
  | 'Project Review Feedback'
  | 'Event Attendance RSVPs'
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
  meritsVolunteerHours?: boolean;
  officerOverview?: string;
  automatedFlags?: string[];
  suggestedDenialReasons?: string[];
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
export type EventTypeTag = 'Social Event' | 'Competition';

export interface UpcomingEvent {
  id: string;
  title: string;
  description: string;
  location: string;
  eventDateTime: string;
  status: UpcomingEventStatus;
  eventType?: EventTypeTag;
  flyerUrl: string;
  flyerLink: string;
  rsvpUrl: string;
  sponsors?: string[];
  updatedAt?: unknown;
}

export interface SponsorRecord {
  id: string;
  sponsorName: string;
  eventId?: string;
  eventName: string;
  contribution: string;
  createdByOfficerName?: string;
  createdByOfficerEmail?: string;
  createdAtIso: string;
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
  memberNumber?: number;
  fullName: string;
  email: string;
  altEmails?: string[];
  location: string;
  state: string;
  country: string;
  roleOrTrack: string;
  createdAt?: unknown;
}

export type OfficerRole =
  | 'executive_admin'
  | 'vice_president'
  | 'research_publisher'
  | 'volunteer_coordinator'
  | 'member';

export interface OfficerAccountConfig {
  id: string;
  name: string;
  roleTitle: string;
  accessRole: OfficerRole;
  emails: string[];
}

export type OfficerAuditAction =
  | 'approved_hours'
  | 'denied_hours'
  | 'published_work'
  | 'unpublished_work'
  | 'approved_fun_fact'
  | 'promoted_fun_fact'
  | 'reviewed_suggestion'
  | 'confirmed_attendance'
  | 'created_event'
  | 'updated_event'
  | 'deleted_event'
  | 'created_sponsor'
  | 'updated_sponsor'
  | 'deleted_sponsor'
  | 'adopted_event_idea'
  | 'sent_event_blast'
  | 'tested_email_delivery'
  | 'updated_officer_config'
  | 'updated_roster_config'
  | 'updated_user_record'
  | 'sent_biweekly_report'
  | 'dispatched_biweekly_report'
  | 'synced_google_form';

export interface OfficerAuditLog {
  id: string;
  officerName: string;
  officerEmail: string;
  officerRole: OfficerRole;
  action: OfficerAuditAction;
  targetType:
    | 'submission'
    | 'published_work'
    | 'suggestion'
    | 'fun_fact'
    | 'event_rsvp'
    | 'event'
    | 'sponsor'
    | 'report'
    | 'roster_config'
    | 'member_account'
    | 'google_form'
    | 'system';
  targetId: string;
  targetTitle: string;
  summary?: string;
  memberName?: string;
  memberEmail?: string;
  reason?: string;
  source: 'portal' | 'officer_portal' | 'email_one_click' | 'automated';
  createdAtIso: string;
}

export interface EventRsvpRecord {
  id: string;
  eventId: string;
  eventTitle: string;
  eventType: EventTypeTag;
  memberName: string;
  memberEmail: string;
  notes?: string;
  status: 'pending_confirmation' | 'confirmed' | 'attended' | 'cancelled';
  createdAtIso: string;
  confirmedAtIso?: string;
  confirmedByOfficerName?: string;
  checkedInByOfficerName?: string;
  checkedInAtIso?: string;
}

export type ArcadeGameId =
  | 'heart_catcher'
  | 'pink_sudoku'
  | 'block_stacker'
  | 'bubble_pop';

export interface GameScoreEntry {
  id: string;
  gameId: ArcadeGameId;
  playerName: string;
  score: number;
  streak?: number;
  updatedAtIso: string;
}

export interface AnalyticsDayPoint {
  date: string;
  views: number;
  uniqueVisitors: number;
  signedInVisitors: number;
  anonymousVisitors: number;
}

export interface AnalyticsMonthPoint {
  month: string;
  views: number;
  uniqueVisitors: number;
  signedInVisitors: number;
  anonymousVisitors: number;
}

export interface AnalyticsRetentionSummary {
  totalPageViews: number;
  last14DaysPageViews: number;
  totalUniqueVisitors: number;
  signedInUniqueVisitors: number;
  anonymousUniqueVisitors: number;
  returningVisitorsTotal: number;
  returningAnonymousVisitors: number;
  lifetimeReturnRatePercent: number;
  anonymousReturnRatePercent: number;
  signedInReturnRatePercent: number;
  averageVisitsPerVisitor: number;
  activeLast7Days: number;
  activeLast14Days: number;
  totalDaysTracked: number;
  trackingSinceIso?: string;
  multiSessionBreakdown: {
    singleVisit: number;
    twoToThreeVisits: number;
    fourPlusVisits: number;
  };
  dailyTrend: AnalyticsDayPoint[];
  monthlyTrend: AnalyticsMonthPoint[];
  lastBiweeklyReportSentIso?: string;
}

export interface AppSessionUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  authProvider: 'google' | 'email_password' | 'email_code';
  role: OfficerRole;
  preRegistered?: boolean;
  memberNumber?: number;
  sessionToken?: string;
}

export interface ServerMemberProfileRecord {
  uid: string;
  email: string;
  displayName: string;
  track: MemberTrack;
  location: string;
  state: string;
  country: string;
  goalHours: number;
  totalHours: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminMemberAccountEntry {
  id: string;
  email: string;
  altEmails: string[];
  displayName: string;
  role: OfficerRole;
  preRegistered: boolean;
  memberNumber?: number;
  hasPasswordSet: boolean;
  signupSource: string;
  location: string;
  track?: MemberTrack;
  goalHours?: number;
  createdAtIso?: string;
  lastLoginAtIso: string;
  adminEditedAtIso?: string;
}

export interface AdminJoinOverride {
  id: string;
  displayName?: string;
  location?: string;
  createdAtIso?: string;
  adminEditedAtIso: string;
}

export interface AdminUpdateUserInput {
  id?: string;
  originalEmail?: string;
  email?: string;
  displayName: string;
  location?: string;
  joinedDate?: string;
  track?: MemberTrack;
  goalHours?: number;
}

export interface AdminMemberAccountsSummary {
  totalAccounts: number;
  tab3SeededCount: number;
  passwordActivatedCount: number;
  awaitingPasswordSetupCount: number;
  officerAccountCount: number;
  volunteerSignupCount: number;
  missingTab3EmailsCount: number;
}

export interface AdminSignInDiagnosticStep {
  label: string;
  passed: boolean;
  detail: string;
}

export interface AdminSignInDiagnosticResult {
  checkedEmail: string;
  normalizedEmail: string;
  accountExists: boolean;
  isPreRegisteredTab3: boolean;
  memberNumber?: number;
  isOfficerEmail: boolean;
  resolvedRole: OfficerRole;
  hasPasswordSet: boolean;
  canSignUpFree: boolean;
  canSetPasswordNow: boolean;
  account?: AdminMemberAccountEntry;
  selfTestSteps?: AdminSignInDiagnosticStep[];
  summary: string;
}

export interface OfficerMemberContact {
  id: string;
  displayName: string;
  email: string;
  altEmails: string[];
  location: string;
  track?: MemberTrack;
  role: OfficerRole;
  signupSource: string;
  createdAtIso?: string;
}

export type LocationScopeOption = 'us' | 'international';

export interface GoogleFormResponseRecord {
  id: string;
  responseId: string;
  formId: string;
  fullName: string;
  email: string;
  locationScope: LocationScopeOption | 'unknown';
  city: string;
  state: string;
  country: string;
  location: string;
  selectedActivities: string[];
  availability: string;
  notes: string;
  submittedAtIso: string;
  syncedAtIso: string;
  sourceMethod: 'google_forms_api' | 'apps_script_webhook' | 'csv_import';
  accountCreatedOrLinked: boolean;
  accountId?: string;
  rawAnswers?: Record<string, string>;
}

export interface GoogleFormSyncStatus {
  formId: string;
  formTitle: string;
  viewUrl: string;
  lastSyncedAtIso: string;
  totalResponses: number;
  usResponsesCount: number;
  internationalResponsesCount: number;
  accountsCreatedOrLinkedCount: number;
}
