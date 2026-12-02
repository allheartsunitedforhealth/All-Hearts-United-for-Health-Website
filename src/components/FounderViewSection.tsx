import React from 'react';
import type { User } from 'firebase/auth';
import {
  Award,
  BookOpenCheck,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileBarChart2,
  FlaskConical,
  Handshake,
  Image as ImageIcon,
  Mail,
  ShieldCheck,
  TableProperties,
  Users,
} from 'lucide-react';
import { ADMIN_EMAIL, FOUNDER_NAME } from '../utils/cardioDomain';
import type { AdminTab } from './OrganizerHubModal';

interface FounderViewSectionProps {
  user: User | null;
  isAdmin: boolean;
  onOpenAdminHub: (tab?: AdminTab) => void;
  onSignInFounder: () => Promise<void>;
  isAuthenticating: boolean;
}

const FOUNDER_MODULES: Array<{
  tab: AdminTab;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    tab: 'sheet',
    title: 'Members & Locations Sheet',
    description:
      'Live auto-updating roster combining pre-registered members, Google sign-ins, City/State/Country reach, and verified hours with CSV export & bulk import.',
    icon: TableProperties,
  },
  {
    tab: 'events',
    title: 'Upcoming Events & Flyers',
    description:
      'Publish or edit events, upload flyers, track live countdown timers, and review automatic past-event archives.',
    icon: CalendarClock,
  },
  {
    tab: 'media',
    title: 'Editable Website Photos',
    description:
      'Upload or replace the Hero outreach photo, Volunteer Playbook card photo, and Research Playbook card photo anytime.',
    icon: ImageIcon,
  },
  {
    tab: 'rules',
    title: 'AI Rules & Track Editor',
    description:
      'Edit tutorial steps, Gemini AI approval rules, and restrictions across all 10 volunteer & research categories.',
    icon: BookOpenCheck,
  },
  {
    tab: 'hours',
    title: 'Project Review & Hour Logs',
    description:
      'Audit Gemini AI-reviewed volunteer submissions across all 10 official categories, override approvals/denials, and inspect attached files.',
    icon: ClipboardCheck,
  },
  {
    tab: 'reports',
    title: 'Monthly Member Reports',
    description:
      'Compile monthly unique members, countries/states reached, verified hours, and email or download CSV reports.',
    icon: FileBarChart2,
  },
  {
    tab: 'chapters',
    title: 'Chapters Pending Approval',
    description:
      'Review proposed chapters, verify faculty/community sponsors, update founder names, and approve or decline applications.',
    icon: Building2,
  },
  {
    tab: 'certificates',
    title: 'Official Certificates (4)',
    description:
      'Generate, customize, download PNG/PDF sheets, and email the 4 official Volunteer & Chapter certificates.',
    icon: Award,
  },
  {
    tab: 'signups',
    title: 'Volunteer & Research Sign-Ups',
    description:
      'Inspect incoming volunteer and research applicants along with their City, State, Country reach.',
    icon: Users,
  },
  {
    tab: 'partnerships',
    title: 'Partnerships & Suggestions',
    description:
      'Manage organization partnership inquiries and promote community research facts to the daily spotlight.',
    icon: Handshake,
  },
  {
    tab: 'emails',
    title: 'All Automated Emails & Variables',
    description:
      'Inspect all 10 automated emails, live variables, personalized biweekly digests (including No Preference), and Mon/Thu event countdown blasts.',
    icon: Mail,
  },
  {
    tab: 'tests',
    title: 'AI Test Run & Test Emails',
    description:
      'Test-run the Gemini AI reviewer on passing or rule-violating projects and send test preview emails on demand.',
    icon: FlaskConical,
  },
];

export const FounderViewSection: React.FC<FounderViewSectionProps> = ({
  user,
  isAdmin,
  onOpenAdminHub,
}) => {
  if (!isAdmin) return null;

  return (
    <section
      id="founder-view"
      data-testid="founder-view-section"
      className="scroll-mt-20 py-12 sm:py-16 bg-[#FFFFFF] border-t border-[#EBD8CE]"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6 sm:space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-xs font-medium uppercase tracking-widest text-[#801824] mb-2">
              12. Private Founder &amp; Organizer View
            </p>
            <h2
              className="font-serif text-3xl sm:text-4xl font-semibold text-[#1D1716]"
              style={{ textWrap: 'balance' }}
            >
              Direct Founder Workspace for {FOUNDER_NAME}
            </h2>
            <p className="mt-2 text-sm sm:text-base text-[#5E514C] leading-relaxed">
              Private organizer workspace unlocked for verified founder account{' '}
              <span className="font-mono text-[#1D1716] break-all">{user?.email || ADMIN_EMAIL}</span>{' '}
              to manage member rosters, service hour logs, pending chapters, partnerships, automated emails, and monthly reports.
            </p>
          </div>

          <div className="shrink-0 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3 w-full sm:w-auto">
            <a
              href="#member-portal"
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] bg-[#FFF9F6] border border-[#EBD8CE] text-[#1D1716] text-sm font-semibold rounded-lg hover:bg-[#FDF2EC] transition-colors text-center"
            >
              <span>Preview Member Submission Flow &uarr;</span>
            </a>
            <button
              type="button"
              onClick={() => onOpenAdminHub('reports')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] bg-[#801824] text-white text-sm font-semibold rounded-lg hover:bg-[#63111B] transition-colors text-center"
            >
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Open Founder Organizer Hub</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FOUNDER_MODULES.map((mod) => {
            const Icon = mod.icon;
            return (
              <div
                key={mod.tab}
                className="bg-[#FFF9F6] border border-[#EBD8CE] rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#801824]">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{mod.title}</span>
                  </div>
                  <p className="text-xs text-[#5E514C] leading-relaxed">
                    {mod.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => onOpenAdminHub(mod.tab)}
                  className="self-start text-xs font-semibold text-[#801824] hover:underline underline-offset-4"
                >
                  Open {mod.title} &rarr;
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
