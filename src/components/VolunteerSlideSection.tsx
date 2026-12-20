import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ExternalLink,
  HeartPulse,
  Image as ImageIcon,
  Lightbulb,
  ListOrdered,
  Mail,
  Plus,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import type {
  AppSessionUser,
  HourCategory,
  LocationScopeOption,
  SiteMediaItem,
  VolunteerTrack,
} from '../types';
import { SEED_SITE_MEDIA } from '../data/seedCatalog';
import { uploadFounderMediaFile } from '../services/cardioStore';
import {
  ACTIVITY_ALLOTMENTS,
  ADMIN_EMAIL,
  buildScopedLocation,
  RESEARCH_TOPIC_IDEAS,
  sanitizeId,
  US_STATE_OPTIONS,
  validateVolunteerSignupInput,
} from '../utils/cardioDomain';
import {
  EMAIL_TEMPLATE_CATALOG,
  isActivityRemoteAnytime,
  REMOTE_ANYTIME_ACTIVITIES,
} from '../utils/emailTemplates';
import {
  DEFAULT_GOOGLE_FORM_EMBED_URL,
  DEFAULT_GOOGLE_FORM_VIEW_URL,
} from '../utils/googleFormsSync';

interface VolunteerSlideSectionProps {
  sectionNumber?: string;
  tracks: VolunteerTrack[];
  user: AppSessionUser | null;
  isAdmin: boolean;
  siteMedia: SiteMediaItem[];
  onSaveSiteMedia: (media: Omit<SiteMediaItem, 'updatedAt'>) => Promise<void>;
  onResetSiteMedia: (mediaId: string) => Promise<void>;
  selectedCategory?: HourCategory;
  onSaveTrack: (track: Omit<VolunteerTrack, 'updatedAt'>) => Promise<void>;
  onSelectProjectCategory?: (category: HourCategory) => void;
  onOpenEmailExplorer?: () => void;
  onSignInWithGoogle?: () => Promise<void>;
  isGoogleSigningIn?: boolean;
  onSubmitSignup: (input: {
    fullName: string;
    email: string;
    location: string;
    signupType?: 'Volunteer' | 'Research' | 'Volunteer & Research';
    trackId: string;
    trackTitle: string;
    selectedActivities: HourCategory[];
    noPreference: boolean;
    biweeklyEmailOptIn: boolean;
    eventReminderOptIn: boolean;
    availability: string;
    experienceNotes: string;
    agreedToRules: boolean;
  }) => Promise<{ deliveryStatus: 'queued' | 'emailed'; welcomeEmailed?: boolean }>;
}

