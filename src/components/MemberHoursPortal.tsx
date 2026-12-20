import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  Eye,
  FileText,
  FlaskConical,
  Image as ImageIcon,
  Lightbulb,
  Mail,
  MapPin,
  Paperclip,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AiReviewVerdict,
  AppSessionUser,
  ChapterDirectoryEntry,
  HourCategory,
  HourLog,
  MemberProfile,
  MemberTrack,
  UpcomingEvent,
  VolunteerTrack,
} from '../types';
import {
  runDryRunAiReview,
  type ProjectSubmissionResult,
} from '../services/cardioStore';
import {
  ACTIVITY_ALLOTMENTS,
  ADMIN_EMAIL,
  calculateAllottedHours,
  calculateVolunteerStats,
  getMilestoneSummary,
  isVisualSocialCategory as checkVisualSocialCategory,
  isWebsitePublishOptIn,
  isWritingResearchCategory,
  MAX_REQUESTED_HOURS_PER_ENTRY,
  MILESTONE_THRESHOLDS,
  PUBLISHING_TERMS_AND_CONDITIONS,
  RESEARCH_TOPIC_IDEAS,
  SOCIAL_MEDIA_RELEASE_TERMS,
  validateHourLogInput,
} from '../utils/cardioDomain';
import { classifyAndSortEvents } from '../utils/cardioDomain';

interface UploadedPhotoItem {
  id: string;
  base64: string;
  mimeType: string;
  previewName: string;
  dataUrl: string;
}

interface AttachedDeliverableFile {
  id: string;
  name: string;
  kind: 'pdf' | 'text' | 'doc';
  base64?: string;
  extractedText?: string;
}

interface MemberHoursPortalProps {
  user: AppSessionUser | null;
  profile: MemberProfile | null;
  isAdmin?: boolean;
  logs: HourLog[];
  tracks: VolunteerTrack[];
  chapters?: ChapterDirectoryEntry[];
  upcomingEvents?: UpcomingEvent[];
  selectedCategory?: HourCategory;
  onSelectCategory?: (category: HourCategory) => void;
  selectedCompetitionId?: string;
  onSelectCompetitionId?: (competitionId: string) => void;
  isLoadingLogs: boolean;
  onOpenAuthModal: () => void;
  onOpenExistingMemberModal?: () => void;
  onSignInWithGoogle?: () => Promise<void>;
  isGoogleSigningIn?: boolean;
  onLogHours: (input: {
    opportunityTitle: string;
    category: HourCategory;
    hours: number;
    quantityOrDuration: number;
    date: string;
    supervisor: string;
    notes: string;
    projectUrl: string;
    submissionText: string;
    instagramOptIn: boolean;
    publicationConsent:
      | ''
      | 'anonymous'
      | 'first_name'
      | 'full_name'
      | 'internal_only';
    copyrightTermsAccepted: boolean;
    competitionEventId?: string;
    competitionTitle?: string;
    imageBase64?: string;
    imageMimeType?: string;
    images?: Array<{ base64: string; mimeType: string }>;
    pdfFiles?: Array<{ name: string; base64: string }>;
    attachedFileNames?: string[];
    activeTrack?: VolunteerTrack | null;
  }) => Promise<ProjectSubmissionResult | undefined>;
  onDeleteLog: (log: HourLog) => Promise<void>;
  onUpdateGoal: (
    goalHours: number,
    track: MemberTrack,
    location: string
  ) => Promise<void>;
  sectionNumber?: string;
}

const PREVIEW_ROWS = [
  {
    id: 'preview-1',
    opportunityTitle: 'Hospital Physical Get-Well Card Batch (6 cards example)',
    category: 'Physical Get-Well Card Creation',
    allotment: '1 hr / 3 cards',
    exampleHours: 2.0,
  },
  {
    id: 'preview-2',
    opportunityTitle: 'Digital Get-Well Card Set (4 cards example)',
    category: 'Digital Get-Well Card Creation',
    allotment: '1 hr / 4 cards',
    exampleHours: 1.0,
  },
  {
    id: 'preview-3',
    opportunityTitle: 'Cardiac Crusades AED Mapping (2 AEDs example)',
    category: 'Cardiac Crusades AED Mapping',
    allotment: '1 hr / AED',
    exampleHours: 2.0,
  },
];

const CATEGORY_TO_TRACK_ID: Record<HourCategory, string> = {
  'Digital Graphic Design': 'track_digital_design',
  'Social Media Post / Short Video': 'track_social_video',
  'PSA / Short Video Content': 'track_psa_short_video',
  'Short Research Article': 'track_short_research',
  'Long Research Essay': 'track_long_research',
  'Personal Story Essay': 'track_personal_story',
  'Cardiovascular Disease Impact Statement': 'track_cvd_impact',
  'Physical Get-Well Card Creation': 'track_physical_cards',
  'Digital Get-Well Card Creation': 'track_digital_cards',
  'Social Event Attendance': 'track_social_events',
  'Cardiac Crusades AED Mapping': 'track_aed_mapping',
};

async function compressImageForAiCheck(
  file: File
): Promise<UploadedPhotoItem> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read uploaded image.'));
    reader.readAsDataURL(file);
  });

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1024;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas compression unsupported in browser.'));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const outDataUrl = canvas.toDataURL('image/jpeg', 0.8);
      const base64 = outDataUrl.split(',')[1] || '';
      resolve({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        base64,
        mimeType: 'image/jpeg',
        previewName: file.name,
        dataUrl: outDataUrl,
      });
    };
    img.onerror = () => reject(new Error('Invalid image file selected.'));
    img.src = dataUrl;
  });
}

async function readDeliverableFile(file: File): Promise<AttachedDeliverableFile> {
  const name = file.name.slice(0, 120);
  const lower = name.toLowerCase();
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  if (lower.endsWith('.pdf') || file.type === 'application/pdf') {
    if (file.size > 2.5 * 1024 * 1024) {
      throw new Error(`"${name}" is over 2.5 MB. Please upload a smaller PDF or paste a link.`);
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error(`Could not read PDF "${name}".`));
      reader.readAsDataURL(file);
    });
    const base64 = dataUrl.split(',')[1] || '';
    return { id, name, kind: 'pdf', base64 };
  }

  if (lower.endsWith('.txt') || lower.endsWith('.md') || lower.endsWith('.csv') || file.type.startsWith('text/')) {
    const rawText = await file.text();
    return {
      id,
      name,
      kind: 'text',
      extractedText: rawText.slice(0, 4000),
    };
  }

  return { id, name, kind: 'doc' };
}

