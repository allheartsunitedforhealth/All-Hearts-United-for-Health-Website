import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  Edit3,
  HeartHandshake,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SponsorRecord, UpcomingEvent } from '../types';
import { sanitizeId } from '../utils/cardioDomain';

interface SponsorsSectionProps {
  sectionNumber?: string;
  sponsors: SponsorRecord[];
  events: UpcomingEvent[];
  isOfficer: boolean;
  onSaveSponsor: (
    sponsor: Omit<SponsorRecord, 'updatedAt' | 'createdAtIso'> & {
      createdAtIso?: string;
    }
  ) => Promise<void>;
  onDeleteSponsor: (sponsorId: string) => Promise<void>;
}

const CONTRIBUTION_SUGGESTIONS = [
  'Donated snacks & refreshments',
  'Provided event venue / space',
  'Funded flyer & material printing',
  'Donated prizes / gift cards',
  'Sponsored event supplies & craft kits',
  'Financial sponsorship & funding',
];

const GENERAL_EVENT_VALUE = '__general__';
const CUSTOM_EVENT_VALUE = '__custom__';

interface EventOnlySponsorCredit {
  key: string;
  sponsorName: string;
  eventId: string;
  eventName: string;
}

export const SponsorsSection: React.FC<SponsorsSectionProps> = ({
  sectionNumber = '07',
  sponsors,
  events,
  isOfficer,
  onSaveSponsor,
  onDeleteSponsor,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [sponsorName, setSponsorName] = useState('');
  const [selectedEventKey, setSelectedEventKey] = useState<string>(GENERAL_EVENT_VALUE);
  const [customEventName, setCustomEventName] = useState('');
  const [contribution, setContribution] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Merge event-level sponsors that don't yet have a full SponsorRecord entry
  const eventOnlyCredits = useMemo<EventOnlySponsorCredit[]>(() => {
    const existingPairs = new Set<string>();
    for (const sp of sponsors) {
      const nameKey = sp.sponsorName.trim().toLowerCase();
      const evtKey = (sp.eventName || '').trim().toLowerCase();
      existingPairs.add(`${nameKey}||${evtKey}`);
      if (sp.eventId) {
        existingPairs.add(`${nameKey}||id:${sp.eventId}`);
      }
    }

    const out: EventOnlySponsorCredit[] = [];
    for (const ev of events) {
      const list = Array.isArray(ev.sponsors) ? ev.sponsors : [];
      for (const rawName of list) {
        const clean = String(rawName || '').trim();
        if (!clean) continue;
        const nameKey = clean.toLowerCase();
        const evtKey = ev.title.trim().toLowerCase();
        if (
          existingPairs.has(`${nameKey}||${evtKey}`) ||
          existingPairs.has(`${nameKey}||id:${ev.id}`)
        ) {
          continue;
        }
        existingPairs.add(`${nameKey}||id:${ev.id}`);
        out.push({
          key: `${ev.id}_${nameKey}`,
          sponsorName: clean,
          eventId: ev.id,
          eventName: ev.title,
        });
      }
    }
    return out;
  }, [sponsors, events]);

  const totalSponsorCount = sponsors.length + eventOnlyCredits.length;
  const uniqueSponsorNames = useMemo(() => {
    const names = new Set<string>();
    for (const s of sponsors) names.add(s.sponsorName.trim().toLowerCase());
    for (const c of eventOnlyCredits) names.add(c.sponsorName.trim().toLowerCase());
    return names.size;
  }, [sponsors, eventOnlyCredits]);

  const uniqueEventsSupported = useMemo(() => {
    const evNames = new Set<string>();
    for (const s of sponsors) {
      if (s.eventName && s.eventName.trim()) {
        evNames.add(s.eventName.trim().toLowerCase());
      }
    }
    for (const c of eventOnlyCredits) {
      evNames.add(c.eventName.trim().toLowerCase());
    }
    return evNames.size;
  }, [sponsors, eventOnlyCredits]);

  const hasSponsors = totalSponsorCount > 0;

  const openNewSponsor = (prefill?: {
    sponsorName?: string;
    eventId?: string;
    eventName?: string;
  }) => {
    setEditingId(null);
    setSponsorName(prefill?.sponsorName || '');
    if (prefill?.eventId && events.some((ev) => ev.id === prefill.eventId)) {
      setSelectedEventKey(prefill.eventId);
      setCustomEventName('');
    } else if (prefill?.eventName) {
      setSelectedEventKey(CUSTOM_EVENT_VALUE);
      setCustomEventName(prefill.eventName);
    } else {
      setSelectedEventKey(events.length > 0 ? events[0].id : GENERAL_EVENT_VALUE);
      setCustomEventName('');
    }
    setContribution('');
    setFormError(null);
    setShowForm(true);
  };

  const openEditSponsor = (sp: SponsorRecord) => {
    setEditingId(sp.id);
    setSponsorName(sp.sponsorName);
    if (sp.eventId && events.some((ev) => ev.id === sp.eventId)) {
      setSelectedEventKey(sp.eventId);
      setCustomEventName('');
    } else if (
      !sp.eventName ||
      sp.eventName.trim().toLowerCase() === 'general / all events' ||
      sp.eventName.trim().toLowerCase() === 'general organization support'
    ) {
      setSelectedEventKey(GENERAL_EVENT_VALUE);
      setCustomEventName('');
    } else {
      setSelectedEventKey(CUSTOM_EVENT_VALUE);
      setCustomEventName(sp.eventName);
    }
    setContribution(sp.contribution);
    setFormError(null);
    setShowForm(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setStatusNotice(null);

    const cleanName = sponsorName.trim();
    const cleanContribution = contribution.trim();

    if (cleanName.length < 2) {
      setFormError('Please enter the sponsor name (at least 2 characters).');
      return;
    }
    if (cleanContribution.length < 3) {
      setFormError(
        'Please describe what they helped with — or click one of the example chips above.'
      );
      return;
    }

    let resolvedEventId = '';
    let resolvedEventName = 'General / All Events';
    if (selectedEventKey === CUSTOM_EVENT_VALUE) {
      const cleanCustom = customEventName.trim();
      if (cleanCustom.length < 2) {
        setFormError('Please enter the name of the event they helped with.');
        return;
      }
      resolvedEventName = cleanCustom;
    } else if (selectedEventKey !== GENERAL_EVENT_VALUE) {
      const matched = events.find((ev) => ev.id === selectedEventKey);
      if (matched) {
        resolvedEventId = matched.id;
        resolvedEventName = matched.title;
      }
    }

    setSaving(true);
    try {
      await onSaveSponsor({
        id: editingId || sanitizeId('sponsor'),
        sponsorName: cleanName,
        eventId: resolvedEventId || undefined,
        eventName: resolvedEventName,
        contribution: cleanContribution,
      });
      setStatusNotice(
        editingId
          ? `Updated sponsor "${cleanName}".`
          : `Added "${cleanName}" to our Sponsor Thank You Wall!`
      );
      setShowForm(false);
      setEditingId(null);
      setSponsorName('');
      setCustomEventName('');
      setContribution('');
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save sponsor right now.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (sp: SponsorRecord) => {
    setDeletingId(sp.id);
    setStatusNotice(null);
    try {
      await onDeleteSponsor(sp.id);
      setStatusNotice(`Removed "${sp.sponsorName}" from Sponsors.`);
    } catch (err) {
      setStatusNotice(
        err instanceof Error ? err.message : 'Could not remove sponsor.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <section
      id="sponsors"
      data-testid="sponsors-section"
      className="scroll-mt-36 py-16 sm:py-20 bg-[#FFF9F6] border-b border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
        {/* Unlocked Huge Thank You Banner (only displayed once at least 1 sponsor exists) */}
        {hasSponsors && (
          <div
            data-testid="sponsors-thank-you-banner"
            className="rounded-3xl bg-gradient-to-br from-[#801824] via-[#6B131E] to-[#4A0D15] text-white px-6 py-10 sm:px-12 sm:py-14 shadow-lg border border-[#9E2635]/40 relative overflow-hidden"
          >
            <div className="max-w-4xl mx-auto text-center space-y-4">
              <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-[0.2em] text-[#FAD4C0]">
                <Sparkles className="w-4 h-4" aria-hidden="true" />
                <span>With Deepest Gratitude</span>
                <Sparkles className="w-4 h-4" aria-hidden="true" />
              </div>
              <h2
                className="font-serif text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight leading-[1.08]"
                style={{ textWrap: 'balance' }}
              >
                Thank You to Our Amazing Sponsors!
              </h2>
              <p className="text-base sm:text-lg text-[#FCEAE2] leading-relaxed max-w-2xl mx-auto">
                Every heart-health workshop, community drive, and student outreach event is made possible by the generosity of{' '}
                <strong className="text-white font-semibold">
                  {uniqueSponsorNames} {uniqueSponsorNames === 1 ? 'sponsor' : 'sponsors'}
                </strong>{' '}
                supporting{' '}
                <strong className="text-white font-semibold">
                  {uniqueEventsSupported} {uniqueEventsSupported === 1 ? 'event & initiative' : 'events & initiatives'}
                </strong>
                . Thank you for standing behind youth cardiovascular health!
              </p>
            </div>
          </div>
        )}

        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="font-mono text-xs font-medium uppercase tracking-widest text-[#801824] tabular-nums">
              {sectionNumber}. Sponsors &amp; Gratitude
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Our Sponsors
            </h2>
            <p className="text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Celebrating the generous individuals, families, and local businesses who help power our events—and exactly how they contributed.
            </p>
          </div>

          {isOfficer && (
            <button
              type="button"
              data-testid="add-sponsor-btn"
              onClick={() => openNewSponsor()}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#63111B] transition-colors shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Add Sponsor</span>
            </button>
          )}
        </div>

        {statusNotice && (
          <div
            role="status"
            className="p-3.5 rounded-xl bg-[#14532D]/10 border border-[#14532D]/25 text-xs font-medium text-[#14532D] flex items-center justify-between gap-3"
          >
            <span>{statusNotice}</span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Officer-only Add / Edit Sponsor Form */}
        {showForm && isOfficer && (
          <form
            onSubmit={handleSubmit}
            data-testid="sponsor-editor-form"
            className="bg-white border border-[#801824]/30 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                  {editingId ? 'Edit Sponsor' : 'Add a Sponsor'}
                </h3>
                <p className="text-xs text-[#5E514C] mt-0.5">
                  Only officers can add or edit sponsors. Adding your first sponsor unlocks the big Thank You banner at the top of this section.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="text-xs font-semibold text-[#5E514C] hover:text-[#1D1716]"
              >
                Close
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label htmlFor="sponsor-name-input" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Sponsor Name *
                </label>
                <input
                  id="sponsor-name-input"
                  type="text"
                  required
                  value={sponsorName}
                  onChange={(e) => setSponsorName(e.target.value)}
                  placeholder="e.g. Cornerstone Bakery or The Patel Family"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                />
                <p className="mt-1 text-[11px] text-[#7A6B66]">
                  Business name, organization, school club, or family/individual name.
                </p>
              </div>

              <div>
                <label htmlFor="sponsor-event-select" className="block text-xs font-semibold text-[#1D1716] mb-1">
                  Event They Helped With *
                </label>
                <select
                  id="sponsor-event-select"
                  value={selectedEventKey}
                  onChange={(e) => setSelectedEventKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                  <option value={GENERAL_EVENT_VALUE}>General / All Events</option>
                  <option value={CUSTOM_EVENT_VALUE}>Other (Type event name)</option>
                </select>
                {selectedEventKey === CUSTOM_EVENT_VALUE && (
                  <input
                    id="sponsor-custom-event-input"
                    type="text"
                    required
                    value={customEventName}
                    onChange={(e) => setCustomEventName(e.target.value)}
                    placeholder="e.g. Community Heart-Health Walk 2026"
                    className="mt-2 w-full px-3.5 py-2 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
                  />
                )}
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="sponsor-contribution-input" className="block text-xs font-semibold text-[#1D1716]">
                What Exactly They Helped With *
              </label>
              <textarea
                id="sponsor-contribution-input"
                rows={3}
                required
                value={contribution}
                onChange={(e) => setContribution(e.target.value)}
                placeholder="e.g. Donated 50 bottles of water, fruit trays, and printed event flyers for volunteers."
                className="w-full px-3.5 py-2.5 text-sm bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#801824]"
              />
              <div className="space-y-1.5">
                <p className="text-[11px] text-[#7A6B66]">
                  Not sure what to write? Click an example to fill it in and customize:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {CONTRIBUTION_SUGGESTIONS.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => setContribution(example)}
                      className="px-2.5 py-1 text-[11px] font-medium bg-[#FFF9F6] border border-[#EBD8CE] text-[#5E514C] rounded-md hover:border-[#801824] hover:text-[#801824] transition-colors"
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {formError && (
              <p role="alert" className="text-xs text-[#801824] font-medium">
                {formError}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 min-h-[42px] bg-[#801824] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#63111B] disabled:opacity-60"
              >
                {saving
                  ? 'Saving Sponsor...'
                  : editingId
                    ? 'Save Changes'
                    : 'Add Sponsor & Unlock Thank You'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2.5 min-h-[42px] text-xs sm:text-sm font-semibold text-[#5E514C] hover:text-[#1D1716]"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

        {/* Empty State (Thank You banner stays locked until a sponsor is added) */}
        {!hasSponsors ? (
          <div
            data-testid="sponsors-empty-state"
            className="bg-white border border-dashed border-[#D8B4A6] rounded-2xl p-8 sm:p-12 text-center space-y-4"
          >
            <HeartHandshake className="w-10 h-10 text-[#801824]/60 mx-auto" aria-hidden="true" />
            <div className="space-y-1.5 max-w-lg mx-auto">
              <h3 className="font-serif text-2xl font-semibold text-[#1D1716]">
                Sponsor Thank You Wall Unlocks Soon
              </h3>
              <p className="text-sm text-[#5E514C] leading-relaxed">
                Once our officers add the first sponsor who helped with an event, our full Thank You banner and sponsor list will appear right here.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              {isOfficer ? (
                <button
                  type="button"
                  onClick={() => openNewSponsor()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#801824] text-white text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#63111B]"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Add Our First Sponsor</span>
                </button>
              ) : (
                <a
                  href="#partnerships"
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 min-h-[44px] bg-[#FFF9F6] border border-[#801824]/30 text-[#801824] text-xs sm:text-sm font-semibold rounded-lg hover:bg-[#FFF0E7]"
                >
                  <span>Interested in sponsoring an event? Reach out &rarr;</span>
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {sponsors.map((sp) => (
              <article
                key={sp.id}
                data-testid="sponsor-card"
                className="bg-white border border-[#EBD8CE] rounded-2xl p-6 flex flex-col justify-between gap-4 shadow-2xs"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-[#801824]">
                        Event Sponsor
                      </p>
                      <h3 className="font-serif text-2xl font-semibold text-[#1D1716] break-words">
                        {sp.sponsorName}
                      </h3>
                    </div>
                    {isOfficer && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditSponsor(sp)}
                          aria-label={`Edit sponsor ${sp.sponsorName}`}
                          className="p-1.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-md text-[#5E514C] hover:text-[#801824]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === sp.id}
                          onClick={() => void handleDelete(sp)}
                          aria-label={`Delete sponsor ${sp.sponsorName}`}
                          className="p-1.5 bg-[#FFF9F6] border border-[#EBD8CE] rounded-md text-[#5E514C] hover:text-[#801824] disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D1716] bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg px-3 py-2">
                    <CalendarClock className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                    <span className="truncate">{sp.eventName}</span>
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#7A6B66]">
                      How They Helped
                    </p>
                    <p className="text-sm text-[#5E514C] leading-relaxed">
                      {sp.contribution}
                    </p>
                  </div>
                </div>
              </article>
            ))}

            {eventOnlyCredits.map((credit) => (
              <article
                key={credit.key}
                data-testid="sponsor-event-credit-card"
                className="bg-white border border-[#EBD8CE] rounded-2xl p-6 flex flex-col justify-between gap-4 shadow-2xs"
              >
                <div className="space-y-3">
                  <div className="space-y-1">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-[#801824]">
                      Event Sponsor
                    </p>
                    <h3 className="font-serif text-2xl font-semibold text-[#1D1716] break-words">
                      {credit.sponsorName}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#1D1716] bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg px-3 py-2">
                    <CalendarClock className="w-3.5 h-3.5 text-[#801824] shrink-0" aria-hidden="true" />
                    <span className="truncate">{credit.eventName}</span>
                  </div>

                  <p className="text-sm text-[#5E514C] leading-relaxed">
                    Proudly supported this event.
                  </p>
                </div>

                {isOfficer && (
                  <button
                    type="button"
                    onClick={() =>
                      openNewSponsor({
                        sponsorName: credit.sponsorName,
                        eventId: credit.eventId,
                        eventName: credit.eventName,
                      })
                    }
                    className="self-start text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                  >
                    Add details on how they helped &rarr;
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};