const TASK_TO_TRACK_MAP: Record<HourCategory, string> = {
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

export const VolunteerSlideSection: React.FC<VolunteerSlideSectionProps> = ({
  sectionNumber = '10',
  tracks,
  user,
  isAdmin,
  siteMedia,
  onSaveSiteMedia,
  onResetSiteMedia,
  selectedCategory,
  onSaveTrack,
  onSelectProjectCategory,
  onOpenEmailExplorer,
  onSignInWithGoogle,
  isGoogleSigningIn = false,
  onSubmitSignup,
}) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const [focusedActivity, setFocusedActivity] = useState<HourCategory>(
    selectedCategory || 'Digital Graphic Design'
  );
  const [selectedActivities, setSelectedActivities] = useState<HourCategory[]>([
    selectedCategory || 'Digital Graphic Design',
  ]);
  const [noPreference, setNoPreference] = useState(false);
  const [activeGuideTab, setActiveGuideTab] = useState<
    'tutorials' | 'rules' | 'restrictions'
  >('tutorials');
  const [imgFailed, setImgFailed] = useState(false);
  const [editingSlidePhoto, setEditingSlidePhoto] = useState(false);
  const [slidePhotoUrlDraft, setSlidePhotoUrlDraft] = useState('');
  const [slidePhotoAltDraft, setSlidePhotoAltDraft] = useState('');
  const [uploadingSlidePhoto, setUploadingSlidePhoto] = useState(false);
  const [slidePhotoError, setSlidePhotoError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCategory) return;
    setFocusedActivity(selectedCategory);
    setNoPreference(false);
    setSelectedActivities((prev) =>
      prev.includes(selectedCategory) ? prev : [...prev, selectedCategory]
    );
    const mappedId = TASK_TO_TRACK_MAP[selectedCategory];
    const idx = tracks.findIndex((t) => t.id === mappedId);
    if (idx >= 0) {
      setActiveIndex(idx);
    }
  }, [selectedCategory, tracks]);

  // Unified Volunteer & Research Sign-Up state (doubles as Free Member Sign-Up + reach tracker)
  const [fullName, setFullName] = useState(user?.displayName || '');
  const [email, setEmail] = useState(user?.email || '');

  useEffect(() => {
    if (user?.displayName && !fullName) setFullName(user.displayName);
    if (user?.email && !email) setEmail(user.email);
  }, [user?.displayName, user?.email]);
  const [locationScope, setLocationScope] = useState<LocationScopeOption>('us');
  const [cityInput, setCityInput] = useState('');
  const [stateInput, setStateInput] = useState('');
  const [countryInput, setCountryInput] = useState('United States');
  const [showInlineGoogleForm, setShowInlineGoogleForm] = useState(false);
  const [availability, setAvailability] = useState('');
  const [experienceNotes, setExperienceNotes] = useState('');
  const [biweeklyEmailOptIn, setBiweeklyEmailOptIn] = useState(true);
  const [eventReminderOptIn, setEventReminderOptIn] = useState(true);
  const [agreedToRules, setAgreedToRules] = useState(false);
  const [signupError, setSignupError] = useState<string | null>(null);
  const [signupConfirmation, setSignupConfirmation] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);

  // Admin editor state (supports editing active track rules OR creating a new slide)
  const [showAdminEditor, setShowAdminEditor] = useState(false);
  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<'Volunteer' | 'Research'>('Volunteer');
  const [newSummary, setNewSummary] = useState('');
  const [newCommitment, setNewCommitment] = useState('');
  const [newTutorials, setNewTutorials] = useState('');
  const [newRules, setNewRules] = useState('');
  const [newRestrictions, setNewRestrictions] = useState('');
  const [adminSaveMsg, setAdminSaveMsg] = useState<string | null>(null);

  const safeIndex = tracks.length > 0 ? activeIndex % tracks.length : 0;
  const activeTrack = tracks[safeIndex];

  const openEditorForActiveTrack = () => {
    if (!activeTrack) return;
    setEditingTrackId(activeTrack.id);
    setNewTitle(activeTrack.title);
    setNewCategory(activeTrack.category);
    setNewSummary(activeTrack.summary);
    setNewCommitment(activeTrack.commitment);
    setNewTutorials(activeTrack.tutorials.join('\n'));
    setNewRules(activeTrack.rules.join('\n'));
    setNewRestrictions(activeTrack.restrictions.join('\n'));
    setAdminSaveMsg(null);
    setShowAdminEditor(true);
  };

  const openEditorForNewTrack = () => {
    setEditingTrackId(null);
    setNewTitle('');
    setNewCategory('Volunteer');
    setNewSummary('');
    setNewCommitment('');
    setNewTutorials('');
    setNewRules('');
    setNewRestrictions('');
    setAdminSaveMsg(null);
    setShowAdminEditor(true);
  };

  const handleSelectTocActivity = (category: HourCategory) => {
    setFocusedActivity(category);
    setNoPreference(false);
    setSelectedActivities((prev) =>
      prev.includes(category) ? prev : [...prev, category]
    );
    const mappedTrackId = TASK_TO_TRACK_MAP[category];
    const idx = tracks.findIndex((t) => t.id === mappedTrackId);
    if (idx >= 0) {
      setActiveIndex(idx);
    }
    const playbookEl = document.getElementById('volunteer-playbook-viewer');
    if (playbookEl) {
      playbookEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const handleToggleActivityChoice = (category: HourCategory) => {
    setFocusedActivity(category);
    const mappedTrackId = TASK_TO_TRACK_MAP[category];
    const idx = tracks.findIndex((t) => t.id === mappedTrackId);
    if (idx >= 0) {
      setActiveIndex(idx);
    }

    if (noPreference) {
      setNoPreference(false);
      setSelectedActivities([category]);
      return;
    }

    setSelectedActivities((prev) =>
      prev.includes(category)
        ? prev.filter((item) => item !== category)
        : [...prev, category]
    );
  };

  const handleToggleNoPreference = (checked: boolean) => {
    setNoPreference(checked);
    if (!checked && selectedActivities.length === 0) {
      setSelectedActivities([focusedActivity]);
    }
  };

  const handlePrev = () => {
    setActiveIndex((prev) => (prev - 1 + tracks.length) % tracks.length);
  };

  const handleNext = () => {
    setActiveIndex((prev) => (prev + 1) % tracks.length);
  };

  const handleLocationScopeChange = (nextScope: LocationScopeOption) => {
    setLocationScope(nextScope);
    if (nextScope === 'us') {
      setCountryInput('United States');
      setStateInput('');
    } else {
      if (countryInput.trim().toLowerCase() === 'united states' || countryInput.trim().toUpperCase() === 'USA') {
        setCountryInput('');
      }
      setStateInput('');
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTrack) return;
    setSignupError(null);
    setSignupConfirmation(null);

    const scopedLoc = buildScopedLocation({
      scope: locationScope,
      city: cityInput,
      state: stateInput,
      country: countryInput,
    });
    if (!scopedLoc.valid) {
      setSignupError(
        scopedLoc.error || 'Please choose United States or Outside the U.S. and complete your location.'
      );
      return;
    }

    const err = validateVolunteerSignupInput({
      fullName,
      email,
      location: scopedLoc.formatted,
      selectedActivities,
      noPreference,
      availability,
      experienceNotes,
      agreedToRules,
    });
    if (err) {
      setSignupError(err);
      return;
    }

    const effectiveActivities = noPreference ? [] : selectedActivities;
    const summaryLabel = noPreference
      ? 'No Preference (All Volunteer & Research Opportunities)'
      : effectiveActivities.join(', ');
    const trackIdList = noPreference
      ? 'all_no_preference'
      : effectiveActivities.map((cat) => TASK_TO_TRACK_MAP[cat] || cat).join(',');

    setIsSubmitting(true);
    try {
      const result = await onSubmitSignup({
        fullName,
        email,
        location: scopedLoc.formatted,
        signupType: 'Volunteer & Research',
        trackId: trackIdList.slice(0, 200),
        trackTitle: summaryLabel.slice(0, 400),
        selectedActivities: effectiveActivities,
        noPreference,
        biweeklyEmailOptIn,
        eventReminderOptIn,
        availability,
        experienceNotes,
        agreedToRules,
      });
      setAvailability('');
      setExperienceNotes('');
      setCityInput('');
      setStateInput('');
      setCountryInput(locationScope === 'us' ? 'United States' : '');
      setAgreedToRules(false);
      setSignupConfirmation(
        result.deliveryStatus === 'emailed'
          ? `Welcome as a Free Member! Your unified Volunteer & Research preferences (${summaryLabel}) were saved${result.welcomeEmailed ? ', a confirmation email was sent to your inbox' : ''}, and ${ADMIN_EMAIL} was notified.`
          : `Welcome as a Free Member! Your unified Volunteer & Research preferences (${summaryLabel}) were saved (updating States & Countries Reached) and queued for ${ADMIN_EMAIL}.`
      );
    } catch (submitErr) {
      setSignupError(
        submitErr instanceof Error ? submitErr.message : 'Unable to submit sign-up.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveNewTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newTitle.trim().length < 2 || newSummary.trim().length < 4) return;
    const splitLines = (txt: string) =>
      txt
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .slice(0, 15);

    const existingOrder =
      editingTrackId !== null
        ? tracks.find((t) => t.id === editingTrackId)?.order || tracks.length
        : tracks.length + 1;

    await onSaveTrack({
      id: editingTrackId || sanitizeId('track'),
      title: newTitle,
      category: newCategory,
      summary: newSummary,
      commitment: newCommitment || 'Flexible hours',
      tutorials: splitLines(newTutorials),
      templates: editingTrackId
        ? tracks.find((t) => t.id === editingTrackId)?.templates || []
        : [],
      rules: splitLines(newRules),
      restrictions: splitLines(newRestrictions),
      isActive: true,
      order: existingOrder,
    });
    setAdminSaveMsg(
      editingTrackId
        ? 'Updated slide rules & guidelines — the AI project reviewer will use these immediately.'
        : 'Published new volunteer track slide.'
    );
    setShowAdminEditor(false);
  };

  const mediaKey = activeTrack
    ? `${activeTrack.id}_photo`
    : 'track_digital_design_photo';
  const fallbackSlideMedia =
    SEED_SITE_MEDIA.find((m) => m.id === mediaKey) ||
    SEED_SITE_MEDIA.find(
      (m) =>
        m.id ===
        (activeTrack?.category === 'Research'
          ? 'track_short_research_photo'
          : 'track_digital_design_photo')
    ) ||
    SEED_SITE_MEDIA[0];
  const defaultSlideMedia = {
    ...fallbackSlideMedia,
    id: mediaKey,
    label: activeTrack
      ? `${activeTrack.title.slice(0, 88)} Photo`.slice(0, 100)
      : fallbackSlideMedia.label,
  };
  const activeSlideMedia =
    siteMedia.find((m) => m.id === mediaKey) || defaultSlideMedia;
  const trackPhoto = activeSlideMedia.imageUrl;

  useEffect(() => {
    setImgFailed(false);
  }, [trackPhoto]);

  const openSlidePhotoEditor = () => {
    setSlidePhotoUrlDraft(activeSlideMedia.imageUrl);
    setSlidePhotoAltDraft(activeSlideMedia.altText);
    setSlidePhotoError(null);
    setEditingSlidePhoto(true);
  };

  const handleSlidePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingSlidePhoto(true);
    setSlidePhotoError(null);
    try {
      const url = await uploadFounderMediaFile(file, mediaKey);
      setSlidePhotoUrlDraft(url);
      setImgFailed(false);
    } catch (err) {
      setSlidePhotoError(
        err instanceof Error ? err.message : 'Could not upload slide photo.'
      );
    } finally {
      setUploadingSlidePhoto(false);
    }
  };

  const handleSaveSlidePhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!slidePhotoUrlDraft.trim()) {
      setSlidePhotoError('Please upload an image or provide an image URL.');
      return;
    }
    await onSaveSiteMedia({
      id: mediaKey,
      label: defaultSlideMedia.label,
      imageUrl: slidePhotoUrlDraft.trim(),
      altText: slidePhotoAltDraft.trim() || defaultSlideMedia.altText,
    });
    setImgFailed(false);
    setEditingSlidePhoto(false);
  };

  const currentItems = activeTrack ? activeTrack[activeGuideTab] : [];

  return (
    <section
      id="volunteer"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FDF2EC] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8 sm:space-y-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] mb-2 tabular-nums">
              {sectionNumber}. Volunteer Opportunities &amp; Sign-Up
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Volunteer Guides, Activity Rules &amp; Sign-Up
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Pick an activity below to view tutorials, hour guidelines, and safety notes. Once you finish a project, submit it in the Volunteer Hours section right below to earn hours.
            </p>
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={openEditorForActiveTrack}
                className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-[#EBD8CE] text-[#1D1716] text-xs font-semibold rounded-lg hover:bg-[#FFF9F6] transition-colors whitespace-nowrap"
              >
                <span>Edit Current Slide Rules</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  showAdminEditor && editingTrackId === null
                    ? setShowAdminEditor(false)
                    : openEditorForNewTrack()
                }
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] transition-colors whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>
                  {showAdminEditor && editingTrackId === null
                    ? 'Close Slide Builder'
                    : 'Add Volunteer Slide'}
                </span>
              </button>
            </div>
          )}
        </div>

        {adminSaveMsg && (
          <div className="p-3 rounded-lg bg-[#14532D]/8 border border-[#14532D]/20 text-xs text-[#14532D] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{adminSaveMsg}</span>
          </div>
        )}

        {/* Volunteering's Own Dedicated Table of Contents */}
        <div
          data-testid="volunteer-toc"
          className="bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden shadow-xs"
        >
          <div className="px-4 sm:px-6 py-4 bg-[#FFF9F6] border-b border-[#EBD8CE] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ListOrdered className="w-4 h-4 text-[#801824]" aria-hidden="true" />
              <h3 className="font-serif text-lg font-semibold text-[#1D1716]">
                Volunteer &amp; Research Index ({ACTIVITY_ALLOTMENTS.length} Activities)
              </h3>
            </div>
            <p className="text-xs text-[#5E514C]">
              Select any task to load its How-To tutorial, rules &amp; restrictions below
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:gap-px bg-[#EBD8CE]">
            {ACTIVITY_ALLOTMENTS.map((item, idx) => {
              const isSelected = focusedActivity === item.category;
              return (
                <button
                  key={item.category}
                  type="button"
                  onClick={() => handleSelectTocActivity(item.category)}
                  className={`text-left px-4 sm:px-5 py-3.5 transition-colors flex items-start justify-between gap-4 ${
                    isSelected
                      ? 'bg-[#FFF0E7] text-[#1D1716]'
                      : 'bg-white hover:bg-[#FFF9F6] text-[#1D1716]'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="font-mono text-xs text-[#801824] font-semibold tabular-nums pt-0.5 shrink-0">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <p className={`text-sm font-semibold leading-snug ${isSelected ? 'text-[#801824]' : 'text-[#1D1716]'}`}>
                        {item.category}
                      </p>
                      <p className="text-xs text-[#5E514C] mt-0.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] font-semibold text-[#5E514C] whitespace-nowrap shrink-0 pt-0.5 tabular-nums">
                    {item.allotmentLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {showAdminEditor && isAdmin && (
          <form
            onSubmit={handleSaveNewTrack}
            className="bg-white border border-[#EBD8CE] rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                {editingTrackId
                  ? `Edit Track Rules & Guidelines — ${newTitle}`
                  : 'Create New Volunteer / Research Slide'}
              </h3>
              <button
                type="button"
                onClick={() => setShowAdminEditor(false)}
                className="text-xs font-semibold text-[#5E514C] hover:text-[#1D1716]"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="track-title" className="block text-xs font-semibold mb-1">
                  Track Title
                </label>
                <input
                  id="track-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="track-cat" className="block text-xs font-semibold mb-1">
                  Category
                </label>
                <select
                  id="track-cat"
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value as 'Volunteer' | 'Research')}
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                >
                  <option value="Volunteer">Volunteer</option>
                  <option value="Research">Research</option>
                </select>
              </div>
              <div>
                <label htmlFor="track-commit" className="block text-xs font-semibold mb-1">
                  Time Commitment
                </label>
                <input
                  id="track-commit"
                  type="text"
                  value={newCommitment}
                  onChange={(e) => setNewCommitment(e.target.value)}
                  placeholder="e.g. 2 hrs / week"
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>
            <div>
              <label htmlFor="track-summary" className="block text-xs font-semibold mb-1">
                Summary
              </label>
              <textarea
                id="track-summary"
                rows={2}
                required
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="track-tutorials" className="block text-xs font-semibold mb-1">
                  Tutorials (one per line, leave blank for Coming Soon)
                </label>
                <textarea
                  id="track-tutorials"
                  rows={3}
                  value={newTutorials}
                  onChange={(e) => setNewTutorials(e.target.value)}
                  placeholder="Leave blank until tutorials are ready..."
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="track-rules" className="block text-xs font-semibold mb-1">
                  Rules (one per line)
                </label>
                <textarea
                  id="track-rules"
                  rows={3}
                  value={newRules}
                  onChange={(e) => setNewRules(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="track-restrictions" className="block text-xs font-semibold mb-1">
                  Restrictions (one per line)
                </label>
                <textarea
                  id="track-restrictions"
                  rows={3}
                  value={newRestrictions}
                  onChange={(e) => setNewRestrictions(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>
            <button
              type="submit"
              className="px-5 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg"
            >
              Publish Slide
            </button>
          </form>
        )}

        {activeTrack && (
          <div
            id="volunteer-playbook-viewer"
            className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
          >
            {/* Left 7 cols: Interactive Slide Viewer */}
            <div className="lg:col-span-7 bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden">
              <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#EBD8CE] flex items-center justify-between gap-3 bg-[#FFF9F6]">
                <div className="flex items-center gap-2 text-xs text-[#5E514C]">
                  <span className="font-mono font-semibold text-[#1D1716] tabular-nums">
                    Slide {safeIndex + 1} / {tracks.length}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#801824]">{activeTrack.category}</span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handlePrev}
                    aria-label="Previous volunteer track slide"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 border border-[#EBD8CE] bg-white rounded-lg hover:bg-[#FDF2EC] transition-colors"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNext}
                    aria-label="Next volunteer track slide"
                    className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] p-2 border border-[#EBD8CE] bg-white rounded-lg hover:bg-[#FDF2EC] transition-colors"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 border-b border-[#EBD8CE]">
                <div className="md:col-span-5 bg-[#FFF9F6] relative">
                  {!imgFailed ? (
                    <img
                      src={trackPhoto}
                      alt={activeSlideMedia.altText || activeTrack.title}
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="w-full h-56 md:h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-56 md:h-full flex items-center justify-center p-6 text-center">
                      <HeartPulse className="w-8 h-8 text-[#801824]" aria-hidden="true" />
                    </div>
                  )}

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={openSlidePhotoEditor}
                      className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-1 bg-white/95 border border-[#EBD8CE] text-[11px] font-semibold text-[#1D1716] rounded-md shadow-xs hover:bg-[#FFF0E7]"
                    >
                      <Edit3 className="w-3 h-3 text-[#801824]" aria-hidden="true" />
                      <span>Edit Photo</span>
                    </button>
                  )}
                </div>
                <div className="md:col-span-7 p-4 sm:p-6 space-y-3">
                  <p className="text-xs text-[#5E514C]">{activeTrack.commitment}</p>
                  <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                    {activeTrack.title}
                  </h3>
                  <p className="text-sm text-[#5E514C] leading-relaxed">
                    {activeTrack.summary}
                  </p>
                  {activeTrack.id === 'track_physical_cards' && (
                    <div
                      data-testid="physical-cards-mailing-notice"
                      className="p-3 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] text-xs text-[#1D1716] flex items-start gap-2"
                    >
                      <Mail className="w-4 h-4 text-[#801824] shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="leading-relaxed">
                        <strong>Card Photo &amp; Mailing Note:</strong> Upload a clear photo of your completed cards when logging hours. We are working on setting up a P.O. Box—if you are unable to bring cards to a local hospital, you can send them to us; email{' '}
                        <span className="font-mono text-[#801824]">{ADMIN_EMAIL}</span> if that is a concern.
                      </p>
                    </div>
                  )}
                  {activeTrack.category === 'Research' && (() => {
                    const matchedTopics = RESEARCH_TOPIC_IDEAS.filter(
                      (t) => t.category === activeTrack.title || t.category === focusedActivity
                    );
                    const topicsToShow = (matchedTopics.length > 0 ? matchedTopics : RESEARCH_TOPIC_IDEAS).slice(0, 4);
                    return (
                      <div
                        data-testid="playbook-research-topics"
                        className="p-3.5 rounded-xl bg-[#FFF5F8] border border-[#F5C6D6] space-y-2 text-xs"
                      >
                        <p className="inline-flex items-center gap-1.5 font-semibold text-[#801824]">
                          <Lightbulb className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Starter Research Topic Ideas</span>
                        </p>
                        <ul className="space-y-1.5 text-[#1D1716]">
                          {topicsToShow.map((topic) => (
                            <li key={topic.id} className="leading-snug">
                              <span className="font-semibold">{topic.title}</span>
                              <span className="text-[#5E514C]"> — {topic.angle}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })()}
                  {onSelectProjectCategory && (
                    <div className="pt-1">
                      <a
                        href="#member-portal"
                        onClick={() => onSelectProjectCategory(focusedActivity)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                      >
                        <span>Submit Finished Project for Hours (AI-Checked) &darr;</span>
                      </a>
                    </div>
                  )}
                </div>
              </div>

              {isAdmin && editingSlidePhoto && (
                <form
                  onSubmit={handleSaveSlidePhoto}
                  className="p-5 bg-[#FFF9F6] border-b border-[#EBD8CE] space-y-3 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-[#1D1716]">
                      Edit {activeSlideMedia.label} (Founder Only)
                    </p>
                    <button
                      type="button"
                      onClick={() => setEditingSlidePhoto(false)}
                      className="text-[#5E514C] hover:text-[#1D1716]"
                    >
                      Close
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label
                      htmlFor="slide-photo-upload"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg font-semibold cursor-pointer hover:bg-[#FDF2EC]"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                      <span>
                        {uploadingSlidePhoto ? 'Uploading...' : 'Upload Replacement Photo'}
                      </span>
                    </label>
                    <input
                      id="slide-photo-upload"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleSlidePhotoUpload}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await onResetSiteMedia(mediaKey);
                        setImgFailed(false);
                        setEditingSlidePhoto(false);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white border border-[#EBD8CE] rounded-lg text-[#5E514C] hover:text-[#1D1716]"
                    >
                      <RotateCcw className="w-3 h-3" aria-hidden="true" />
                      <span>Reset Default</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="slide-photo-url" className="block font-semibold mb-1">
                        Image URL
                      </label>
                      <input
                        id="slide-photo-url"
                        type="text"
                        value={slidePhotoUrlDraft}
                        onChange={(e) => setSlidePhotoUrlDraft(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="slide-photo-alt" className="block font-semibold mb-1">
                        Alt Text
                      </label>
                      <input
                        id="slide-photo-alt"
                        type="text"
                        value={slidePhotoAltDraft}
                        onChange={(e) => setSlidePhotoAltDraft(e.target.value)}
                        className="w-full px-3 py-1.5 bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </div>
                  {slidePhotoError && <p className="text-[#801824]">{slidePhotoError}</p>}
                  <button
                    type="submit"
                    disabled={uploadingSlidePhoto}
                    className="px-4 py-1.5 bg-[#801824] text-white font-semibold rounded-lg"
                  >
                    Save Playbook Photo
                  </button>
                </form>
              )}

              {/* Playbook Tabs: Tutorials, Rules, Restrictions */}
              <div className="p-4 sm:p-6">
                <div
                  role="tablist"
                  aria-label="Volunteer playbook sections"
                  className="grid grid-cols-3 gap-1 p-1 bg-[#FDF2EC] rounded-lg mb-5"
                >
                  {(
                    [
                      { key: 'tutorials', label: 'Tutorials', icon: BookMarked },
                      { key: 'rules', label: 'Rules', icon: ShieldAlert },
                      { key: 'restrictions', label: 'Restrictions', icon: AlertTriangle },
                    ] as const
                  ).map(({ key, label, icon: Icon }) => {
                    const isComingSoon =
                      key === 'tutorials' && activeTrack[key].length === 0;
                    return (
                      <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={activeGuideTab === key}
                        onClick={() => setActiveGuideTab(key)}
                        className={`inline-flex flex-col sm:flex-row items-center justify-center gap-0.5 sm:gap-1.5 py-2 px-1.5 sm:px-2.5 min-h-[44px] text-[11px] sm:text-xs font-semibold rounded-md transition-colors text-center leading-tight ${
                          activeGuideTab === key
                            ? 'bg-white text-[#1D1716] shadow-xs'
                            : 'text-[#5E514C] hover:text-[#1D1716]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                        {isComingSoon && (
                          <span className="text-[9px] sm:text-[10px] font-mono uppercase tracking-wider text-[#801824]">
                            Soon
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="min-h-[168px]">
                  {currentItems.length === 0 ? (
                    <div
                      data-testid="playbook-coming-soon"
                      className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h4 className="font-serif text-lg font-semibold text-[#1D1716]">
                            {activeGuideTab === 'tutorials'
                              ? 'Tutorials — Coming Soon'
                              : 'Guidelines — Coming Soon'}
                          </h4>
                          <span className="text-xs font-medium text-[#801824]">
                            Coming soon
                          </span>
                        </div>
                        <p className="text-sm text-[#5E514C] leading-relaxed">
                          {activeGuideTab === 'tutorials'
                            ? `Step-by-step tutorials for ${activeTrack.title} have not been published yet and are coming soon. Please review the official Rules and Restrictions before getting started.`
                            : 'Organizer guidelines for this section will be posted soon.'}
                        </p>
                      </div>
                      {activeGuideTab === 'tutorials' && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setActiveGuideTab('rules')}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                          >
                            <span>Review Rules &amp; Restrictions &rarr;</span>
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <ul className="space-y-3">
                      {currentItems.map((item, idx) => (
                        <li
                          key={`${activeTrack.id}-${activeGuideTab}-${idx}`}
                          className="flex items-start gap-3 text-sm text-[#1D1716] leading-relaxed pb-3 border-b border-[#EBD8CE]/60 last:border-b-0 last:pb-0"
                        >
                          <span className="font-mono text-xs text-[#801824] font-semibold mt-0.5 tabular-nums">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            {/* Right 5 cols: Unified Volunteer, Research & Free Member Sign-Up */}
            <form
              onSubmit={handleSignupSubmit}
              className="lg:col-span-5 bg-white border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-[#801824] mb-1">
                  Free Member · Volunteer &amp; Research Sign-Up
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                  Volunteer &amp; Research Sign-Up
                </h3>
                <p className="mt-1 text-xs text-[#5E514C] leading-relaxed">
                  One unified, 100% free sign-up for all volunteer &amp; research projects. Pick multiple activities or choose <strong>No Preference</strong>. Submitting records your state &amp; country reach and sets up your opportunity alerts automatically.
                </p>
                <p className="mt-2 p-2.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg text-[11px] text-[#5E514C]">
                  <strong className="text-[#1D1716]">Already a member?</strong> You do not need to re-submit this form—scroll right below to the{' '}
                  <a href="#member-portal" className="font-semibold text-[#801824] hover:underline">
                    Volunteer Hours &amp; Member Portal
                  </a>{' '}
                  and sign in to log projects directly.
                </p>

                {/* School Chromebook / Restricted Network Google Form Sign-Up Option */}
                <div className="mt-2.5 p-3 bg-[#FFF5F8] border border-[#F5C6D6] rounded-xl space-y-2 text-xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-[#801824]">
                        On a School Chromebook or Restricted Network?
                      </p>
                      <p className="text-[11px] text-[#5E514C]">
                        Sign up using our Official Google Form — every respondent automatically gets synced to the website with an active member account.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={DEFAULT_GOOGLE_FORM_VIEW_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#801824] text-white text-[11px] font-semibold rounded-lg hover:bg-[#63111B]"
                    >
                      <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Open Google Form Sign-Up</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowInlineGoogleForm((prev) => !prev)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#EBD8CE] text-[11px] font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                    >
                      <span>{showInlineGoogleForm ? 'Hide Embedded Form' : 'Fill Out Google Form Here'}</span>
                    </button>
                  </div>
                  {showInlineGoogleForm && (
                    <div className="pt-2">
                      <iframe
                        src={DEFAULT_GOOGLE_FORM_EMBED_URL}
                        title="All Hearts United Official Google Form Sign-Up"
                        className="w-full h-[460px] rounded-lg border border-[#EBD8CE] bg-white"
                      >
                        Loading Google Form…
                      </iframe>
                    </div>
                  )}
                </div>
              </div>

              {/* Remote Flexibility & Email Cadence Callout */}
              <div className="p-3.5 rounded-xl bg-[#FFF0E7] border border-[#F7B99B] space-y-2 text-xs">
                <p className="font-semibold text-[#1D1716]">
                  {REMOTE_ANYTIME_ACTIVITIES.length} of {ACTIVITY_ALLOTMENTS.length} Activities Work 100% Remotely · No Time Constraints
                </p>
                <p className="text-[#5E514C] leading-relaxed">
                  Everything besides scheduled Social Events (making cards, graphics, research articles, and AED mapping) can be done on your own time. We send <strong>biweekly opportunity reminders</strong> matched to your picks (every 2 weeks), plus <strong>Monday &amp; Thursday countdown emails to everyone</strong> whenever we host an event.
                </p>
                {isAdmin && onOpenEmailExplorer && (
                  <button
                    type="button"
                    onClick={onOpenEmailExplorer}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#801824] hover:underline underline-offset-4"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Preview All {EMAIL_TEMPLATE_CATALOG.length} Automated Emails &amp; Variables &rarr;
                    </span>
                  </button>
                )}
              </div>

              {/* Multi-Select Activities + No Preference */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1D1716]">
                    Select Activities (Choose Multiple or No Preference)
                  </span>
                  <span className="text-[11px] font-mono text-[#801824]">
                    {noPreference
                      ? 'All Remote & Event Tracks'
                      : `${selectedActivities.length} selected`}
                  </span>
                </div>

                <label
                  htmlFor="signup-no-preference"
                  className={`flex items-start gap-2.5 p-3 min-h-[44px] rounded-xl border text-xs cursor-pointer transition-colors ${
                    noPreference
                      ? 'bg-[#FFF0E7] border-[#801824] text-[#1D1716]'
                      : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#5E514C] hover:border-[#801824]/50'
                  }`}
                >
                  <input
                    id="signup-no-preference"
                    type="checkbox"
                    checked={noPreference}
                    onChange={(e) => handleToggleNoPreference(e.target.checked)}
                    className="mt-0.5 accent-[#801824]"
                  />
                  <div>
                    <p className="font-semibold text-[#1D1716]">
                      No Preference — Keep me open to any opportunity
                    </p>
                    <p className="text-[11px] text-[#5E514C]">
                      Receive biweekly ideas across all {REMOTE_ANYTIME_ACTIVITIES.length} anytime remote activities plus Mon/Thu event alerts.
                    </p>
                  </div>
                </label>

                <div className="grid grid-cols-1 gap-1.5 max-h-64 sm:max-h-56 overflow-y-auto pr-1">
                  {ACTIVITY_ALLOTMENTS.map((item) => {
                    const isChecked = !noPreference && selectedActivities.includes(item.category);
                    const isRemoteAnytime = isActivityRemoteAnytime(item.category);
                    const inputId = `signup-act-${item.category
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, '-')}`;
                    return (
                      <label
                        key={item.category}
                        htmlFor={inputId}
                        className={`flex items-start justify-between gap-2 p-2.5 min-h-[44px] rounded-lg border text-xs cursor-pointer transition-colors ${
                          isChecked
                            ? 'bg-[#FFF9F6] border-[#801824] text-[#1D1716]'
                            : noPreference
                              ? 'bg-[#FFF9F6]/60 border-[#EBD8CE]/70 text-[#5E514C] opacity-75 hover:opacity-100'
                              : 'bg-[#FFF9F6] border-[#EBD8CE] text-[#1D1716] hover:border-[#801824]/50'
                        }`}
                      >
                        <span className="flex items-start gap-2">
                          <input
                            id={inputId}
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleActivityChoice(item.category)}
                            className="mt-0.5 accent-[#801824]"
                          />
                          <span>
                            <span className="font-medium block leading-snug">
                              {item.category}
                            </span>
                            <span className="text-[11px] text-[#5E514C]">
                              {item.allotmentLabel}
                            </span>
                          </span>
                        </span>
                        <span
                          className={`text-[11px] font-mono font-medium whitespace-nowrap shrink-0 pt-0.5 ${
                            isRemoteAnytime ? 'text-[#801824]' : 'text-[#5E514C]'
                          }`}
                        >
                          {isRemoteAnytime ? 'Remote · Anytime' : 'Event Date'}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {!user && onSignInWithGoogle && (
                <div className="space-y-2">
                  <button
                    type="button"
                    data-testid="signup-google-signin-btn"
                    disabled={googleBusy || isGoogleSigningIn || isSubmitting}
                    onClick={async () => {
                      setGoogleError(null);
                      setGoogleBusy(true);
                      try {
                        await onSignInWithGoogle();
                      } catch (err) {
                        setGoogleError(
                          err instanceof Error
                            ? err.message
                            : 'Google sign-in could not be completed. You can fill in your name and email below.'
                        );
                      } finally {
                        setGoogleBusy(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 min-h-[44px] bg-white border border-[#EBD8CE] hover:bg-[#FDF2EC] rounded-lg text-sm font-semibold text-[#1D1716] transition-colors disabled:opacity-60 shadow-2xs"
                  >
                    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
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
                        ? 'Connecting Google...'
                        : 'Continue with Google (Auto-fill Name & Email)'}
                    </span>
                  </button>
                  {googleError && (
                    <p role="alert" className="text-[11px] text-[#801824] bg-[#801824]/8 border border-[#801824]/25 rounded-lg px-2.5 py-1.5">
                      {googleError}
                    </p>
                  )}
                  <div className="flex items-center gap-3 text-[11px] text-[#7A6B66]">
                    <span className="h-px flex-1 bg-[#EBD8CE]" />
                    <span>or enter your details below</span>
                    <span className="h-px flex-1 bg-[#EBD8CE]" />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="signup-name" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Full Name
                  </label>
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Jane Doe"
                    className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
                <div>
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-[#1D1716] mb-1">
                    Email Address
                  </label>
                  <input
                    id="signup-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="jane.doe@example.com"
                    className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              </div>

              <div className="space-y-2.5 p-3 bg-[#FFF9F6] border border-[#EBD8CE] rounded-xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#1D1716]">
                    Where are you located?
                  </span>
                  <div
                    role="group"
                    aria-label="Choose United States or Outside the U.S."
                    className="inline-flex rounded-lg border border-[#EBD8CE] bg-white p-0.5 text-xs"
                  >
                    <button
                      type="button"
                      data-testid="signup-scope-us"
                      onClick={() => handleLocationScopeChange('us')}
                      className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                        locationScope === 'us'
                          ? 'bg-[#801824] text-white'
                          : 'text-[#5E514C] hover:text-[#1D1716]'
                      }`}
                    >
                      United States
                    </button>
                    <button
                      type="button"
                      data-testid="signup-scope-international"
                      onClick={() => handleLocationScopeChange('international')}
                      className={`px-3 py-1.5 rounded-md font-semibold transition-colors ${
                        locationScope === 'international'
                          ? 'bg-[#801824] text-white'
                          : 'text-[#5E514C] hover:text-[#1D1716]'
                      }`}
                    >
                      Outside the U.S.
                    </button>
                  </div>
                </div>

                {locationScope === 'us' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label htmlFor="signup-city" className="block text-[11px] font-semibold text-[#1D1716] mb-1">
                        City
                      </label>
                      <input
                        id="signup-city"
                        type="text"
                        required
                        value={cityInput}
                        onChange={(e) => setCityInput(e.target.value)}
                        placeholder="Dallas"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="signup-state" className="block text-[11px] font-semibold text-[#1D1716] mb-1">
                        State
                      </label>
                      <select
                        id="signup-state"
                        required
                        value={stateInput}
                        onChange={(e) => setStateInput(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                      >
                        <option value="">Select U.S. state...</option>
                        {US_STATE_OPTIONS.map((st) => (
                          <option key={st.code} value={st.code}>
                            {st.name} ({st.code})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label htmlFor="signup-city" className="block text-[11px] font-semibold text-[#1D1716] mb-1">
                        City
                      </label>
                      <input
                        id="signup-city"
                        type="text"
                        required
                        value={cityInput}
                        onChange={(e) => setCityInput(e.target.value)}
                        placeholder="Toronto"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="signup-state" className="block text-[11px] font-semibold text-[#1D1716] mb-1">
                        Province / Region <span className="font-normal text-[#5E514C]">(opt.)</span>
                      </label>
                      <input
                        id="signup-state"
                        type="text"
                        value={stateInput}
                        onChange={(e) => setStateInput(e.target.value)}
                        placeholder="ON / Greater London"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="signup-country" className="block text-[11px] font-semibold text-[#1D1716] mb-1">
                        Country
                      </label>
                      <input
                        id="signup-country"
                        type="text"
                        required
                        value={countryInput}
                        onChange={(e) => setCountryInput(e.target.value)}
                        placeholder="Canada"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                      />
                    </div>
                  </div>
                )}

                <p className="text-[11px] text-[#5E514C]">
                  {locationScope === 'us'
                    ? 'Country set to United States · Used to track U.S. states reached.'
                    : 'Used to track international chapters & countries reached worldwide.'}
                </p>
              </div>

              <div>
                <label htmlFor="signup-availability" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Schedule / Pace Note (optional)
                </label>
                <input
                  id="signup-availability"
                  type="text"
                  value={availability}
                  onChange={(e) => setAvailability(e.target.value)}
                  placeholder="Optional — 9/10 tasks work remotely anytime with no deadlines"
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="signup-notes" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Background or Interest Notes (optional)
                </label>
                <textarea
                  id="signup-notes"
                  rows={2}
                  value={experienceNotes}
                  onChange={(e) => setExperienceNotes(e.target.value)}
                  placeholder="Share relevant coursework, design tools, card ideas, or goals..."
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-start gap-2.5 text-xs text-[#5E514C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={biweeklyEmailOptIn}
                    onChange={(e) => setBiweeklyEmailOptIn(e.target.checked)}
                    className="mt-0.5 accent-[#801824]"
                  />
                  <span>
                    Send me <strong className="text-[#1D1716]">biweekly opportunity emails</strong> (every 2 weeks) for my selected activities—or all remote ideas if No Preference.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-[#5E514C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={eventReminderOptIn}
                    onChange={(e) => setEventReminderOptIn(e.target.checked)}
                    className="mt-0.5 accent-[#801824]"
                  />
                  <span>
                    Send me <strong className="text-[#1D1716]">Monday &amp; Thursday event countdown reminders</strong> whenever an upcoming event is scheduled.
                  </span>
                </label>

                <label className="flex items-start gap-2.5 text-xs text-[#5E514C] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedToRules}
                    onChange={(e) => setAgreedToRules(e.target.checked)}
                    className="mt-0.5 accent-[#801824]"
                  />
                  <span>
                    I have reviewed the tutorials, rules, safety restrictions, and guidelines (membership is 100% free).
                  </span>
                </label>
              </div>

              {signupError && (
                <p role="alert" className="text-xs text-[#801824]">
                  {signupError}
                </p>
              )}
              {signupConfirmation && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-[#14532D]/8 border border-[#14532D]/20 text-xs text-[#14532D] flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{signupConfirmation}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 px-4 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60 transition-colors"
              >
                {isSubmitting ? 'Submitting Free Sign-Up...' : 'Join Free & Save Preferences'}
              </button>
            </form>
          </div>
        )}
      </div>
    </section>
  );
};