export const MemberHoursPortal: React.FC<MemberHoursPortalProps> = ({
  user,
  profile,
  isAdmin = false,
  logs,
  tracks,
  chapters = [],
  upcomingEvents = [],
  selectedCategory,
  onSelectCategory,
  selectedCompetitionId = '',
  onSelectCompetitionId,
  isLoadingLogs,
  onOpenAuthModal,
  onOpenExistingMemberModal,
  onSignInWithGoogle,
  isGoogleSigningIn = false,
  onLogHours,
  onDeleteLog,
  onUpdateGoal,
  sectionNumber = '07',
}) => {
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [opportunityTitle, setOpportunityTitle] = useState('');
  const [category, setCategory] = useState<HourCategory>(
    selectedCategory || 'Digital Graphic Design'
  );
  const [competitionId, setCompetitionId] = useState(selectedCompetitionId || '');
  const [quantityOrDuration, setQuantityOrDuration] = useState('1');
  const [requestedHours, setRequestedHours] = useState('1');
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [supervisor, setSupervisor] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [submissionText, setSubmissionText] = useState('');
  const [notes, setNotes] = useState('');
  const [instagramOptIn, setInstagramOptIn] = useState(false);
  const [publicationConsent, setPublicationConsent] = useState<
    '' | 'anonymous' | 'first_name' | 'full_name' | 'internal_only'
  >('');
  const [copyrightTermsAccepted, setCopyrightTermsAccepted] = useState(false);
  const [proofImages, setProofImages] = useState<UploadedPhotoItem[]>([]);
  const [cleanFiles, setCleanFiles] = useState<AttachedDeliverableFile[]>([]);

  const [previewAsVisitor, setPreviewAsVisitor] = useState(false);
  const [founderDryRun, setFounderDryRun] = useState(false);

  const [formError, setFormError] = useState<string | null>(null);
  const [submissionFeedback, setSubmissionFeedback] = useState<{
    type: 'approved' | 'denied' | 'pending';
    headline: string;
    certificateNote?: string;
    verdict: AiReviewVerdict | null;
    emailSent: boolean;
    recipientEmail: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [editingGoal, setEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(String(profile?.goalHours || 40));
  const [trackInput, setTrackInput] = useState<MemberTrack>(
    profile?.track || 'Community Outreach'
  );
  const [locationInput, setLocationInput] = useState(profile?.location || '');

  const activeCompetitions = useMemo(() => {
    const classified = classifyAndSortEvents(upcomingEvents, Date.now());
    const pool = [
      ...(classified.closestUpcoming ? [classified.closestUpcoming] : []),
      ...classified.otherUpcoming,
      ...classified.comingSoon,
    ];
    return pool.filter((ev) => ev.eventType === 'Competition');
  }, [upcomingEvents]);

  useEffect(() => {
    if (selectedCompetitionId !== undefined) {
      setCompetitionId(selectedCompetitionId);
    }
  }, [selectedCompetitionId]);

  useEffect(() => {
    if (selectedCategory) {
      setCategory(selectedCategory);
      const spec = ACTIVITY_ALLOTMENTS.find((a) => a.category === selectedCategory);
      const nextQty =
        spec?.mode === 'per_unit'
          ? spec.unitsPerHour || 1
          : spec?.mode === 'duration'
            ? 1.5
            : 1;
      setQuantityOrDuration(String(nextQty));
      setRequestedHours(String(calculateAllottedHours(selectedCategory, nextQty)));
    }
  }, [selectedCategory]);

  const activeAllotment = useMemo(
    () =>
      ACTIVITY_ALLOTMENTS.find((item) => item.category === category) ||
      ACTIVITY_ALLOTMENTS[0],
    [category]
  );

  const activeTrack = useMemo(() => {
    const mappedId = CATEGORY_TO_TRACK_ID[category];
    return tracks.find((t) => t.id === mappedId) || null;
  }, [tracks, category]);

  const recommendedHours = useMemo(
    () => calculateAllottedHours(category, Number(quantityOrDuration)),
    [category, quantityOrDuration]
  );

  const numericRequestedHours = useMemo(() => {
    const val = Number(requestedHours);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return Math.round(val * 100) / 100;
  }, [requestedHours]);

  const stats = useMemo(
    () => calculateVolunteerStats(logs, profile?.goalHours || 40),
    [logs, profile?.goalHours]
  );

  const milestone = useMemo(
    () => getMilestoneSummary(stats.verifiedHours),
    [stats.verifiedHours]
  );

  const isVisualSocialCategory = checkVisualSocialCategory(category);
  const isPsaVideoCategory = category === 'PSA / Short Video Content';

  const isWritingCategory = isWritingResearchCategory(category);
  const optedInToWebsitePublish =
    isWritingCategory && isWebsitePublishOptIn(publicationConsent);
  const optedInToSocialFeature = isVisualSocialCategory && instagramOptIn;
  const requiresCopyrightAcceptance =
    optedInToWebsitePublish || optedInToSocialFeature;

  const isSocialEventCategory = category === 'Social Event Attendance';
  const isPhysicalCardsCategory = category === 'Physical Get-Well Card Creation';
  const isPhotoRequiredCategory = isSocialEventCategory || isPhysicalCardsCategory;

  const handleCategoryChange = (
    nextCategory: HourCategory,
    scrollToForm = false
  ) => {
    setCategory(nextCategory);
    onSelectCategory?.(nextCategory);
    setFormError(null);
    setInstagramOptIn(false);
    setCopyrightTermsAccepted(false);
    const spec = ACTIVITY_ALLOTMENTS.find((a) => a.category === nextCategory);
    const nextQty =
      nextCategory === 'PSA / Short Video Content'
        ? 1
        : spec?.mode === 'per_unit'
          ? spec.unitsPerHour || 1
          : spec?.mode === 'duration'
            ? 1.5
            : 1;
    setQuantityOrDuration(String(nextQty));
    setRequestedHours(String(calculateAllottedHours(nextCategory, nextQty)));
    if (scrollToForm && typeof document !== 'undefined') {
      document
        .getElementById('project-submission-form')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleQuantityChange = (nextQtyStr: string) => {
    setQuantityOrDuration(nextQtyStr);
    const num = Number(nextQtyStr);
    if (Number.isFinite(num) && num > 0) {
      setRequestedHours(String(calculateAllottedHours(category, num)));
    }
  };

  const stepRequestedHours = (delta: number) => {
    const base = Number(requestedHours);
    const current = Number.isFinite(base) && base >= 0 ? base : 0;
    const next = Math.max(
      0.25,
      Math.min(MAX_REQUESTED_HOURS_PER_ENTRY, Math.round((current + delta) * 100) / 100)
    );
    setRequestedHours(String(next));
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    const remainingSlots = Math.max(0, 8 - proofImages.length);
    if (remainingSlots === 0) {
      setFormError('Maximum 8 photos per submission reached. Remove a photo to add another.');
      return;
    }

    try {
      const processed = await Promise.all(
        selectedFiles.slice(0, remainingSlots).map((file) => compressImageForAiCheck(file))
      );
      setProofImages((prev) => [...prev, ...processed]);
      setFormError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to process selected photo(s).');
    }
  };

  const handleDeliverableFilesUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const selectedFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (selectedFiles.length === 0) return;

    const remainingSlots = Math.max(0, 4 - cleanFiles.length);
    if (remainingSlots === 0) {
      setFormError('Maximum 4 deliverable files per submission reached.');
      return;
    }

    try {
      const processed = await Promise.all(
        selectedFiles.slice(0, remainingSlots).map((file) => readDeliverableFile(file))
      );
      setCleanFiles((prev) => [...prev, ...processed]);
      setFormError(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to attach deliverable file(s).'
      );
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmissionFeedback(null);

    const extractedTextSuffix = cleanFiles
      .filter((f) => f.extractedText)
      .map((f) => `\n\n--- Attached File: ${f.name} ---\n${f.extractedText}`)
      .join('');
    const effectiveSubmissionText = (submissionText + extractedTextSuffix).trim().slice(0, 8000);

    const validationErr = validateHourLogInput({
      opportunityTitle,
      category,
      hours: numericRequestedHours,
      date,
      supervisor,
      notes,
      projectUrl,
      submissionText: effectiveSubmissionText,
      hasProofImage: proofImages.length > 0,
      instagramOptIn: optedInToSocialFeature,
      publicationConsent: isWritingCategory ? publicationConsent : '',
      copyrightTermsAccepted: requiresCopyrightAcceptance
        ? copyrightTermsAccepted
        : false,
    });
    if (validationErr) {
      setFormError(validationErr);
      return;
    }

    if (
      !projectUrl.trim() &&
      effectiveSubmissionText.length < 15 &&
      proofImages.length === 0 &&
      cleanFiles.length === 0
    ) {
      setFormError(
        'Please attach your project deliverable before submitting: paste a project link, upload photo(s) or a PDF/text deliverable file, or enter your written text/caption/citations.'
      );
      return;
    }

    const imagesPayload = proofImages.map((img) => ({
      base64: img.base64,
      mimeType: img.mimeType,
    }));
    const pdfPayload = cleanFiles
      .filter((f) => f.kind === 'pdf' && f.base64)
      .map((f) => ({ name: f.name, base64: f.base64! }));
    const attachedFileNames = [
      ...proofImages.map((img) => img.previewName),
      ...cleanFiles.map((f) => f.name),
    ];

    setIsSubmitting(true);
    try {
      if (isAdmin && founderDryRun) {
        const dryVerdict = await runDryRunAiReview({
          opportunityTitle,
          category,
          claimedHours: numericRequestedHours,
          quantityOrDuration: Number(quantityOrDuration) || 1,
          projectUrl,
          submissionText: effectiveSubmissionText,
          notes,
          supervisor,
          instagramOptIn: optedInToSocialFeature,
          publicationConsent: isWritingCategory ? publicationConsent : '',
          copyrightTermsAccepted: requiresCopyrightAcceptance
            ? copyrightTermsAccepted
            : false,
          imageBase64: imagesPayload[0]?.base64,
          imageMimeType: imagesPayload[0]?.mimeType,
          images: imagesPayload,
          pdfFiles: pdfPayload,
          attachedFileNames,
          activeTrack,
          memberName: profile?.displayName || 'Volunteer Preview',
        });

        setSubmissionFeedback({
          type: dryVerdict.approved ? 'approved' : 'denied',
          headline: dryVerdict.approved
            ? `[Founder Dry-Run Preview] Would Approve & Credit +${numericRequestedHours.toFixed(2)} hrs under "${category}" (not saved to your hours).`
            : `[Founder Dry-Run Preview] Would Deny (0 hrs) & Email Personalized Feedback (no real email or log saved).`,
          verdict: dryVerdict,
          emailSent: false,
          recipientEmail: user?.email || '',
        });
        return;
      }

      const matchedComp = activeCompetitions.find((c) => c.id === competitionId);
      const res = await onLogHours({
        opportunityTitle,
        category,
        hours: numericRequestedHours,
        quantityOrDuration: Number(quantityOrDuration) || 1,
        date,
        supervisor,
        notes,
        projectUrl,
        submissionText: effectiveSubmissionText,
        instagramOptIn: optedInToSocialFeature,
        publicationConsent: isWritingCategory ? publicationConsent : '',
        copyrightTermsAccepted: requiresCopyrightAcceptance
          ? copyrightTermsAccepted
          : false,
        competitionEventId: matchedComp?.id || undefined,
        competitionTitle: matchedComp?.title || undefined,
        imageBase64: imagesPayload[0]?.base64,
        imageMimeType: imagesPayload[0]?.mimeType,
        images: imagesPayload,
        pdfFiles: pdfPayload,
        attachedFileNames,
        activeTrack,
      });

      const isResearchRoute = isWritingCategory;
      const officerTargetLabel = isResearchRoute
        ? 'Nikhil (Publishing & Research Portal)'
        : 'Yuvi & Vini (Volunteer Coordinators)';

      if (res?.entry.status === 'verified') {
        const certTrig = res.certificateTriggered;
        const certNote = certTrig
          ? certTrig.emailed
            ? `Goal/milestone reached (${certTrig.hoursAwarded} hrs)! Your Official Individual Volunteer Certificate was emailed directly to ${certTrig.recipientEmail}.`
            : `Goal/milestone reached (${certTrig.hoursAwarded} hrs)! Your Official Individual Volunteer Certificate has been queued for email delivery to ${certTrig.recipientEmail}.`
          : undefined;
        setSubmissionFeedback({
          type: 'approved',
          headline: `Verified: +${res.creditedHours.toFixed(2)} hours credited under "${category}"!`,
          certificateNote: certNote,
          verdict: res.verdict,
          emailSent: res.emailSentToSubmitter,
          recipientEmail: res.entry.submitterEmail || user?.email || '',
        });
      } else {
        setSubmissionFeedback({
          type: 'pending',
          headline: `Submitted for Officer Review (Pending Approval): Routed to ${officerTargetLabel}${
            matchedComp ? ` · Entered in Competition: ${matchedComp.title}` : ''
          }.`,
          verdict: res?.verdict || null,
          emailSent: Boolean(res?.emailSentToSubmitter),
          recipientEmail: res?.entry.submitterEmail || user?.email || '',
        });
      }

      setOpportunityTitle('');
      setProjectUrl('');
      setSubmissionText('');
      setNotes('');
      setProofImages([]);
      setCleanFiles([]);
      setInstagramOptIn(false);
      setPublicationConsent('');
      setCopyrightTermsAccepted(false);
      setCompetitionId('');
      onSelectCompetitionId?.('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save submission.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericGoal = Math.max(1, Math.min(500, Number(goalInput) || 40));
    await onUpdateGoal(numericGoal, trackInput, locationInput);
    setEditingGoal(false);
  };

  return (
    <section
      id="member-portal"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FFF9F6] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] mb-2 tabular-nums">
              {sectionNumber}. Volunteer Hours &amp; Submissions
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Submit Projects &amp; Track Your Service Hours
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Submit your completed projects across any of our 10 service categories. Submissions are checked against category guidelines and added to your volunteer record, with helpful follow-up notes emailed if anything needs adjusting.
            </p>
          </div>

          {user && profile && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-[#5E514C]">
              <UserCheck className="w-4 h-4 text-[#801824]" aria-hidden="true" />
              <span className="font-semibold text-[#1D1716]">{profile.displayName}</span>
              <span aria-hidden="true">·</span>
              <span>{profile.track}</span>
              {profile.location && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                    {profile.location}
                  </span>
                </>
              )}
            </div>
          )}
        </div>

        {isAdmin && user && (
          <div
            data-testid="founder-preview-bar"
            className="mb-6 p-4 bg-white border border-[#EBD8CE] rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-2.5 text-xs">
              <Eye className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold text-[#1D1716]">
                  Officer Preview Mode ({profile?.displayName || user.email || 'Officer'})
                </p>
                <p className="text-[#5E514C] mt-0.5">
                  View what new visitors see before signing in or test a submission without adding hours to your own log.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewAsVisitor(false)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  !previewAsVisitor
                    ? 'bg-[#801824] text-white border-[#801824]'
                    : 'bg-[#FFF9F6] text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                }`}
              >
                Member Submission View
              </button>
              <button
                type="button"
                onClick={() => setPreviewAsVisitor(true)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                  previewAsVisitor
                    ? 'bg-[#801824] text-white border-[#801824]'
                    : 'bg-[#FFF9F6] text-[#1D1716] border-[#EBD8CE] hover:bg-[#FDF2EC]'
                }`}
              >
                Pre-Sign-In Visitor View
              </button>
              {!previewAsVisitor && (
                <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#FFF0E7] border border-[#801824]/30 rounded-lg text-xs font-semibold text-[#801824] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={founderDryRun}
                    onChange={(e) => setFounderDryRun(e.target.checked)}
                    className="accent-[#801824]"
                  />
                  <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Dry-Run Test Mode</span>
                </label>
              )}
            </div>
          </div>
        )}

        {!user || (isAdmin && previewAsVisitor) ? (
          <div className="bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-8 space-y-6 sm:space-y-8">
            {isAdmin && previewAsVisitor && (
              <div className="p-3 bg-[#FFF0E7] border border-[#801824]/30 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="font-semibold text-[#801824]">
                  Previewing Pre-Sign-In Visitor Experience (Signed-Out Screen)
                </span>
                <button
                  type="button"
                  onClick={() => setPreviewAsVisitor(false)}
                  className="px-3 py-1 bg-[#801824] text-white font-semibold rounded-lg"
                >
                  Back to Live Member Submission Form
                </button>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
              <div className="lg:col-span-5 space-y-4">
                <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                  Join free or sign in to submit projects for hours
                </h3>
                <p className="text-sm text-[#5E514C] leading-relaxed">
                  New and returning members can submit graphics, research articles, essays, hospital get-well cards, social events, or AED maps across all 10 official categories with automated rule checking.
                </p>
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5">
                  {onSignInWithGoogle && (
                    <button
                      type="button"
                      data-testid="portal-google-signin-btn"
                      disabled={googleBusy || isGoogleSigningIn}
                      onClick={async () => {
                        setGoogleError(null);
                        setGoogleBusy(true);
                        try {
                          await onSignInWithGoogle();
                        } catch (err) {
                          setGoogleError(
                            err instanceof Error
                              ? err.message
                              : 'Google sign-in could not be completed. Use Join Free or Sign In beside this button.'
                          );
                        } finally {
                          setGoogleBusy(false);
                        }
                      }}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-white border border-[#EBD8CE] hover:bg-[#FDF2EC] text-[#1D1716] text-xs sm:text-sm font-semibold rounded-lg transition-colors disabled:opacity-60 shadow-2xs"
                    >
                      <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                        <path
                          fill="#EA4335"
                          d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                        />
                        <path
                          fill="#4285F4"
                          d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                        />
                        <path
                          fill="#34A853"
                          d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                        />
                      </svg>
                      <span>
                        {googleBusy || isGoogleSigningIn
                          ? 'Connecting...'
                          : 'Continue with Google'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onOpenAuthModal}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#63111B] transition-colors"
                  >
                    <span>New Member? Join Free</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenExistingMemberModal || onOpenAuthModal}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#FFF9F6] border border-[#801824]/40 text-[#801824] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#FFF0E7] transition-colors"
                  >
                    <span>Already a Member? Sign In</span>
                  </button>
                </div>
                {googleError && (
                  <p role="alert" className="text-xs text-[#801824] bg-[#801824]/8 border border-[#801824]/25 rounded-lg px-3 py-2">
                    {googleError}
                  </p>
                )}
                <div className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] text-xs text-[#5E514C] leading-relaxed">
                  <strong className="text-[#1D1716]">Already a member?</strong> You never need to register twice—click{' '}
                  <strong>Already a Member? Sign In</strong> using your Email &amp; Password (or Google) and your saved profile, location, and submission portal will load automatically.
                </div>
              </div>

              <div className="lg:col-span-7 border border-[#EBD8CE] rounded-xl overflow-hidden bg-[#FFF9F6]">
                <div className="px-4 sm:px-5 py-3.5 border-b border-[#EBD8CE] flex items-center justify-between text-xs text-[#5E514C]">
                  <span className="font-semibold text-[#1D1716]">
                    Example Project &amp; Hour Calculation
                  </span>
                  <span className="font-mono tabular-nums">Goal: 40.0 hrs</span>
                </div>
                <div className="divide-y divide-[#EBD8CE]">
                  {PREVIEW_ROWS.map((row) => (
                    <div
                      key={row.id}
                      className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 sm:gap-4 text-sm"
                    >
                      <div>
                        <p className="font-medium text-[#1D1716]">{row.opportunityTitle}</p>
                        <p className="text-xs text-[#5E514C] mt-0.5">
                          {row.category} <span aria-hidden="true">·</span> {row.allotment}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-mono font-semibold text-[#801824] tabular-nums">
                          +{row.exampleHours.toFixed(1)} hrs
                        </p>
                        <p className="text-xs text-[#5E514C]">Example</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Clickable 10 Official Activity Categories + Live Rules & Submission Preview */}
            <div className="pt-6 border-t border-[#EBD8CE] space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5E514C]">
                    All 10 Official Activity Categories &amp; Hour Allotments
                  </p>
                  <p className="text-xs text-[#5E514C] mt-0.5">
                    Click any category below to inspect its rules, restrictions, and submission requirements.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#801824]">
                  Selected: {category}
                </span>
              </div>

              <div
                data-testid="portal-category-grid"
                className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs"
              >
                {ACTIVITY_ALLOTMENTS.map((item, idx) => {
                  const isSelected = category === item.category;
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => handleCategoryChange(item.category, false)}
                      aria-pressed={isSelected}
                      className={`text-left p-4 rounded-xl border transition-colors flex items-start justify-between gap-4 ${
                        isSelected
                          ? 'bg-[#FFF0E7] border-[#801824] text-[#1D1716]'
                          : 'bg-[#FFF9F6] border-[#EBD8CE] hover:border-[#801824]/50 text-[#1D1716]'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-[#801824] tabular-nums">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          <span className="text-sm font-semibold text-[#1D1716]">
                            {item.category}
                          </span>
                        </div>
                        <p className="text-[#5E514C] leading-relaxed">{item.description}</p>
                        <p className="text-[11px] font-semibold text-[#801824] pt-0.5">
                          {isSelected ? 'Viewing rules & submission details below ↓' : 'Click to view rules & submit →'}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-[#801824] whitespace-nowrap shrink-0">
                        {item.allotmentLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {activeTrack && (
                <div
                  data-testid="selected-category-rules-drawer"
                  className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 space-y-5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EBD8CE]">
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#801824]">
                        Category Rules, Restrictions &amp; Submission Guide
                      </p>
                      <h4 className="font-serif text-xl font-semibold text-[#1D1716] mt-0.5">
                        {activeAllotment.category} · {activeAllotment.allotmentLabel}
                      </h4>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={onOpenExistingMemberModal || onOpenAuthModal}
                        className="w-full sm:w-auto px-4 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] transition-colors text-center"
                      >
                        Already a Member? Sign In &amp; Submit →
                      </button>
                      <button
                        type="button"
                        onClick={onOpenAuthModal}
                        className="w-full sm:w-auto px-3.5 py-2.5 min-h-[44px] bg-white border border-[#801824]/40 text-[#801824] text-xs font-semibold rounded-lg hover:bg-[#FFF0E7] transition-colors text-center"
                      >
                        New? Join Free
                      </button>
                      <a
                        href="#volunteer"
                        onClick={() => onSelectCategory?.(activeAllotment.category)}
                        className="w-full sm:w-auto px-3.5 py-2.5 min-h-[44px] inline-flex items-center justify-center bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors text-center"
                      >
                        View Full Tutorial ↑
                      </a>
                    </div>
                  </div>

                  {isSocialEventCategory && (
                    <div className="p-3.5 rounded-xl bg-white border border-[#801824]/30 text-xs text-[#1D1716] flex items-start gap-2.5">
                      <ImageIcon className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-[#801824]">
                          Verification Photo(s) of the Event Required
                        </p>
                        <p className="text-[#5E514C] mt-0.5 leading-relaxed">
                          Upload as many clear photos of the event as you would like (event room, presentation screen, sign-in table, or Zoom/virtual screen). You do <strong>not</strong> need to appear in the photo.
                        </p>
                      </div>
                    </div>
                  )}

                  {isPhysicalCardsCategory && (
                    <div
                      data-testid="visitor-physical-cards-mailing-notice"
                      className="p-3.5 rounded-xl bg-white border border-[#801824]/30 text-xs text-[#1D1716] flex items-start gap-2.5"
                    >
                      <ImageIcon className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <p className="font-semibold text-[#801824]">
                          Card Photo Required · P.O. Box &amp; Hospital Delivery Note
                        </p>
                        <p className="text-[#5E514C] mt-0.5 leading-relaxed">
                          Upload a clear photo showing your completed handmade cards for verification. We are working on setting up a P.O. Box—if you are unable to bring your physical cards to a local hospital, you can send them to us once ready. Email{' '}
                          <a
                            href={`mailto:${ADMIN_EMAIL}`}
                            className="font-mono text-[#801824] underline underline-offset-2"
                          >
                            {ADMIN_EMAIL}
                          </a>{' '}
                          if that is a concern.
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-xs">
                    <div className="space-y-2">
                      <p className="font-semibold text-[#1D1716] uppercase tracking-wider text-[11px]">
                        Rules &amp; Approval Requirements
                      </p>
                      <ul className="space-y-1.5 text-[#5E514C] leading-relaxed">
                        {activeTrack.rules.map((rule, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#14532D] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{rule}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-2">
                      <p className="font-semibold text-[#801824] uppercase tracking-wider text-[11px]">
                        Restrictions (What NOT to Do)
                      </p>
                      <ul className="space-y-1.5 text-[#5E514C] leading-relaxed">
                        {activeTrack.restrictions.map((rest, i) => (
                          <li key={i} className="flex items-start gap-2">
                            <XCircle className="w-3.5 h-3.5 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{rest}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              <div className="bg-white border border-[#EBD8CE] rounded-xl p-5">
                <p className="text-xs uppercase tracking-wider text-[#5E514C]">Total Credited</p>
                <p
                  data-testid="member-total-hours"
                  className="mt-2 font-mono text-3xl font-semibold text-[#1D1716] tabular-nums"
                >
                  {stats.totalHours.toFixed(1)}
                </p>
                <p className="mt-1 text-xs text-[#5E514C]">
                  {stats.entriesCount === 0
                    ? '0 submissions yet — submit your first project below'
                    : `${stats.entriesCount} total submissions${
                        stats.deniedCount > 0 ? ` · ${stats.deniedCount} need revision` : ''
                      }`}
                </p>
              </div>

              <div className="bg-white border border-[#EBD8CE] rounded-xl p-5">
                <p className="text-xs uppercase tracking-wider text-[#5E514C]">Verified Hours</p>
                <p className="mt-2 font-mono text-3xl font-semibold text-[#14532D] tabular-nums">
                  {stats.verifiedHours.toFixed(1)}
                </p>
                <p className="mt-1 text-xs text-[#5E514C]">
                  Pending review:{' '}
                  <span className="font-mono tabular-nums">{stats.pendingHours.toFixed(1)}</span>{' '}
                  hrs
                </p>
              </div>

              <div className="bg-white border border-[#EBD8CE] rounded-xl p-5 sm:col-span-2">
                <div className="flex items-center justify-between gap-4">
                  <p className="text-xs uppercase tracking-wider text-[#5E514C]">
                    Service Goal &amp; Location
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setGoalInput(String(profile?.goalHours || 40));
                      setTrackInput(profile?.track || 'Community Outreach');
                      setLocationInput(profile?.location || '');
                      setEditingGoal(!editingGoal);
                    }}
                    className="text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                  >
                    {editingGoal ? 'Cancel' : 'Edit Goal, Track & Location'}
                  </button>
                </div>

                {!editingGoal ? (
                  <>
                    <div className="mt-2 flex items-baseline justify-between">
                      <p className="font-mono text-2xl font-semibold text-[#1D1716] tabular-nums">
                        {stats.goalProgressPercent}%
                      </p>
                      <p className="font-mono text-xs text-[#5E514C] tabular-nums">
                        {stats.totalHours.toFixed(1)} / {(profile?.goalHours || 40).toFixed(1)} hrs
                      </p>
                    </div>
                    <div className="mt-3 h-2.5 w-full bg-[#FDF2EC] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#801824] transition-all duration-300"
                        style={{ width: `${stats.goalProgressPercent}%` }}
                      />
                    </div>
                    {!profile?.location && (
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#801824]">
                        <span>Add your City, State, and Country so your chapter region shows on our reach map.</span>
                        <button
                          type="button"
                          onClick={() => {
                            setGoalInput(String(profile?.goalHours || 40));
                            setTrackInput(profile?.track || 'Community Outreach');
                            setLocationInput('');
                            setEditingGoal(true);
                          }}
                          className="font-semibold underline underline-offset-4 hover:text-[#63111B]"
                        >
                          Add Location
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <form
                    onSubmit={handleSaveGoal}
                    className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
                  >
                    <div>
                      <label htmlFor="goal-hours-input" className="block text-xs text-[#5E514C] mb-1">
                        Goal Hours
                      </label>
                      <input
                        id="goal-hours-input"
                        type="number"
                        min={1}
                        max={500}
                        value={goalInput}
                        onChange={(e) => setGoalInput(e.target.value)}
                        className="w-full px-3 py-1.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="member-track-input" className="block text-xs text-[#5E514C] mb-1">
                        Focus Track
                      </label>
                      <select
                        id="member-track-input"
                        value={trackInput}
                        onChange={(e) => setTrackInput(e.target.value as MemberTrack)}
                        className="w-full px-3 py-1.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                      >
                        <option value="Community Outreach">Community Outreach</option>
                        <option value="Cardio Research">Cardio Research</option>
                        <option value="CPR & Education">CPR &amp; Education</option>
                        <option value="General Member">General Member</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="member-location-input" className="block text-xs text-[#5E514C] mb-1">
                        City, State, Country
                      </label>
                      <input
                        id="member-location-input"
                        type="text"
                        value={locationInput}
                        onChange={(e) => setLocationInput(e.target.value)}
                        placeholder="Dallas, TX, United States"
                        className="w-full px-3 py-1.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <button
                      type="submit"
                      className="px-4 py-1.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                    >
                      Save
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Milestone Recognition Bar */}
            <div className="bg-white border border-[#EBD8CE] rounded-xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Award className="w-5 h-5 text-[#801824] shrink-0" aria-hidden="true" />
                <div>
                  <p className="text-xs font-semibold text-[#1D1716]">
                    {milestone.currentTier > 0
                      ? `Milestone Unlocked: ${milestone.currentTier} Verified Hours`
                      : 'Service Milestones (50 · 100 · 250 · 500 Verified Hours)'}
                  </p>
                  <p className="text-xs text-[#5E514C]">
                    {milestone.nextTier !== null
                      ? `${milestone.remainingToNext.toFixed(1)} more verified hours to reach your ${milestone.nextTier}-hour milestone. Official recognition certificates are sent automatically via email only.`
                      : 'Highest 500-hour national milestone achieved. Official recognition certificates are delivered directly via email.'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
                {MILESTONE_THRESHOLDS.map((tier) => {
                  const unlocked = stats.verifiedHours >= tier;
                  return (
                    <span
                      key={tier}
                      className={
                        unlocked
                          ? 'font-semibold text-[#801824] underline underline-offset-4'
                          : 'text-[#5E514C]'
                      }
                    >
                      {tier}h
                    </span>
                  );
                })}
              </div>
            </div>

            {/* Clickable 10 Official Activity Categories Quick Selector (Signed-In) */}
            <div className="bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                    Choose an Activity Category to Inspect Rules &amp; Submit
                  </h3>
                  <p className="text-xs text-[#5E514C] mt-0.5">
                    Click any of the 10 categories below to load its full rules, restrictions, and submission form.
                  </p>
                </div>
                <span className="font-mono text-xs font-semibold text-[#801824]">
                  Active: {category} ({activeAllotment.allotmentLabel})
                </span>
              </div>

              <div
                data-testid="signedin-category-grid"
                className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs"
              >
                {ACTIVITY_ALLOTMENTS.map((item, idx) => {
                  const isSelected = category === item.category;
                  return (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => handleCategoryChange(item.category, true)}
                      aria-pressed={isSelected}
                      className={`text-left px-3.5 sm:px-4 py-3 min-h-[44px] rounded-xl border transition-colors flex items-center justify-between gap-3 ${
                        isSelected
                          ? 'bg-[#FFF0E7] border-[#801824] text-[#1D1716]'
                          : 'bg-[#FFF9F6] border-[#EBD8CE] hover:border-[#801824]/50 text-[#1D1716]'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1D1716] truncate">
                          <span className="font-mono text-[#801824] mr-1.5">
                            {String(idx + 1).padStart(2, '0')}.
                          </span>
                          {item.category}
                        </p>
                        <p className="text-[11px] text-[#5E514C] truncate mt-0.5">
                          {item.description}
                        </p>
                      </div>
                      <span className="font-mono text-[11px] font-semibold text-[#801824] whitespace-nowrap shrink-0">
                        {item.allotmentLabel}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Submit Project & Log Hours Form + Service History Table */}
            <div
              id="project-submission-form"
              className="scroll-mt-24 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start"
            >
              <form
                onSubmit={handleSubmit}
                className="lg:col-span-5 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <div className="flex items-center gap-2">
                    <Plus className="w-4 h-4 text-[#801824]" aria-hidden="true" />
                    <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                      Submit Project &amp; Log Hours
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#801824]">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    AI Checked
                  </span>
                </div>

                {user && (
                  <div
                    data-testid="submitting-as-banner"
                    className="p-3 rounded-xl bg-[#FFF9F6] border border-[#EBD8CE] flex items-start gap-2.5 text-xs"
                  >
                    <Mail className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-semibold text-[#1D1716] truncate">
                        Submitting as: {profile?.displayName || user.displayName || 'Heart Member'} ·{' '}
                        <span className="font-mono text-[#801824]">
                          {user.email || profile?.email}
                        </span>
                      </p>
                      <p className="text-[11px] text-[#5E514C] mt-0.5 leading-relaxed">
                        Your name and signed-in email are attached automatically so officers know who submitted this and can follow up.
                      </p>
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="log-category" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                    Activity Category &amp; Hour Allotment ({ACTIVITY_ALLOTMENTS.length} Categories)
                  </label>
                  <select
                    id="log-category"
                    value={category}
                    onChange={(e) => handleCategoryChange(e.target.value as HourCategory)}
                    className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  >
                    {ACTIVITY_ALLOTMENTS.map((item) => (
                      <option key={item.category} value={item.category}>
                        {item.category} [{item.allotmentLabel}]
                      </option>
                    ))}
                  </select>
                  <p className="mt-1.5 text-xs text-[#5E514C]">{activeAllotment.description}</p>
                </div>

                {activeCompetitions.length > 0 && (
                  <div className="p-3.5 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl space-y-1.5">
                    <label
                      htmlFor="log-competition-select"
                      className="block text-xs font-semibold text-[#801824]"
                    >
                      Submitting for Competition (Active Now)
                    </label>
                    <select
                      id="log-competition-select"
                      value={competitionId}
                      onChange={(e) => {
                        setCompetitionId(e.target.value);
                        onSelectCompetitionId?.(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg text-[#1D1716] focus:outline-none focus:ring-2 focus:ring-[#801824]"
                    >
                      <option value="">None (Regular Volunteer / Research Submission)</option>
                      {activeCompetitions.map((comp) => (
                        <option key={comp.id} value={comp.id}>
                          Competition: {comp.title}
                        </option>
                      ))}
                    </select>
                    <p className="text-[11px] text-[#5E514C]">
                      Only shown while an active Competition is open in Events &amp; Competitions.
                    </p>
                  </div>
                )}

                {activeTrack && (
                  <div className="p-3.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-2 text-[11px] text-[#5E514C]">
                    <p className="font-semibold text-[#1D1716]">
                      Full Rules &amp; Restrictions Checked by AI ({category}):
                    </p>
                    <div className="space-y-1">
                      {activeTrack.rules.map((rule, idx) => (
                        <p key={idx} className="text-[#1D1716]">
                          <span className="text-[#14532D] font-semibold mr-1">✓</span>
                          {rule}
                        </p>
                      ))}
                    </div>
                    <div className="pt-1.5 border-t border-[#EBD8CE]/70 space-y-1">
                      {activeTrack.restrictions.map((rest, idx) => (
                        <p key={`r-${idx}`} className="text-[#801824]">
                          ✕ {rest}
                        </p>
                      ))}
                    </div>
                  </div>
                )}

                {isWritingCategory && (
                  <div
                    data-testid="research-topic-ideas-panel"
                    className="p-3.5 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl space-y-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824]">
                        <Lightbulb className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>Research &amp; Essay Topic Ideas ({category})</span>
                      </p>
                      <span className="text-[11px] text-[#5E514C]">Click to autofill title</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 max-h-56 overflow-y-auto pr-1">
                      {RESEARCH_TOPIC_IDEAS.filter((t) => t.category === category).map((topic) => (
                        <div
                          key={topic.id}
                          className="p-2.5 bg-white border border-[#EBD8CE] rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[#1D1716] leading-snug">
                              {topic.title}
                            </p>
                            <p className="text-[11px] text-[#5E514C] mt-0.5 leading-relaxed">
                              {topic.angle}{' '}
                              <span className="text-[#801824] font-medium">
                                Sources: {topic.suggestedSources}
                              </span>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setOpportunityTitle(topic.title.slice(0, 120));
                              if (!notes.trim()) {
                                setNotes(
                                  `Focus: ${topic.angle} Suggested sources: ${topic.suggestedSources}`.slice(
                                    0,
                                    390
                                  )
                                );
                              }
                            }}
                            className="shrink-0 px-2.5 py-1.5 bg-[#801824] text-white text-[11px] font-semibold rounded-md hover:bg-[#63111B] transition-colors"
                          >
                            Use Topic
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label htmlFor="log-activity" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                    Project / Submission Title
                  </label>
                  <input
                    id="log-activity"
                    type="text"
                    required
                    value={opportunityTitle}
                    onChange={(e) => setOpportunityTitle(e.target.value)}
                    placeholder="e.g. CPR Awareness Infographic or 4 Digital Get-Well Cards"
                    className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  />
                </div>

                <div className="space-y-4">
                  {activeAllotment.mode === 'per_unit' && (
                    <div>
                      <label htmlFor="log-qty" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                        {activeAllotment.unitLabel}
                      </label>
                      <input
                        id="log-qty"
                        type="number"
                        min={1}
                        max={72}
                        required
                        value={quantityOrDuration}
                        onChange={(e) => handleQuantityChange(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                      />
                    </div>
                  )}

                  {isPsaVideoCategory && (
                    <div
                      data-testid="psa-video-length-guide"
                      className="p-3.5 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl space-y-2.5 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#801824]">
                          PSA / Short Video Format &amp; Length (Face or Faceless · 1–2 Hours)
                        </p>
                        <p className="text-[#5E514C] mt-0.5 leading-relaxed">
                          Both <strong>with face</strong> (on-camera speaker/skit) and <strong>faceless</strong> (voiceover, captions, animations, Canva/CapCut slides, or B-roll) videos qualify. Select your length tier below:
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setQuantityOrDuration('1');
                            setRequestedHours('1');
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                            numericRequestedHours <= 1
                              ? 'bg-[#801824] text-white border-[#801824]'
                              : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FFF9F6]'
                          }`}
                        >
                          Short PSA (&lt;60 sec) · 1.00 hr
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setQuantityOrDuration('2');
                            setRequestedHours('2');
                          }}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                            numericRequestedHours >= 2
                              ? 'bg-[#801824] text-white border-[#801824]'
                              : 'bg-white text-[#1D1716] border-[#EBD8CE] hover:bg-[#FFF9F6]'
                          }`}
                        >
                          Full Scripted PSA (60s–3 min) · 2.00 hrs
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
                    <div>
                      <label htmlFor="log-requested-hours" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                        {isPsaVideoCategory
                          ? 'Requested Hours (1–2 hrs by video length)'
                          : activeAllotment.mode === 'duration'
                            ? 'Requested Hours (Event Duration)'
                            : 'Requested Hours'}
                      </label>
                      <div className="flex items-stretch gap-1.5">
                        <input
                          id="log-requested-hours"
                          data-testid="requested-hours-input"
                          type="number"
                          step="0.25"
                          min="0.25"
                          max={MAX_REQUESTED_HOURS_PER_ENTRY}
                          required
                          value={requestedHours}
                          onChange={(e) => {
                            setRequestedHours(e.target.value);
                            if (activeAllotment.mode === 'duration') {
                              setQuantityOrDuration(e.target.value);
                            }
                          }}
                          className="w-full px-3.5 py-2 text-sm font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824] tabular-nums"
                        />
                        <div className="flex flex-col gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => stepRequestedHours(0.25)}
                            aria-label="Increase requested hours by 0.25"
                            className="px-2 py-0.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded hover:bg-[#FFF0E7] text-[#1D1716] transition-colors flex items-center justify-center"
                          >
                            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => stepRequestedHours(-0.25)}
                            aria-label="Decrease requested hours by 0.25"
                            className="px-2 py-0.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded hover:bg-[#FFF0E7] text-[#1D1716] transition-colors flex items-center justify-center"
                          >
                            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1 text-[11px] text-[#5E514C]">
                        Standard guide: <span className="font-mono">{recommendedHours.toFixed(2)} hrs</span>. Request any hours needed (up to {MAX_REQUESTED_HOURS_PER_ENTRY.toLocaleString()}); Executive Admins and officers decide the final hours awarded.
                      </p>
                    </div>

                    <div>
                      <label htmlFor="log-date" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                        Completion Date
                      </label>
                      <input
                        id="log-date"
                        type="date"
                        required
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label htmlFor="log-project-url" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                    Project / Editable Canva / Google Drive / Map Link
                  </label>
                  <input
                    id="log-project-url"
                    type="url"
                    value={projectUrl}
                    onChange={(e) => setProjectUrl(e.target.value)}
                    placeholder="https://www.canva.com/... or https://drive.google.com/..."
                    className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  />
                </div>

                <div>
                  <label htmlFor="log-submission-text" className="block text-xs font-semibold text-[#1D1716] mb-1.5">
                    Written Submission, Citations, Caption, or Card/AED Details
                  </label>
                  <textarea
                    id="log-submission-text"
                    rows={4}
                    value={submissionText}
                    onChange={(e) => setSubmissionText(e.target.value)}
                    placeholder={
                      category.includes('Research')
                        ? 'Paste your essay/article text with in-text citations and APA 7th reference list...'
                        : category.includes('Social Media') || category.includes('PSA')
                          ? 'Paste your hook, script/voiceover text, caption draft, audio/music source credit, and AHA/CDC/NIH citations...'
                          : category.includes('AED')
                            ? 'List exact public venue name, street address, floor/landmark location, and cabinet notes...'
                            : 'Paste your written reflection, card messages, medical source citation(s), or summary...'
                    }
                    className="w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  />
                </div>

                {isPhysicalCardsCategory && (
                  <div
                    data-testid="portal-physical-cards-mailing-notice"
                    className="p-3.5 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs text-[#1D1716] space-y-1"
                  >
                    <p className="font-semibold text-[#801824]">
                      Physical Card Photo &amp; Mailing Note
                    </p>
                    <p className="text-[#5E514C] leading-relaxed">
                      Upload a photo showing your physical handmade cards below. We are working on setting up a P.O. Box—if you are unable to bring your physical cards to a local hospital, you can send them to us once ready. Email{' '}
                      <a
                        href={`mailto:${ADMIN_EMAIL}`}
                        className="font-mono text-[#801824] underline underline-offset-2"
                      >
                        {ADMIN_EMAIL}
                      </a>{' '}
                      if that is a concern.
                    </p>
                  </div>
                )}

                <div
                  className={
                    isPhotoRequiredCategory
                      ? 'p-3.5 rounded-xl bg-[#FFF0E7] border border-[#801824]/40 space-y-2.5'
                      : 'space-y-2.5'
                  }
                >
                  <label
                    htmlFor="log-proof-image"
                    className={`block text-xs font-semibold ${
                      isPhotoRequiredCategory ? 'text-[#801824]' : 'text-[#1D1716]'
                    }`}
                  >
                    {isSocialEventCategory
                      ? 'Event Photos Required — Upload as many event photos as you like (you do NOT have to be in them) *'
                      : isPhysicalCardsCategory
                        ? 'Physical Handmade Card Photo(s) Required (show all completed cards) *'
                        : 'Upload Photos / Graphic PNGs / Card or AED Screenshots (up to 8)'}
                  </label>
                  {isSocialEventCategory && (
                    <p className="text-[11px] text-[#5E514C] leading-relaxed">
                      Upload photos of the official event room, presentation screen, sign-in table, or Zoom session. You can select multiple photos at once or keep adding more.
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="log-proof-image"
                      className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg text-xs font-semibold text-[#1D1716] hover:bg-[#FDF2EC] cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                      <span>
                        {proofImages.length > 0
                          ? `Add More Photos (${proofImages.length}/8)`
                          : isSocialEventCategory
                            ? 'Upload Event Photo(s) *'
                            : isPhysicalCardsCategory
                              ? 'Upload Card Photo(s) *'
                              : 'Attach Photo(s)'}
                      </span>
                    </label>
                    <input
                      id="log-proof-image"
                      type="file"
                      multiple
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleImageUpload}
                      className="sr-only"
                    />
                  </div>

                  {proofImages.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                      {proofImages.map((img) => (
                        <div
                          key={img.id}
                          className="bg-white border border-[#EBD8CE] rounded-lg p-1.5 space-y-1"
                        >
                          <img
                            src={img.dataUrl}
                            alt={img.previewName}
                            className="w-full h-20 object-cover rounded"
                          />
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="truncate text-[#5E514C]">{img.previewName}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setProofImages((prev) =>
                                  prev.filter((item) => item.id !== img.id)
                                )
                              }
                              className="text-[#801824] font-semibold shrink-0 hover:underline"
                            >
                              Remove
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="log-deliverable-files"
                    className="block text-xs font-semibold text-[#1D1716]"
                  >
                    Attach Clean Deliverable Files (.pdf, .txt, .md, .csv, .doc, .docx)
                  </label>
                  <p className="text-[11px] text-[#5E514C]">
                    Attach your essay, article, printable digital cards PDF, or campaign file directly for clean submission. PDF and plain-text files are read automatically by Gemini AI.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="log-deliverable-files"
                      className="inline-flex items-center gap-2 px-3 py-2 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg text-xs font-semibold text-[#1D1716] hover:bg-[#FDF2EC] cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                      <span>
                        {cleanFiles.length > 0
                          ? `Add Another File (${cleanFiles.length}/4)`
                          : 'Attach PDF / Document File(s)'}
                      </span>
                    </label>
                    <input
                      id="log-deliverable-files"
                      type="file"
                      multiple
                      accept=".pdf,.txt,.md,.csv,.doc,.docx,application/pdf,text/plain"
                      onChange={handleDeliverableFilesUpload}
                      className="sr-only"
                    />
                  </div>
                  {cleanFiles.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {cleanFiles.map((f) => (
                        <span
                          key={f.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#FFF9F6] border border-[#EBD8CE] rounded-md text-[11px] text-[#1D1716]"
                        >
                          <FileText className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                          <span className="truncate max-w-[160px]">{f.name}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setCleanFiles((prev) =>
                                prev.filter((item) => item.id !== f.id)
                              )
                            }
                            aria-label={`Remove ${f.name}`}
                            className="text-[#801824] font-semibold hover:underline ml-0.5"
                          >
                            &times;
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {isVisualSocialCategory && (
                  <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-3">
                    <label
                      htmlFor="log-socials-opt-in"
                      className="flex items-start gap-2.5 text-xs text-[#1D1716] cursor-pointer"
                    >
                      <input
                        id="log-socials-opt-in"
                        type="checkbox"
                        checked={instagramOptIn}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setInstagramOptIn(checked);
                          if (!checked) {
                            setCopyrightTermsAccepted(false);
                          }
                        }}
                        className="mt-0.5 accent-[#801824]"
                      />
                      <span>
                        <strong>Official Socials Feature Opt-In (Instagram, YouTube &amp; TikTok):</strong>{' '}
                        Allow All Hearts United for Health to consider this graphic, post, or PSA/short video (with face or faceless) for our official Instagram (<span className="font-mono">@allheartsunited_official</span>), YouTube, and TikTok (<span className="font-mono">@allheartsunited</span>).
                      </span>
                    </label>

                    {instagramOptIn && (
                      <div
                        data-testid="social-copyright-terms-box"
                        className="p-3.5 bg-white border border-[#801824]/35 rounded-xl space-y-2.5 text-xs"
                      >
                        <p className="font-semibold text-[#801824]">
                          {SOCIAL_MEDIA_RELEASE_TERMS.title}
                        </p>
                        <p className="text-[#1D1716] leading-relaxed bg-[#FFF0E7] p-2.5 rounded-lg border border-[#F7B99B]">
                          {SOCIAL_MEDIA_RELEASE_TERMS.legalRuleNotice}
                        </p>
                        <ul className="list-disc pl-4 space-y-1.5 text-[11px] text-[#5E514C] leading-relaxed">
                          {SOCIAL_MEDIA_RELEASE_TERMS.clauses.map((clause, idx) => (
                            <li key={idx}>{clause}</li>
                          ))}
                        </ul>
                        <label
                          htmlFor="log-social-copyright-terms"
                          className="flex items-start gap-2.5 pt-1 text-xs font-semibold text-[#1D1716] cursor-pointer"
                        >
                          <input
                            id="log-social-copyright-terms"
                            type="checkbox"
                            checked={copyrightTermsAccepted}
                            onChange={(e) => setCopyrightTermsAccepted(e.target.checked)}
                            className="mt-0.5 accent-[#801824]"
                          />
                          <span>
                            I confirm this graphic/video uses only original or royalty-free visuals &amp; audio (no copyrighted songs or watermarked clips), grant All Hearts United a non-exclusive license to post it on Instagram, YouTube, and TikTok, and consent (with parent/guardian permission if under 18) to any voice or likeness featured.
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                {isWritingCategory && (
                  <div className="p-4 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl space-y-3">
                    <label className="flex items-start gap-2.5 text-xs text-[#1D1716] cursor-pointer">
                      <input
                        id="log-publish-opt-in"
                        type="checkbox"
                        checked={optedInToWebsitePublish}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setPublicationConsent('first_name');
                          } else {
                            setPublicationConsent('internal_only');
                            setCopyrightTermsAccepted(false);
                          }
                        }}
                        className="mt-0.5 accent-[#801824]"
                      />
                      <span>
                        <strong>Publish on Our Published Works Slide (Optional):</strong> Check this box if you want your research article, essay, or impact statement considered for publication on our public Published Works slide.
                      </span>
                    </label>

                    <div>
                      <label htmlFor="log-story-consent" className="block text-xs font-semibold text-[#1D1716] mb-1">
                        Website Publication &amp; Author Attribution Preference
                      </label>
                      <select
                        id="log-story-consent"
                        value={publicationConsent}
                        onChange={(e) => {
                          const next = e.target.value as
                            | ''
                            | 'anonymous'
                            | 'first_name'
                            | 'full_name'
                            | 'internal_only';
                          setPublicationConsent(next);
                          if (!isWebsitePublishOptIn(next)) {
                            setCopyrightTermsAccepted(false);
                          }
                        }}
                        className="w-full px-3 py-2 text-xs bg-white border border-[#EBD8CE] rounded-lg"
                      >
                        <option value="">Keep internal only / decide later</option>
                        <option value="first_name">Publish with First Name &amp; Last Initial</option>
                        <option value="full_name">Publish with My Full Name</option>
                        <option value="anonymous">Publish Anonymously</option>
                        <option value="internal_only">Do NOT Publish (Internal Review Only)</option>
                      </select>
                    </div>

                    {optedInToWebsitePublish && (
                      <div
                        data-testid="publishing-terms-box"
                        className="p-3.5 bg-white border border-[#801824]/35 rounded-xl space-y-2.5 text-xs"
                      >
                        <p className="font-semibold text-[#801824]">
                          Terms &amp; Conditions — {PUBLISHING_TERMS_AND_CONDITIONS.title}
                        </p>
                        <p className="text-[#1D1716] leading-relaxed bg-[#FFF0E7] p-2.5 rounded-lg border border-[#F7B99B]">
                          {PUBLISHING_TERMS_AND_CONDITIONS.legalRuleNotice}
                        </p>
                        <ul className="list-disc pl-4 space-y-1.5 text-[11px] text-[#5E514C] leading-relaxed">
                          {PUBLISHING_TERMS_AND_CONDITIONS.clauses.map((clause, idx) => (
                            <li key={idx}>{clause}</li>
                          ))}
                        </ul>
                        <label
                          htmlFor="log-copyright-terms"
                          className="flex items-start gap-2.5 pt-1 text-xs font-semibold text-[#1D1716] cursor-pointer"
                        >
                          <input
                            id="log-copyright-terms"
                            type="checkbox"
                            checked={copyrightTermsAccepted}
                            onChange={(e) => setCopyrightTermsAccepted(e.target.checked)}
                            className="mt-0.5 accent-[#801824]"
                          />
                          <span>
                            I have read and agree to the Copyright Terms &amp; Conditions above and grant All Hearts United for Health explicit permission and a non-exclusive license to publish my work.
                          </span>
                        </label>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="log-supervisor" className="block text-xs font-semibold text-[#1D1716] mb-1">
                      Coordinator / Verifier (optional)
                    </label>
                    <input
                      id="log-supervisor"
                      type="text"
                      value={supervisor}
                      onChange={(e) => setSupervisor(e.target.value)}
                      placeholder="Chapter Advisor or Officer"
                      className="w-full px-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                  <div>
                    <label htmlFor="log-notes" className="block text-xs font-semibold text-[#1D1716] mb-1">
                      Extra Notes (optional)
                    </label>
                    <input
                      id="log-notes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Any context for reviewers"
                      className="w-full px-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                    />
                  </div>
                </div>

                {formError && (
                  <p role="alert" className="text-xs text-[#801824] font-medium">
                    {formError}
                  </p>
                )}

                {submissionFeedback && (
                  <div
                    role="status"
                    className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                      submissionFeedback.type === 'approved'
                        ? 'bg-[#14532D]/8 border-[#14532D]/25 text-[#14532D]'
                        : submissionFeedback.type === 'denied'
                          ? 'bg-[#801824]/8 border-[#801824]/25 text-[#801824]'
                          : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#1D1716]'
                    }`}
                  >
                    <div className="flex items-start gap-2 font-semibold">
                      {submissionFeedback.type === 'approved' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : submissionFeedback.type === 'denied' ? (
                        <XCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      ) : (
                        <Clock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      )}
                      <span>{submissionFeedback.headline}</span>
                    </div>
                    {submissionFeedback.certificateNote && (
                      <p className="text-[#801824] font-semibold leading-relaxed bg-[#FFF0E7] border border-[#F7B99B] rounded-lg px-3 py-2">
                        {submissionFeedback.certificateNote}
                      </p>
                    )}
                    {submissionFeedback.verdict?.summary && (
                      <p className="text-[#1D1716] leading-relaxed">
                        {submissionFeedback.verdict.summary}
                      </p>
                    )}
                    {submissionFeedback.verdict &&
                      submissionFeedback.verdict.violatedRules.length > 0 && (
                        <ul className="list-disc pl-4 space-y-1 text-[#1D1716]">
                          {submissionFeedback.verdict.violatedRules.map((vr, i) => (
                            <li key={i}>{vr}</li>
                          ))}
                        </ul>
                      )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting || numericRequestedHours <= 0}
                  className="w-full py-2.5 px-4 bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
                >
                  {isSubmitting
                    ? 'Reviewing Submission with AI...'
                    : isAdmin && founderDryRun
                      ? `Test Submit as Volunteer (${numericRequestedHours.toFixed(2)} hrs Dry Run)`
                      : `Submit Project for ${numericRequestedHours.toFixed(2)} Hours`}
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden">
                <div className="px-4 sm:px-6 py-4 border-b border-[#EBD8CE] flex items-center justify-between gap-3">
                  <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                    Project &amp; Service History
                  </h3>
                  <span className="text-xs text-[#5E514C] font-mono tabular-nums whitespace-nowrap">
                    {logs.length} {logs.length === 1 ? 'submission' : 'submissions'}
                  </span>
                </div>

                {isLoadingLogs ? (
                  <div className="p-8 text-center text-sm text-[#5E514C]">
                    Loading your service history...
                  </div>
                ) : logs.length === 0 ? (
                  <div className="p-6 sm:p-10 text-center space-y-2">
                    <Clock className="w-8 h-8 text-[#5E514C]/60 mx-auto" aria-hidden="true" />
                    <p className="text-sm font-medium text-[#1D1716]">
                      No projects or hours submitted yet
                    </p>
                    <p className="text-xs text-[#5E514C]">
                      Choose any of the 10 official categories on the left to submit your finished project for AI verification.
                    </p>
                  </div>
                ) : (
                  <>
                    {/* Phone / Mobile Card List */}
                    <div className="md:hidden divide-y divide-[#EBD8CE]">
                      {logs.map((log) => (
                        <article key={`mobile-${log.id}`} className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-sm font-semibold text-[#1D1716] break-words">
                                  {log.opportunityTitle}
                                </p>
                                {log.projectUrl && (
                                  <a
                                    href={log.projectUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#801824] hover:underline"
                                  >
                                    <span>Link</span>
                                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                                <p className="text-xs text-[#5E514C]">
                                  {log.category}
                                  {log.competitionTitle ? ` · Competition: ${log.competitionTitle}` : ''}
                                  {log.supervisor ? ` · Verifier: ${log.supervisor}` : ''}
                                </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => onDeleteLog(log)}
                              aria-label={`Delete submission '${log.opportunityTitle}'`}
                              className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] -mr-2 -mt-2 text-[#5E514C] hover:text-[#801824] rounded-lg transition-colors shrink-0"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1">
                            <span className="font-mono text-[#5E514C] tabular-nums">{log.date}</span>
                            <div className="flex items-center gap-3">
                              <span className="font-mono font-semibold text-[#1D1716] tabular-nums">
                                {log.status === 'denied' ? '0.00' : log.hours.toFixed(2)} hrs
                                {log.status === 'verified' &&
                                  typeof log.requestedHours === 'number' &&
                                  Math.abs(log.requestedHours - log.hours) > 0.001 && (
                                    <span className="ml-1 text-[10px] font-normal text-[#5E514C]">
                                      (req {log.requestedHours.toFixed(2)})
                                    </span>
                                  )}
                              </span>
                              {log.status === 'verified' ? (
                                <span className="text-[#14532D] font-semibold">
                                  {log.reviewedByOfficerName ? `Verified (${log.reviewedByOfficerName})` : 'Verified'}
                                </span>
                              ) : log.status === 'denied' ? (
                                <span className="inline-flex items-center gap-1 text-[#801824] font-semibold">
                                  <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                  {log.reviewedByOfficerName ? `Denied (${log.reviewedByOfficerName})` : 'Denied'}
                                </span>
                              ) : (
                                <span className="text-[#5E514C]">Pending Review</span>
                              )}
                            </div>
                          </div>

                          {(log.aiOverview || log.aiFeedback) && (
                            <p
                              className={`text-xs leading-relaxed pt-1 ${
                                log.status === 'denied' ? 'text-[#801824]' : 'text-[#5E514C]'
                              }`}
                            >
                              {log.aiOverview || log.aiFeedback}
                            </p>
                          )}
                        </article>
                      ))}
                    </div>

                    {/* Desktop Table View */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-[#EBD8CE] text-xs uppercase tracking-wider text-[#5E514C] bg-[#FFF9F6]">
                            <th className="py-3 px-5 font-medium">Project &amp; AI/Officer Note</th>
                            <th className="py-3 px-4 font-medium">Date</th>
                            <th className="py-3 px-4 font-medium text-right">Hours</th>
                            <th className="py-3 px-4 font-medium">Status</th>
                            <th className="py-3 px-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EBD8CE] text-sm">
                          {logs.map((log) => (
                            <tr key={log.id} className="hover:bg-[#FFF9F6]/70 align-top">
                              <td className="py-3.5 px-5 space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <p className="font-medium text-[#1D1716]">{log.opportunityTitle}</p>
                                  {log.projectUrl && (
                                    <a
                                      href={log.projectUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#801824] hover:underline"
                                    >
                                      <span>Link</span>
                                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                                    </a>
                                  )}
                                </div>
                                <p className="text-xs text-[#5E514C]">
                                  {log.category}
                                  {log.competitionTitle ? ` · Competition: ${log.competitionTitle}` : ''}
                                  {log.supervisor ? ` · Verifier: ${log.supervisor}` : ''}
                                  {(log.attachmentCount || log.attachedFileNames?.length || 0) > 0
                                    ? ` · ${log.attachmentCount || log.attachedFileNames?.length} file(s) attached`
                                    : ''}
                                </p>
                                {(log.aiOverview || log.aiFeedback) && (
                                  <p
                                    className={`text-xs leading-relaxed ${
                                      log.status === 'denied' ? 'text-[#801824]' : 'text-[#5E514C]'
                                    }`}
                                  >
                                    {log.aiOverview || log.aiFeedback}
                                  </p>
                                )}
                              </td>
                              <td className="py-3.5 px-4 font-mono text-xs text-[#5E514C] tabular-nums whitespace-nowrap">
                                {log.date}
                              </td>
                              <td className="py-3.5 px-4 font-mono font-semibold text-[#1D1716] text-right tabular-nums whitespace-nowrap">
                                <span>{log.status === 'denied' ? '0.00' : log.hours.toFixed(2)}</span>
                                {log.status === 'verified' &&
                                  typeof log.requestedHours === 'number' &&
                                  Math.abs(log.requestedHours - log.hours) > 0.001 && (
                                    <span className="block text-[10px] font-normal text-[#5E514C]">
                                      req {log.requestedHours.toFixed(2)}
                                    </span>
                                  )}
                              </td>
                              <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                                {log.status === 'verified' ? (
                                  <span className="text-[#14532D] font-semibold">
                                    {log.reviewedByOfficerName ? `Verified (${log.reviewedByOfficerName})` : 'Verified'}
                                  </span>
                                ) : log.status === 'denied' ? (
                                  <span className="inline-flex items-center gap-1 text-[#801824] font-semibold">
                                    <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                                    {log.reviewedByOfficerName ? `Denied (${log.reviewedByOfficerName})` : 'Denied'}
                                  </span>
                                ) : (
                                  <span className="text-[#5E514C]">Pending Review</span>
                                )}
                              </td>
                              <td className="py-3.5 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => onDeleteLog(log)}
                                  aria-label={`Delete submission '${log.opportunityTitle}'`}
                                  className="p-1.5 text-[#5E514C] hover:text-[#801824] rounded transition-colors"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
