import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CalendarClock,
  Camera,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  HeartHandshake,
  Image as ImageIcon,
  Mail,
  MapPin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  AppSessionUser,
  EventTypeTag,
  HourCategory,
  UpcomingEvent,
  UpcomingEventStatus,
} from '../types';
import {
  notifyVolunteersForEvent,
  submitSocialEventRsvp,
  uploadFounderMediaFile,
  type EventEmailBlastSummary,
  type SaveUpcomingEventInput,
} from '../services/cardioStore';
import {
  classifyAndSortEvents,
  formatDaysAgo,
  formatEventCountdown,
  sanitizeId,
} from '../utils/cardioDomain';

interface UpcomingEventsSectionProps {
  sectionNumber?: string;
  events: UpcomingEvent[];
  currentUser?: AppSessionUser | null;
  isAdmin: boolean;
  onSaveEvent: (
    event: SaveUpcomingEventInput
  ) => Promise<void | { event: UpcomingEvent; emailNotification?: EventEmailBlastSummary }>;
  onDeleteEvent: (eventId: string) => Promise<void>;
  onSubmitEventPhotos?: (category: HourCategory) => void;
  onSubmitCompetitionEntry?: (competitionEventId: string) => void;
}

function toDatetimeLocalValue(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

export const UpcomingEventsSection: React.FC<UpcomingEventsSectionProps> = ({
  sectionNumber = '06',
  events,
  currentUser = null,
  isAdmin,
  onSaveEvent,
  onDeleteEvent,
  onSubmitEventPhotos,
  onSubmitCompetitionEntry,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [enlargedFlyer, setEnlargedFlyer] = useState<{
    title: string;
    url: string;
  } | null>(null);

  // Officer inline editor state
  const [showEditor, setShowEditor] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<UpcomingEventStatus>('scheduled');
  const [eventType, setEventType] = useState<EventTypeTag>('Social Event');
  const [eventDateTimeLocal, setEventDateTimeLocal] = useState('');
  const [flyerUrl, setFlyerUrl] = useState('');
  const [flyerLink, setFlyerLink] = useState('');
  const [rsvpUrl, setRsvpUrl] = useState('');
  const [sponsorsInput, setSponsorsInput] = useState('');
  const [notifyVolunteers, setNotifyVolunteers] = useState(true);
  const [customEmailNote, setCustomEmailNote] = useState('');
  const [uploadingFlyer, setUploadingFlyer] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editorError, setEditorError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [sendingBlastId, setSendingBlastId] = useState<string | null>(null);

  // Inline Social Event RSVP confirmation modal/drawer state
  const [activeRsvpEvent, setActiveRsvpEvent] = useState<UpcomingEvent | null>(null);
  const [rsvpName, setRsvpName] = useState(currentUser?.displayName || '');
  const [rsvpEmail, setRsvpEmail] = useState(currentUser?.email || '');
  const [rsvpNotes, setRsvpNotes] = useState('');
  const [rsvpBusy, setRsvpBusy] = useState(false);
  const [rsvpStatus, setRsvpStatus] = useState<{
    type: 'ok' | 'err';
    message: string;
  } | null>(null);

  useEffect(() => {
    if (currentUser?.displayName && !rsvpName) setRsvpName(currentUser.displayName);
    if (currentUser?.email && !rsvpEmail) setRsvpEmail(currentUser.email);
  }, [currentUser?.displayName, currentUser?.email]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const classified = useMemo(
    () => classifyAndSortEvents(events, nowMs),
    [events, nowMs]
  );

  const openNewEvent = () => {
    setEditingId(null);
    setTitle('');
    setDescription('');
    setLocation('Virtual (Zoom) & Local Chapters');
    setStatus('scheduled');
    setEventType('Social Event');
    setEventDateTimeLocal('');
    setFlyerUrl('');
    setFlyerLink('');
    setRsvpUrl('');
    setSponsorsInput('');
    setNotifyVolunteers(true);
    setCustomEmailNote('');
    setEditorError(null);
    setShowEditor(true);
  };

  const openEditEvent = (evt: UpcomingEvent) => {
    setEditingId(evt.id);
    setTitle(evt.title);
    setDescription(evt.description);
    setLocation(evt.location);
    setStatus(evt.status);
    setEventType(evt.eventType || 'Social Event');
    setEventDateTimeLocal(toDatetimeLocalValue(evt.eventDateTime));
    setFlyerUrl(evt.flyerUrl);
    setFlyerLink(evt.flyerLink);
    setRsvpUrl(evt.rsvpUrl);
    setSponsorsInput(Array.isArray(evt.sponsors) ? evt.sponsors.join(', ') : '');
    setNotifyVolunteers(false);
    setCustomEmailNote('');
    setEditorError(null);
    setShowEditor(true);
  };

  const handleFlyerUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingFlyer(true);
    setEditorError(null);
    try {
      const url = await uploadFounderMediaFile(file, 'flyer');
      setFlyerUrl(url);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Unable to upload event flyer image.'
      );
    } finally {
      setUploadingFlyer(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditorError(null);
    if (title.trim().length < 2 || description.trim().length < 4) {
      setEditorError('Please enter an event title and brief description.');
      return;
    }
    if (status === 'scheduled' && !eventDateTimeLocal) {
      setEditorError(
        'Please pick a date and time for a scheduled event (or switch status to Coming Soon).'
      );
      return;
    }

    const isoDate =
      status === 'coming_soon'
        ? ''
        : new Date(eventDateTimeLocal).toISOString();

    const parsedSponsors = Array.from(
      new Set(
        sponsorsInput
          .split(/[,;\n]/)
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 30)
      )
    );

    setSaving(true);
    try {
      const saveResult = await onSaveEvent({
        id: editingId || sanitizeId('event'),
        title,
        description,
        location: location || 'Details Coming Soon',
        eventDateTime: isoDate,
        status,
        eventType,
        flyerUrl,
        flyerLink,
        rsvpUrl,
        sponsors: parsedSponsors,
        notifyVolunteers,
        customEmailNote: customEmailNote.trim() || undefined,
      });
      const blast = saveResult?.emailNotification;
      if (blast) {
        setActionNotice(
          blast.emailedCount > 0
            ? `Saved "${title}" and emailed ${blast.emailedCount} volunteer(s) inviting them to participate!`
            : `Saved "${title}". Prepared volunteer invitation (${blast.totalRecipients} opted-in recipient(s); ${blast.reason || 'configure SMTP to deliver live emails'}).`
        );
      } else {
        setActionNotice(`Saved "${title}" to Upcoming Events & Competitions.`);
      }
      setShowEditor(false);
    } catch (err) {
      setEditorError(
        err instanceof Error ? err.message : 'Could not save event.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleBlastVolunteers = async (evt: UpcomingEvent) => {
    setSendingBlastId(evt.id);
    setActionNotice(null);
    try {
      const { emailNotification: blast } = await notifyVolunteersForEvent({ eventId: evt.id });
      setActionNotice(
        blast.emailedCount > 0
          ? `Sent participation invitation for "${evt.title}" to ${blast.emailedCount} volunteer(s)!`
          : `Prepared participation blast for "${evt.title}" (${blast.totalRecipients} opted-in volunteer(s); ${blast.reason || 'configure SMTP to send live email'}).`
      );
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : 'Unable to send volunteer event email.'
      );
    } finally {
      setSendingBlastId(null);
    }
  };

  const handleRsvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRsvpEvent) return;
    setRsvpStatus(null);
    if (rsvpName.trim().length < 2 || !rsvpEmail.includes('@')) {
      setRsvpStatus({ type: 'err', message: 'Enter your name and a valid email address.' });
      return;
    }

    setRsvpBusy(true);
    try {
      const res = await submitSocialEventRsvp({
        eventId: activeRsvpEvent.id,
        eventTitle: activeRsvpEvent.title,
        eventType: activeRsvpEvent.eventType || 'Social Event',
        memberName: rsvpName.trim(),
        memberEmail: rsvpEmail.trim(),
        notes: rsvpNotes.trim(),
      });
      setRsvpStatus({
        type: 'ok',
        message: res.confirmationEmailSent
          ? `RSVP recorded! Check ${rsvpEmail.trim()} for your automated email with the one-click "Confirm Attendance" button.`
          : `RSVP recorded for ${rsvpName.trim()} (${activeRsvpEvent.title}). Your attendance confirmation link is ready and logged for coordinators Yuvi & Vini.`,
      });
      setRsvpNotes('');
    } catch (err) {
      setRsvpStatus({
        type: 'err',
        message: err instanceof Error ? err.message : 'Unable to save RSVP right now.',
      });
    } finally {
      setRsvpBusy(false);
    }
  };

  const formatDateDisplay = (iso: string) => {
    if (!iso) return 'Date & time coming soon';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  return (
    <section
      id="events"
      data-testid="events-section"
      className="scroll-mt-32 py-14 sm:py-20 bg-[#FFFFFF] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8 sm:space-y-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] mb-2 tabular-nums">
              {sectionNumber}. Events &amp; Competitions
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              {classified.pastEvents.length > 0
                ? 'Community Events, Competitions & Archive'
                : 'Upcoming Events & Competitions'}
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              {classified.closestUpcoming || classified.otherUpcoming.length > 0
                ? 'Sign up for social events below, or submit a competition entry directly in the Volunteer Hours section.'
                : 'Check back soon for new chapter meetups, workshops, and research competitions.'}
            </p>
          </div>

          {isAdmin && (
            <button
              type="button"
              onClick={openNewEvent}
              className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#1D1716] text-white text-xs font-semibold rounded-lg hover:bg-[#362C2A] transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Event / Competition</span>
            </button>
          )}
        </div>

        {actionNotice && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-[#14532D]/10 border border-[#14532D]/25 text-xs font-medium text-[#14532D] flex items-center justify-between gap-3"
          >
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Inline Event / Competition Editor */}
        {showEditor && isAdmin && (
          <form
            onSubmit={handleSave}
            className="bg-[#FFF9F6] border border-[#801824]/30 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                {editingId ? 'Edit Event & Flyer' : 'Add Social Event or Competition'}
              </h3>
              <button
                type="button"
                onClick={() => setShowEditor(false)}
                className="text-xs font-semibold text-[#5E514C] hover:text-[#1D1716]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="sm:col-span-2">
                <label htmlFor="evt-title" className="block text-xs font-semibold mb-1">
                  Event Title
                </label>
                <input
                  id="evt-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Spring Cardiovascular Research Challenge"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="evt-type" className="block text-xs font-semibold mb-1">
                  Event Tag
                </label>
                <select
                  id="evt-type"
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as EventTypeTag)}
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                >
                  <option value="Social Event">Social Event</option>
                  <option value="Competition">Competition</option>
                </select>
              </div>

              <div>
                <label htmlFor="evt-status" className="block text-xs font-semibold mb-1">
                  Schedule Status
                </label>
                <select
                  id="evt-status"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as UpcomingEventStatus)
                  }
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                >
                  <option value="scheduled">Scheduled (Live Countdown)</option>
                  <option value="coming_soon">Coming Soon (No Date Yet)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="evt-location" className="block text-xs font-semibold mb-1">
                  Location / Format
                </label>
                <input
                  id="evt-location"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Zoom / Allen High School / Local Library"
                  className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              {status === 'scheduled' && (
                <div>
                  <label htmlFor="evt-datetime" className="block text-xs font-semibold mb-1">
                    Event Date &amp; Time (Auto-moves to Past Events once passed)
                  </label>
                  <input
                    id="evt-datetime"
                    type="datetime-local"
                    required
                    value={eventDateTimeLocal}
                    onChange={(e) => setEventDateTimeLocal(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              )}
            </div>

            <div>
              <label htmlFor="evt-desc" className="block text-xs font-semibold mb-1">
                Event Details &amp; Agenda
              </label>
              <textarea
                id="evt-desc"
                rows={2}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe who can join, activities, competition prompts, or service hours available..."
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
              <div>
                <label htmlFor="evt-flyer-upload" className="block text-xs font-semibold mb-1">
                  Flyer Image Upload (Optional)
                </label>
                <div className="flex items-center gap-2">
                  <label
                    htmlFor="evt-flyer-upload"
                    className="inline-flex items-center gap-2 px-3 py-2 bg-white border border-[#EBD8CE] rounded-lg text-xs font-semibold text-[#1D1716] hover:bg-[#FDF2EC] cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                    <span>{uploadingFlyer ? 'Uploading...' : flyerUrl ? 'Replace Flyer Image' : 'Upload Flyer Image'}</span>
                  </label>
                  <input
                    id="evt-flyer-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleFlyerUpload}
                    className="sr-only"
                  />
                  {flyerUrl && (
                    <button
                      type="button"
                      onClick={() => setFlyerUrl('')}
                      className="text-[11px] font-semibold text-[#801824] hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label htmlFor="evt-flyer-link" className="block text-xs font-semibold mb-1">
                  Flyer Canva / PDF Link (Optional)
                </label>
                <input
                  id="evt-flyer-link"
                  type="url"
                  value={flyerLink}
                  onChange={(e) => setFlyerLink(e.target.value)}
                  placeholder="https://www.canva.com/..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>

              <div>
                <label htmlFor="evt-rsvp-link" className="block text-xs font-semibold mb-1">
                  External Meeting / Zoom Link (Optional)
                </label>
                <input
                  id="evt-rsvp-link"
                  type="url"
                  value={rsvpUrl}
                  onChange={(e) => setRsvpUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
                />
              </div>
            </div>

            <div>
              <label htmlFor="evt-sponsors" className="block text-xs font-semibold mb-1">
                Event Sponsors (Optional — separate multiple names with commas)
              </label>
              <input
                id="evt-sponsors"
                type="text"
                value={sponsorsInput}
                onChange={(e) => setSponsorsInput(e.target.value)}
                placeholder="e.g. Cornerstone Bakery, The Patel Family, Local Print Shop"
                className="w-full px-3.5 py-2 text-sm bg-white border border-[#EBD8CE] rounded-lg"
              />
              <p className="mt-1 text-[11px] text-[#7A6B66]">
                Sponsors listed here automatically appear on the event card and unlock the Thank You banner on the Sponsors tab.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-white border border-[#EBD8CE] space-y-2.5 text-xs">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyVolunteers}
                  onChange={(e) => setNotifyVolunteers(e.target.checked)}
                  className="mt-0.5 rounded border-[#EBD8CE] text-[#801824] focus:ring-[#801824]"
                />
                <span>
                  <strong className="text-[#1D1716]">
                    Automatically email opted-in volunteers &amp; members to participate
                  </strong>{' '}
                  <span className="text-[#5E514C]">
                    (Sends an event participation invite with quick RSVP/competition details as soon as you publish.)
                  </span>
                </span>
              </label>
              {notifyVolunteers && (
                <div>
                  <label htmlFor="evt-email-note" className="block font-semibold text-[#1D1716] mb-1">
                    Optional Participation Note for Volunteers
                  </label>
                  <input
                    id="evt-email-note"
                    type="text"
                    value={customEmailNote}
                    onChange={(e) => setCustomEmailNote(e.target.value)}
                    placeholder="e.g. Earn 1.5 volunteer hours by attending or inviting friends!"
                    className="w-full px-3 py-1.5 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                  />
                </div>
              )}
            </div>

            {editorError && (
              <p role="alert" className="text-xs text-[#801824] font-medium">
                {editorError}
              </p>
            )}

            <button
              type="submit"
              disabled={saving || uploadingFlyer}
              className="px-5 py-2.5 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
            >
              {saving ? 'Saving Event...' : 'Save Event'}
            </button>
          </form>
        )}

        {/* 1. Featured Next / Closest Upcoming Event */}
        {classified.closestUpcoming && (
          <article
            data-testid="featured-upcoming-event"
            className="bg-[#FFF9F6] border border-[#D8B4A6] shadow-sm rounded-2xl p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center"
          >
            <div className="lg:col-span-8 space-y-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                <span className="font-semibold text-[#801824]">
                  Next Up
                </span>
                <span aria-hidden="true" className="text-[#C8B2A7]">·</span>
                <span className="font-medium text-[#1D1716]">
                  {classified.closestUpcoming.eventType || 'Social Event'}
                </span>
                <span aria-hidden="true" className="text-[#C8B2A7]">·</span>
                <span
                  data-testid="event-countdown-badge"
                  className="inline-flex items-center gap-1.5 text-[#5E514C] font-medium tabular-nums"
                >
                  <Clock className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>{formatEventCountdown(classified.closestUpcoming.eventDateTime, nowMs)}</span>
                </span>
              </div>

              <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#1D1716]">
                {classified.closestUpcoming.title}
              </h3>

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#5E514C]">
                <span className="inline-flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>{formatDateDisplay(classified.closestUpcoming.eventDateTime)}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  <span>{classified.closestUpcoming.location}</span>
                </span>
              </div>

              <p className="text-sm text-[#5E514C] leading-relaxed">
                {classified.closestUpcoming.description}
              </p>

              {classified.closestUpcoming.sponsors && classified.closestUpcoming.sponsors.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5E514C] pt-1">
                  <HeartHandshake className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="text-[#1D1716]">Sponsored by:</strong>{' '}
                    {classified.closestUpcoming.sponsors.join(', ')}
                  </span>
                  <a
                    href="#sponsors"
                    className="font-semibold text-[#801824] hover:underline underline-offset-4"
                  >
                    Thank You Wall &rarr;
                  </a>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {classified.closestUpcoming.eventType === 'Competition' ? (
                  <button
                    type="button"
                    onClick={() => onSubmitCompetitionEntry?.(classified.closestUpcoming!.id)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                  >
                    <Award className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Submit Competition Entry &rarr;</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRsvpEvent(classified.closestUpcoming!);
                      setRsvpStatus(null);
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B]"
                  >
                    <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Sign Up for Social Event &amp; Confirm Attendance</span>
                  </button>
                )}

                {classified.closestUpcoming.rsvpUrl && (
                  <a
                    href={classified.closestUpcoming.rsvpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                  >
                    <span>Event Link</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  </a>
                )}
                {classified.closestUpcoming.flyerLink && (
                  <a
                    href={classified.closestUpcoming.flyerLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
                  >
                    <span>Open Flyer Link</span>
                    <ExternalLink className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                  </a>
                )}
                {isAdmin && (
                  <>
                    <button
                      type="button"
                      disabled={sendingBlastId === classified.closestUpcoming!.id}
                      onClick={() => void handleBlastVolunteers(classified.closestUpcoming!)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7] disabled:opacity-60"
                    >
                      <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {sendingBlastId === classified.closestUpcoming!.id
                          ? 'Sending...'
                          : 'Email Volunteers'}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditEvent(classified.closestUpcoming!)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold rounded-lg hover:bg-[#FDF2EC]"
                    >
                      <Edit3 className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteEvent(classified.closestUpcoming!.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-[#EBD8CE] text-xs font-semibold text-[#801824] rounded-lg hover:bg-[#FFF0E7]"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {classified.closestUpcoming.flyerUrl ? (
              <div className="lg:col-span-4">
                <button
                  type="button"
                  onClick={() =>
                    setEnlargedFlyer({
                      title: classified.closestUpcoming!.title,
                      url: classified.closestUpcoming!.flyerUrl,
                    })
                  }
                  aria-label={`View enlarged flyer for ${classified.closestUpcoming.title}`}
                  className="w-full overflow-hidden rounded-xl border border-[#EBD8CE] bg-white hover:border-[#801824] transition-colors"
                >
                  <img
                    src={classified.closestUpcoming.flyerUrl}
                    alt={`${classified.closestUpcoming.title} event flyer`}
                    className="w-full h-56 object-cover"
                  />
                  <span className="block py-2 text-[11px] font-semibold text-[#801824]">
                    Click to view full flyer
                  </span>
                </button>
              </div>
            ) : (
              <div className="lg:col-span-4 bg-white border border-dashed border-[#EBD8CE] rounded-xl p-6 text-center space-y-1.5">
                <ImageIcon className="w-6 h-6 text-[#801824]/60 mx-auto" aria-hidden="true" />
                <p className="text-xs font-semibold text-[#1D1716]">Event Flyer Slot</p>
                <p className="text-[11px] text-[#5E514C]">
                  {isAdmin
                    ? 'Click Edit to upload a flyer image or Canva link.'
                    : 'Official flyer will be posted here soon.'}
                </p>
              </div>
            )}
          </article>
        )}

        {/* 2. Later Scheduled Upcoming Events + Coming Soon Cards */}
        {(classified.otherUpcoming.length > 0 || classified.comingSoon.length > 0) && (
          <div className="space-y-4">
            <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
              {classified.closestUpcoming
                ? 'Later Upcoming Events & Active Competitions'
                : 'Upcoming Events & Competitions'}
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {[...classified.otherUpcoming, ...classified.comingSoon].map((evt) => {
                const isSoon = evt.status === 'coming_soon' || !evt.eventDateTime;
                const evtTag: EventTypeTag = evt.eventType || 'Social Event';
                return (
                  <article
                    key={evt.id}
                    data-testid="upcoming-event-card"
                    className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-4 sm:p-6 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span className="font-semibold text-[#801824] tabular-nums">
                            {isSoon
                              ? 'Coming soon'
                              : formatEventCountdown(evt.eventDateTime, nowMs)}
                          </span>
                          <span aria-hidden="true" className="text-[#C8B2A7]">·</span>
                          <span className="font-medium text-[#5E514C]">
                            {evtTag}
                          </span>
                        </div>

                        {isAdmin && (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={sendingBlastId === evt.id}
                              onClick={() => void handleBlastVolunteers(evt)}
                              aria-label={`Email volunteers about ${evt.title}`}
                              title="Email volunteers about this event"
                              className="p-1.5 bg-white border border-[#EBD8CE] rounded text-[#801824] hover:bg-[#FFF0E7] disabled:opacity-60"
                            >
                              <Mail className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditEvent(evt)}
                              aria-label={`Edit event ${evt.title}`}
                              className="p-1.5 bg-white border border-[#EBD8CE] rounded hover:text-[#801824]"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteEvent(evt.id)}
                              aria-label={`Delete event ${evt.title}`}
                              className="p-1.5 bg-white border border-[#EBD8CE] rounded hover:text-[#801824]"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>

                      <h4 className="font-serif text-xl font-semibold text-[#1D1716]">
                        {evt.title}
                      </h4>
                      {(!isSoon || evt.location) && (
                        <p className="text-xs text-[#5E514C]">
                          {isSoon ? 'Events coming soon' : formatDateDisplay(evt.eventDateTime)}
                          {evt.location ? ` · ${evt.location}` : ''}
                        </p>
                      )}
                      <p className="text-sm text-[#5E514C] leading-relaxed">
                        {evt.description}
                      </p>

                      {evt.sponsors && evt.sponsors.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5E514C]">
                          <HeartHandshake className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                          <span>
                            <strong className="text-[#1D1716]">Sponsored by:</strong>{' '}
                            {evt.sponsors.join(', ')}
                          </span>
                        </div>
                      )}

                      {evt.flyerUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setEnlargedFlyer({ title: evt.title, url: evt.flyerUrl })
                          }
                          className="w-full overflow-hidden rounded-xl border border-[#EBD8CE] bg-white"
                        >
                          <img
                            src={evt.flyerUrl}
                            alt={`${evt.title} flyer`}
                            className="w-full h-44 object-cover"
                          />
                        </button>
                      )}
                    </div>

                    <div className="pt-3 border-t border-[#EBD8CE] flex flex-wrap items-center gap-2.5 text-xs font-semibold">
                      {evtTag === 'Competition' ? (
                        <button
                          type="button"
                          onClick={() => onSubmitCompetitionEntry?.(evt.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#801824] text-white rounded-lg hover:bg-[#63111B]"
                        >
                          <Award className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Submit for Competition &rarr;</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveRsvpEvent(evt);
                            setRsvpStatus(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#801824] text-white rounded-lg hover:bg-[#63111B]"
                        >
                          <Mail className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>RSVP &amp; Confirm Attendance</span>
                        </button>
                      )}
                      {evt.rsvpUrl && (
                        <a
                          href={evt.rsvpUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#801824] hover:underline"
                        >
                          <span>External Link</span>
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {evt.flyerLink && (
                        <a
                          href={evt.flyerLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[#1D1716] hover:underline"
                        >
                          <span>View Flyer</span>
                          <ExternalLink className="w-3.5 h-3.5 text-[#801824]" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* Clean Empty State when no upcoming events are planned yet */}
        {!classified.closestUpcoming &&
          classified.otherUpcoming.length === 0 &&
          classified.comingSoon.length === 0 && (
            <div
              data-testid="events-coming-soon-card"
              className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <p className="text-xs font-mono font-semibold uppercase tracking-wider text-[#801824]">
                  Coming Soon
                </p>
                <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                  Events coming soon.
                </h3>
              </div>
              {onSubmitEventPhotos && (
                <a
                  href="#member-portal"
                  onClick={() => onSubmitEventPhotos('Social Event Attendance')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4 whitespace-nowrap shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload Event Photos for Hours &rarr;</span>
                </a>
              )}
            </div>
          )}

        {/* 3. Past Events Archive — only shown when past events actually exist */}
        {classified.pastEvents.length > 0 && (
          <div
            data-testid="past-events-section"
            className="pt-6 border-t border-[#EBD8CE] space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-xl font-semibold text-[#1D1716]">
                  Past Events Archive
                </h3>
                <p className="text-xs text-[#5E514C]">
                  Completed events appear here with how many days ago they took place.
                </p>
              </div>
              {onSubmitEventPhotos && (
                <a
                  href="#member-portal"
                  onClick={() => onSubmitEventPhotos('Social Event Attendance')}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#801824] hover:underline underline-offset-4 whitespace-nowrap"
                >
                  <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Upload Event Photos for Hours &rarr;</span>
                </a>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {classified.pastEvents.map((evt) => (
                <article
                  key={evt.id}
                  data-testid="past-event-card"
                  className="bg-[#FDF2EC] border border-[#EBD8CE] rounded-xl p-5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold text-[#801824] tabular-nums">
                        {formatDaysAgo(evt.eventDateTime, nowMs)}
                      </span>
                      {isAdmin && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditEvent(evt)}
                            aria-label={`Edit past event ${evt.title}`}
                            className="p-1 text-[#5E514C] hover:text-[#801824]"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEvent(evt.id)}
                            aria-label={`Delete past event ${evt.title}`}
                            className="p-1 text-[#5E514C] hover:text-[#801824]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <h4 className="font-serif text-lg font-semibold text-[#1D1716]">
                      {evt.title}
                    </h4>
                    <p className="text-xs text-[#5E514C]">
                      {formatDateDisplay(evt.eventDateTime)} · {evt.location}
                    </p>
                    <p className="text-xs text-[#5E514C] leading-relaxed">
                      {evt.description}
                    </p>
                    {evt.sponsors && evt.sponsors.length > 0 && (
                      <p className="text-[11px] text-[#5E514C] flex items-center gap-1.5 pt-0.5">
                        <HeartHandshake className="w-3 h-3 text-[#801824] shrink-0" aria-hidden="true" />
                        <span>
                          <strong className="text-[#1D1716]">Sponsored by:</strong>{' '}
                          {evt.sponsors.join(', ')}
                        </span>
                      </p>
                    )}
                  </div>

                  {evt.flyerUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEnlargedFlyer({ title: evt.title, url: evt.flyerUrl })
                      }
                      className="text-left text-xs font-semibold text-[#801824] hover:underline"
                    >
                      View Event Flyer
                    </button>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Inline Social Event RSVP Modal */}
      {activeRsvpEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="rsvp-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1716]/60 backdrop-blur-xs"
        >
          <div className="relative max-w-md w-full bg-white border border-[#EBD8CE] rounded-2xl p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono font-semibold uppercase tracking-widest text-[#801824]">
                  {activeRsvpEvent.eventType || 'Social Event'} RSVP
                </p>
                <h3
                  id="rsvp-modal-title"
                  className="font-serif text-xl font-semibold text-[#1D1716] mt-0.5"
                >
                  {activeRsvpEvent.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveRsvpEvent(null)}
                aria-label="Close RSVP modal"
                className="p-1.5 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#5E514C] leading-relaxed">
              Sign up below to receive an automated email with a one-click{' '}
              <strong className="text-[#1D1716]">Confirm Attendance</strong> button. Your RSVP status will update automatically once clicked.
            </p>

            <form onSubmit={handleRsvpSubmit} className="space-y-3">
              <div>
                <label htmlFor="rsvp-name-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Full Name
                </label>
                <input
                  id="rsvp-name-input"
                  type="text"
                  required
                  value={rsvpName}
                  onChange={(e) => setRsvpName(e.target.value)}
                  placeholder="Jane Doe"
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="rsvp-email-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Your Email Address (for Confirmation Button)
                </label>
                <input
                  id="rsvp-email-input"
                  type="email"
                  required
                  value={rsvpEmail}
                  onChange={(e) => setRsvpEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>
              <div>
                <label htmlFor="rsvp-notes-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Chapter / Notes (optional)
                </label>
                <input
                  id="rsvp-notes-input"
                  type="text"
                  value={rsvpNotes}
                  onChange={(e) => setRsvpNotes(e.target.value)}
                  placeholder="e.g. Joining virtually from Allen Chapter"
                  className="w-full px-3 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg"
                />
              </div>

              {rsvpStatus && (
                <div
                  role="status"
                  className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                    rsvpStatus.type === 'ok'
                      ? 'bg-[#14532D]/8 border border-[#14532D]/20 text-[#14532D]'
                      : 'bg-[#801824]/8 border border-[#801824]/25 text-[#801824]'
                  }`}
                >
                  {rsvpStatus.type === 'ok' && (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  )}
                  <span>{rsvpStatus.message}</span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveRsvpEvent(null)}
                  className="px-4 py-2 text-xs font-semibold text-[#5E514C] hover:bg-[#FDF2EC] rounded-lg"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={rsvpBusy}
                  className="px-4 py-2 bg-[#801824] text-white text-xs font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
                >
                  {rsvpBusy ? 'Sending Email...' : 'Sign Up & Send Confirmation Email'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enlarged Flyer Lightbox Modal */}
      {enlargedFlyer && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Flyer preview for ${enlargedFlyer.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1D1716]/75 backdrop-blur-xs"
        >
          <div className="relative max-w-2xl w-full bg-white border border-[#EBD8CE] rounded-2xl overflow-hidden shadow-2xl">
            <div className="px-5 py-3 border-b border-[#EBD8CE] flex items-center justify-between bg-[#FFF9F6]">
              <p className="font-serif text-lg font-semibold text-[#1D1716]">
                {enlargedFlyer.title}
              </p>
              <button
                type="button"
                onClick={() => setEnlargedFlyer(null)}
                aria-label="Close flyer preview"
                className="p-1.5 text-[#5E514C] hover:text-[#1D1716] rounded-lg hover:bg-[#FDF2EC]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#FFF9F6] flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={enlargedFlyer.url}
                alt={`${enlargedFlyer.title} flyer`}
                className="max-w-full max-h-[72vh] object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

