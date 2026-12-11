import React, { useEffect, useState } from 'react';
import { Pencil, X } from 'lucide-react';
import type { MemberTrack } from '../types';
import { adminUpdateUserProfile } from '../services/cardioStore';

export interface EditableUserDraft {
  id?: string;
  originalEmail?: string;
  email?: string;
  displayName: string;
  location?: string;
  joinedDate?: string;
  track?: MemberTrack;
  goalHours?: number;
  roleLabel?: string;
}

interface EditUserModalProps {
  isOpen: boolean;
  initialUser: EditableUserDraft | null;
  onClose: () => void;
  onSaved: (message: string) => Promise<void> | void;
}

const MEMBER_TRACK_OPTIONS: MemberTrack[] = [
  'General Member',
  'Community Outreach',
  'Cardio Research',
  'CPR & Education',
];

export const EditUserModal: React.FC<EditUserModalProps> = ({
  isOpen,
  initialUser,
  onClose,
  onSaved,
}) => {
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [location, setLocation] = useState('');
  const [joinedDate, setJoinedDate] = useState('');
  const [track, setTrack] = useState<MemberTrack>('General Member');
  const [goalHours, setGoalHours] = useState('40');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !initialUser) return;
    setDisplayName(initialUser.displayName || '');
    setEmail(initialUser.email || initialUser.originalEmail || '');
    setLocation(initialUser.location || '');
    const rawDate = (initialUser.joinedDate || '').trim();
    setJoinedDate(/^\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.slice(0, 10) : '');
    setTrack(
      initialUser.track && MEMBER_TRACK_OPTIONS.includes(initialUser.track)
        ? initialUser.track
        : 'General Member'
    );
    setGoalHours(
      typeof initialUser.goalHours === 'number' &&
        Number.isFinite(initialUser.goalHours) &&
        initialUser.goalHours > 0
        ? String(Math.round(initialUser.goalHours))
        : '40'
    );
    setErrorMsg(null);
  }, [isOpen, initialUser]);

  if (!isOpen || !initialUser) return null;

  const isCloudOnlyJoinRecord =
    !initialUser.originalEmail &&
    !initialUser.email &&
    Boolean(initialUser.id && initialUser.id.startsWith('join_'));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = displayName.trim();
    if (!cleanName) {
      setErrorMsg('Full name is required.');
      return;
    }

    const cleanEmail = email.trim();
    if (!isCloudOnlyJoinRecord && cleanEmail && !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    const parsedGoal = Number(goalHours);
    const boundedGoal =
      Number.isFinite(parsedGoal) && parsedGoal > 0
        ? Math.max(1, Math.min(500, Math.round(parsedGoal)))
        : 40;

    setSaving(true);
    setErrorMsg(null);
    try {
      const result = await adminUpdateUserProfile({
        id: initialUser.id,
        originalEmail: initialUser.originalEmail || initialUser.email || undefined,
        email: cleanEmail || undefined,
        displayName: cleanName,
        location: location.trim(),
        joinedDate: joinedDate.trim() || undefined,
        track,
        goalHours: boundedGoal,
      });
      await onSaved(result.message);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save user changes. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-user-modal-title"
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#1D1716]/65 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) {
          onClose();
        }
      }}
    >
      <div className="w-full max-w-lg bg-white border border-[#EBD8CE] rounded-2xl shadow-2xl overflow-hidden">
        <div className="px-6 py-4 bg-[#FFF9F6] border-b border-[#EBD8CE] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#801824]/10 text-[#801824] flex items-center justify-center">
              <Pencil className="w-4 h-4" />
            </div>
            <div>
              <h3
                id="edit-user-modal-title"
                className="font-serif text-lg font-semibold text-[#1D1716]"
              >
                Edit Member Details
              </h3>
              {initialUser.roleLabel && (
                <p className="text-[11px] text-[#5E514C]">{initialUser.roleLabel}</p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close edit member dialog"
            className="p-1.5 rounded-lg text-[#5E514C] hover:bg-[#FDF2EC] disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-xl bg-[#801824]/8 border border-[#801824]/30 text-xs text-[#801824] font-medium"
            >
              {errorMsg}
            </div>
          )}

          <div>
            <label
              htmlFor="edit-user-name"
              className="block text-xs font-semibold text-[#1D1716] mb-1"
            >
              Full Name <span className="text-[#801824]">*</span>
            </label>
            <input
              id="edit-user-name"
              type="text"
              required
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. Dia Patel"
              className="w-full px-3.5 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
            />
          </div>

          <div>
            <label
              htmlFor="edit-user-email"
              className="block text-xs font-semibold text-[#1D1716] mb-1"
            >
              Email Address {isCloudOnlyJoinRecord ? '(optional)' : ''}
            </label>
            <input
              id="edit-user-email"
              type="email"
              maxLength={140}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={
                isCloudOnlyJoinRecord
                  ? 'Optional for cloud-synced join record'
                  : 'member@example.com'
              }
              className="w-full px-3.5 py-2 text-xs font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-user-location"
                className="block text-xs font-semibold text-[#1D1716] mb-1"
              >
                Location
              </label>
              <input
                id="edit-user-location"
                type="text"
                maxLength={140}
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="City, State, Country"
                className="w-full px-3.5 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
              />
            </div>

            <div>
              <label
                htmlFor="edit-user-joined-date"
                className="block text-xs font-semibold text-[#1D1716] mb-1"
              >
                Date Joined
              </label>
              <input
                id="edit-user-joined-date"
                type="date"
                value={joinedDate}
                onChange={(e) => setJoinedDate(e.target.value)}
                className="w-full px-3.5 py-2 text-xs font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="edit-user-track"
                className="block text-xs font-semibold text-[#1D1716] mb-1"
              >
                Volunteer Track
              </label>
              <select
                id="edit-user-track"
                value={track}
                onChange={(e) => setTrack(e.target.value as MemberTrack)}
                className="w-full px-3.5 py-2 text-xs bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
              >
                {MEMBER_TRACK_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="edit-user-goal-hours"
                className="block text-xs font-semibold text-[#1D1716] mb-1"
              >
                Goal Hours (1–500)
              </label>
              <input
                id="edit-user-goal-hours"
                type="number"
                min={1}
                max={500}
                value={goalHours}
                onChange={(e) => setGoalHours(e.target.value)}
                className="w-full px-3.5 py-2 text-xs font-mono bg-[#FFF9F6] border border-[#EBD8CE] rounded-lg focus:outline-none focus:border-[#801824]"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#EBD8CE]">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold border border-[#EBD8CE] rounded-lg text-[#5E514C] hover:bg-[#FDF2EC] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold bg-[#801824] text-white rounded-lg hover:bg-[#63111B] disabled:opacity-60"
            >
              {saving ? 'Saving Changes...' : 'Save Member Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
